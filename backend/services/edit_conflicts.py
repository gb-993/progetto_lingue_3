import hashlib
import json

from fastapi import HTTPException

STALE_MESSAGE = (
    "Another user saved this while you were working. Your changes have not been saved. "
    "Reload to see their version."
)


def fingerprint(values: dict) -> str:
    serialized = json.dumps(values, sort_keys=True, default=str)
    return hashlib.sha256(serialized.encode("utf-8")).hexdigest()[:20]


def form_values(entity, schema, exclude=()) -> dict:
    return {name: getattr(entity, name, None) for name in schema.model_fields if name not in exclude}


def ensure_not_stale(current_values: dict, payload) -> None:
    if "expected_fingerprint" not in payload.model_fields_set:
        return
    if fingerprint(current_values) != payload.expected_fingerprint:
        raise HTTPException(status_code=409, detail={"error": "stale_entity", "message": STALE_MESSAGE})
