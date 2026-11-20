import hashlib
import json

from fastapi import HTTPException
from sqlalchemy.orm import Session

STALE_MESSAGE = (
    "Another user saved this while you were working. Your changes have not been saved. "
    "Reload to see their version."
)


def fingerprint(values: dict) -> str:
    serialized = json.dumps(values, sort_keys=True, default=str)
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()[:20]


def form_values(entity, schema, exclude=()) -> dict:
    return {name: getattr(entity, name, None) for name in schema.model_fields if name not in exclude}


def raise_stale(current_id: str | None = None) -> None:
    detail = {"error": "stale_entity", "message": STALE_MESSAGE}
    if current_id is not None:
        detail["current_id"] = current_id
    raise HTTPException(status_code=409, detail=detail)


def ensure_not_stale(current_values: dict, payload) -> None:
    if "expected_fingerprint" not in payload.model_fields_set:
        return
    if fingerprint(current_values) != payload.expected_fingerprint:
        raise_stale()


def load_for_edit(db: Session, model, alias_model, alias_target: str, entity_id: str, not_found: str):
    entity = db.query(model).with_for_update().filter(model.id == entity_id).first()
    if entity is not None:
        return entity
    alias = db.query(alias_model).filter(alias_model.old_id == entity_id).first()
    if alias is not None:
        raise_stale(getattr(alias, alias_target))
    raise HTTPException(status_code=404, detail=not_found)
