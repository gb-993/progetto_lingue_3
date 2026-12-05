"""Presence effimera per l'avviso di modifica concorrente: chi c'è e in quale sezione."""
import logging
from datetime import timedelta

from fastapi import APIRouter, Depends
from pydantic import BaseModel, field_validator
from sqlalchemy import case
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import models
from time_utils import utc_now
from dependencies import get_db, get_current_user

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/presence", tags=["Presence"])

PRESENCE_TTL_SECONDS = 60
TYPING_WINDOW_SECONDS = 6

_ALLOWED_ENTITY_TYPES = {"question", "parameter", "language", "language_parameter"}


class PresencePayload(BaseModel):
    entity_type: str
    entity_id: str
    section: str | None = None
    typing: bool = False

    @field_validator("entity_type")
    @classmethod
    def _valid_type(cls, v):
        v = (v or "").strip()
        if v not in _ALLOWED_ENTITY_TYPES:
            raise ValueError("Unsupported entity_type")
        return v

    @field_validator("entity_id")
    @classmethod
    def _valid_id(cls, v):
        v = (v or "").strip()
        if not v or len(v) > 40:
            raise ValueError("Invalid entity_id")
        return v

    @field_validator("section")
    @classmethod
    def _valid_section(cls, v):
        v = (v or "").strip()
        if len(v) > 60:
            raise ValueError("Invalid section")
        return v or None


SITE_ENTITY_TYPE = "site"
SITE_ENTITY_ID = "app"


def _touch(db: Session, user_id: int, entity_type: str, entity_id: str, section: str | None, typing: bool):
    now = utc_now()
    cutoff = now - timedelta(seconds=PRESENCE_TTL_SECONDS)
    same_entity = (
        models.EditingSession.entity_type == entity_type,
        models.EditingSession.entity_id == entity_id,
    )

    # prima si tolgono le righe scadute, così non si cancella quella che si sta per aggiornare
    db.query(models.EditingSession).filter(
        *same_entity, models.EditingSession.last_heartbeat < cutoff,
    ).delete(synchronize_session=False)

    if typing:
        typing_at = now
    else:
        typing_at = case(
            (models.EditingSession.section == section, models.EditingSession.typing_at),
            else_=None,
        )
    updated = db.query(models.EditingSession).filter(
        *same_entity, models.EditingSession.user_id == user_id,
    ).update({
        models.EditingSession.last_heartbeat: now,
        models.EditingSession.section: section,
        models.EditingSession.typing_at: typing_at,
    }, synchronize_session=False)
    if not updated:
        db.add(models.EditingSession(
            entity_type=entity_type,
            entity_id=entity_id,
            user_id=user_id,
            last_heartbeat=now,
            section=section,
            typing_at=now if typing else None,
        ))

    try:
        db.commit()
    except IntegrityError:
        # stesso utente in due schede: l'altra ha appena creato la riga
        db.rollback()


def online_user_ids(db: Session) -> set[int]:
    cutoff = utc_now() - timedelta(seconds=PRESENCE_TTL_SECONDS)
    rows = db.query(models.EditingSession.user_id).filter(
        models.EditingSession.last_heartbeat >= cutoff,
    ).distinct().all()
    return {user_id for (user_id,) in rows}


@router.post("/online")
def online(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    _touch(db, current_user.id, SITE_ENTITY_TYPE, SITE_ENTITY_ID, section=None, typing=False)
    return {"ok": True}


@router.post("/heartbeat")
def heartbeat(
    payload: PresencePayload,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    _touch(db, current_user.id, payload.entity_type, payload.entity_id, payload.section, payload.typing)
    now = utc_now()
    cutoff = now - timedelta(seconds=PRESENCE_TTL_SECONDS)
    same_entity = (
        models.EditingSession.entity_type == payload.entity_type,
        models.EditingSession.entity_id == payload.entity_id,
    )

    other_rows = db.query(
        models.EditingSession.section,
        models.EditingSession.typing_at,
        models.User.name,
        models.User.surname,
    ).join(models.User, models.User.id == models.EditingSession.user_id).filter(
        *same_entity,
        models.EditingSession.user_id != current_user.id,
        models.EditingSession.last_heartbeat >= cutoff,
    ).all()

    typing_cutoff = now - timedelta(seconds=TYPING_WINDOW_SECONDS)
    people = []
    sections = {}
    for section, row_typing_at, name, surname in other_rows:
        display_name = " ".join(part.strip() for part in (name, surname) if part and part.strip()) or "Another user"
        people.append(display_name)
        if section:
            typing = row_typing_at is not None and row_typing_at >= typing_cutoff
            sections.setdefault(section, []).append({"name": display_name, "typing": typing})

    return {
        "others": len(people),
        "people": sorted(people),
        "sections": [
            {"section": section, "people": sorted(entries, key=lambda entry: entry["name"])}
            for section, entries in sections.items()
        ],
    }


@router.post("/leave")
def leave(
    payload: PresencePayload,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):

    db.query(models.EditingSession).filter(
        models.EditingSession.entity_type == payload.entity_type,
        models.EditingSession.entity_id == payload.entity_id,
        models.EditingSession.user_id == current_user.id,
    ).delete(synchronize_session=False)
    db.commit()
    return {"ok": True}
