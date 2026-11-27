
from __future__ import annotations
from typing import Optional, List
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import or_

import models
from dependencies import get_db, require_admin
from services.versioning import (
    get_previous_version,
    compute_diff,
    ENTITY_TYPE_MAP,
)


router = APIRouter(prefix="/api/admin/versions", tags=["History"])



def _user_dict(u: Optional[models.User]) -> Optional[dict]:
    if not u:
        return None
    full = f"{u.name or ''} {u.surname or ''}".strip() or u.email
    return {"id": u.id, "name": full, "email": u.email}


SUMMARY_TEXT_MAX = 80


def _summary_label(v: models.EntityVersion) -> str:
    snap = v.snapshot or {}
    if v.entity_type == "parameter":
        return f"{v.entity_id} — {snap.get('name', '')}"
    if v.entity_type == "question":
        text = snap.get("text", "") or ""
        if len(text) > SUMMARY_TEXT_MAX:
            text = text[:SUMMARY_TEXT_MAX].rstrip() + "…"
        return f"{v.entity_id} — {text}"
    if v.entity_type == "motivation":
        return f"{snap.get('code', v.entity_id)} — {snap.get('label', '')[:60]}"
    if v.entity_type == "language":
        return f"{v.entity_id} — {snap.get('name_full', '')}"
    if v.entity_type == "answer":
        resp = snap.get("response_text") or "—"
        return f"{snap.get('language_id', '')} / {snap.get('question_id', '')} ({resp})"
    return v.entity_id


FIELDS_ALWAYS_CHANGING = {"updated_at"}


def _changed_fields(db: Session, v: models.EntityVersion) -> List[str]:
    if v.operation != "update":
        return []
    prev = get_previous_version(db, v.entity_type, v.entity_id, v.id)
    diff = compute_diff(prev.snapshot if prev else None, v.snapshot or {})
    return sorted(k for k in diff if k not in FIELDS_ALWAYS_CHANGING)


def _to_summary(v: models.EntityVersion) -> dict:
    return {
        "id": v.id,
        "entity_type": v.entity_type,
        "entity_id": v.entity_id,
        "operation": v.operation,
        "source": v.source,
        "note": v.note,
        "created_at": v.created_at.isoformat() if v.created_at else None,
        "user": _user_dict(v.user),
        "summary_label": _summary_label(v),
    }



@router.get("")
def list_versions(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_admin),
    entity_type: Optional[str] = Query(None),
    exclude_entity_type: Optional[str] = Query(None),
    entity_id: Optional[str] = Query(None),
    user_id: Optional[int] = Query(None),
    source: Optional[str] = Query(None),
    operation: Optional[str] = Query(None),
    since: Optional[str] = Query(None, description="ISO date 'YYYY-MM-DD' inclusivo"),
    until: Optional[str] = Query(None, description="ISO date 'YYYY-MM-DD' inclusivo"),
    search: Optional[str] = Query(None, description="Search on entity_id, note, author"),
    page: int = Query(1, ge=1),
    per_page: int = Query(50, ge=1, le=500),
):
    q = db.query(models.EntityVersion).options(joinedload(models.EntityVersion.user))

    if entity_type:
        q = q.filter(models.EntityVersion.entity_type == entity_type)
    if exclude_entity_type:
        q = q.filter(models.EntityVersion.entity_type != exclude_entity_type)
    if entity_id:
        q = q.filter(models.EntityVersion.entity_id == entity_id)
    if user_id is not None:
        q = q.filter(models.EntityVersion.user_id == user_id)
    if source:
        q = q.filter(models.EntityVersion.source == source)
    if operation:
        q = q.filter(models.EntityVersion.operation == operation)
    if since:
        try:
            d = datetime.fromisoformat(since)
            q = q.filter(models.EntityVersion.created_at >= d)
        except ValueError:
            raise HTTPException(400, f"Invalid 'since' format: {since}")
    if until:
        try:
            d = datetime.fromisoformat(until)
            d_end = d.replace(hour=23, minute=59, second=59)
            q = q.filter(models.EntityVersion.created_at <= d_end)
        except ValueError:
            raise HTTPException(400, f"Invalid 'until' format: {until}")
    if search:
        like = f"%{search.lower()}%"
        matching_authors = db.query(models.User.id).filter(or_(
            models.User.name.ilike(like),
            models.User.surname.ilike(like),
            models.User.email.ilike(like),
        ))
        q = q.filter(or_(
            models.EntityVersion.entity_id.ilike(like),
            models.EntityVersion.note.ilike(like),
            models.EntityVersion.user_id.in_(matching_authors),
        ))

    total = q.count()
    rows = (
        q.order_by(models.EntityVersion.created_at.desc(), models.EntityVersion.id.desc())
         .offset((page - 1) * per_page).limit(per_page).all()
    )

    return {
        "total": total,
        "page": page,
        "per_page": per_page,
        "items": [
            {**_to_summary(v), "changed_fields": _changed_fields(db, v)}
            for v in rows
        ],
    }


@router.get("/options")
def list_versions_options(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_admin),
):
    types = [r[0] for r in db.query(models.EntityVersion.entity_type).distinct().all() if r[0]]
    sources = [r[0] for r in db.query(models.EntityVersion.source).distinct().all() if r[0]]
    operations = [r[0] for r in db.query(models.EntityVersion.operation).distinct().all() if r[0]]

    user_ids = [r[0] for r in db.query(models.EntityVersion.user_id).distinct().all() if r[0]]
    users = []
    if user_ids:
        for u in db.query(models.User).filter(models.User.id.in_(user_ids)).all():
            users.append(_user_dict(u))

    return {
        "entity_types": sorted(types) or list(ENTITY_TYPE_MAP.values()),
        "sources": sorted(sources),
        "operations": sorted(operations),
        "users": users,
    }


@router.get("/{version_id}")
def get_version_detail(
    version_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_admin),
):
    v = (
        db.query(models.EntityVersion)
        .options(joinedload(models.EntityVersion.user))
        .filter(models.EntityVersion.id == version_id)
        .first()
    )
    if not v:
        raise HTTPException(404, "Version not found")

    prev = get_previous_version(db, v.entity_type, v.entity_id, v.id)
    if v.operation == "delete":
        diff = {
            k: {"old": val, "new": None}
            for k, val in (v.snapshot or {}).items()
            if val not in (None, "")
        }
    elif v.operation == "invert" and not prev:
        new = (v.snapshot or {}).get("response_text")
        diff = {"response_text": {"old": {"yes": "no", "no": "yes"}.get(new), "new": new}}
    else:
        diff = compute_diff(prev.snapshot if prev else None, v.snapshot or {})

    return {
        **_to_summary(v),
        "snapshot": v.snapshot or {},
        "previous_snapshot": (prev.snapshot if prev else None),
        "previous_version_id": prev.id if prev else None,
        "diff": diff,
    }
