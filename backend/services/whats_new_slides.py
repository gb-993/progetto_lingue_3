import json
import re
from typing import Optional

from sqlalchemy.orm import Session

import models

WHATS_NEW_KEY = "whats_new"
MAX_SLIDES = 20
MAX_IMAGE_BYTES = 2 * 1024 * 1024

_TAG_RE = re.compile(r"<[^>]*>")
_NBSP_RE = re.compile(r"&nbsp;", re.IGNORECASE)


def has_real_text(html: str) -> bool:
    if not html:
        return False
    return bool(_NBSP_RE.sub(" ", _TAG_RE.sub("", html)).strip())


def _as_image_id(value) -> Optional[int]:
    if isinstance(value, bool) or not isinstance(value, int):
        return None
    return value


def parse_slides(content: Optional[str]) -> list[dict]:
    raw = (content or "").strip()
    if not raw:
        return []
    try:
        data = json.loads(raw)
    except ValueError:
        data = None
    if not isinstance(data, dict) or not isinstance(data.get("slides"), list):
        return [{"title": "", "html": raw, "image_id": None, "admins_only": False}]
    return [
        {
            "title": str(s.get("title") or ""),
            "html": str(s.get("html") or ""),
            "image_id": _as_image_id(s.get("image_id")),
            "admins_only": s.get("admins_only") is True,
        }
        for s in data["slides"]
        if isinstance(s, dict)
    ]


def serialize_slides(slides: list[dict]) -> str:
    if not slides:
        return ""
    return json.dumps({"slides": slides}, ensure_ascii=False)


def slide_has_content(slide: dict) -> bool:
    return (
        bool(slide["title"].strip())
        or slide["image_id"] is not None
        or has_real_text(slide["html"])
    )


def image_ids_of(slides: list[dict]) -> set[int]:
    return {s["image_id"] for s in slides if s["image_id"] is not None}


def existing_image_ids(db: Session, ids: set[int]) -> set[int]:
    if not ids:
        return set()
    rows = db.query(models.WhatsNewImage.id).filter(models.WhatsNewImage.id.in_(ids)).all()
    return {r[0] for r in rows}


def drop_missing_images(db: Session, slides: list[dict]) -> list[dict]:
    found = existing_image_ids(db, image_ids_of(slides))
    return [
        {**s, "image_id": s["image_id"] if s["image_id"] in found else None}
        for s in slides
    ]


def current_slides(db: Session) -> list[dict]:
    row = (
        db.query(models.SiteContent)
        .filter(models.SiteContent.key == WHATS_NEW_KEY)
        .first()
    )
    return parse_slides(row.content if row else "")


def delete_images_except(db: Session, keep_ids: set[int]) -> int:
    query = db.query(models.WhatsNewImage)
    if keep_ids:
        query = query.filter(~models.WhatsNewImage.id.in_(keep_ids))
    return query.delete(synchronize_session=False)


def delete_images_not_in_current_message(db: Session) -> int:
    return delete_images_except(db, image_ids_of(current_slides(db)))


def detect_image_type(data: bytes) -> Optional[str]:
    if data.startswith(b"\x89PNG\r\n\x1a\n"):
        return "image/png"
    if data.startswith(b"\xff\xd8\xff"):
        return "image/jpeg"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None
