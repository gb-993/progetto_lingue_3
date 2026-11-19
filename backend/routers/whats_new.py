from typing import Optional

from fastapi import APIRouter, Depends, File, HTTPException, Response, UploadFile
from pydantic import BaseModel, Field, field_validator
from sqlalchemy.orm import Session

import models
from dependencies import get_db, get_current_user, require_super_admin
from services.whats_new_slides import (
    MAX_IMAGE_BYTES,
    MAX_SLIDES,
    WHATS_NEW_KEY,
    delete_images_except,
    detect_image_type,
    drop_missing_images,
    existing_image_ids,
    image_ids_of,
    parse_slides,
    serialize_slides,
    slide_has_content,
)
from time_utils import utc_now

router = APIRouter(tags=["What's New"])

WHATS_NEW_AUDIENCE_KEY = "whats_new_audience"
_VALID_AUDIENCES = ("all", "admins")
_DEFAULT_AUDIENCE = "all"


class SlideIn(BaseModel):
    title: str = Field("", max_length=200)
    html: str = Field("", max_length=50_000)
    image_id: Optional[int] = None
    admins_only: bool = False


class WhatsNewUpdate(BaseModel):
    slides: list[SlideIn] = Field(default_factory=list, max_length=MAX_SLIDES)
    audience: Optional[str] = None

    @field_validator("audience")
    @classmethod
    def _valid_audience(cls, v):
        if v is None:
            return None
        v = (v or "").strip().lower()
        if v not in _VALID_AUDIENCES:
            raise ValueError("audience must be 'all' or 'admins'")
        return v


def _get_row(db: Session):
    return (
        db.query(models.SiteContent)
        .filter(models.SiteContent.key == WHATS_NEW_KEY)
        .first()
    )


def _get_audience(db: Session) -> str:
    row = (
        db.query(models.SiteContent)
        .filter(models.SiteContent.key == WHATS_NEW_AUDIENCE_KEY)
        .first()
    )
    val = (row.content or "").strip().lower() if row else ""
    return val if val in _VALID_AUDIENCES else _DEFAULT_AUDIENCE


def _content_visible_to(is_admin: bool, audience: str) -> bool:
    return is_admin or audience == "all"


def _user_should_see(db: Session, user_id: int, updated_at) -> bool:
    if updated_at is None:
        return False
    view = (
        db.query(models.WhatsNewView)
        .filter(models.WhatsNewView.user_id == user_id)
        .first()
    )
    if view and view.seen_version is not None and view.seen_version >= updated_at:
        return False
    return True


def _published_slides(db: Session, row, is_admin: bool) -> list[dict]:
    if not row:
        return []
    slides = drop_missing_images(db, parse_slides(row.content))
    return [s for s in slides if slide_has_content(s) and (is_admin or not s["admins_only"])]


@router.get("/api/whats-new")
def get_whats_new(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):

    row = _get_row(db)
    audience = _get_audience(db)
    is_admin = current_user.role == "admin"
    visible = _content_visible_to(is_admin, audience)
    slides = _published_slides(db, row, is_admin)
    should_show = (
        visible
        and bool(slides)
        and _user_should_see(db, current_user.id, row.updated_at)
    )
    return {
        "slides": slides if visible else [],
        "updated_at": row.updated_at.isoformat() if row and row.updated_at else None,
        "should_show": should_show,
        "audience": audience,
    }


@router.get("/api/whats-new/images/{image_id}")
def get_whats_new_image(
    image_id: int,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):

    is_admin = current_user.role == "admin"
    visible = _content_visible_to(is_admin, _get_audience(db))
    in_message = image_id in image_ids_of(_published_slides(db, _get_row(db), is_admin))
    image = db.get(models.WhatsNewImage, image_id) if visible and in_message else None
    if image is None:
        raise HTTPException(status_code=404, detail="Screenshot not found.")
    return Response(
        content=image.data,
        media_type=image.mime_type,
        headers={"Cache-Control": "private, max-age=86400"},
    )


@router.post("/api/whats-new/seen")
def mark_whats_new_seen(
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):

    row = _get_row(db)
    if not row or row.updated_at is None:
        return {"detail": "Nothing to mark."}
    now = utc_now()
    view = (
        db.query(models.WhatsNewView)
        .filter(models.WhatsNewView.user_id == current_user.id)
        .first()
    )
    if view:
        view.seen_version = row.updated_at
        view.seen_at = now
    else:
        view = models.WhatsNewView(
            user_id=current_user.id,
            seen_version=row.updated_at,
            seen_at=now,
        )
        db.add(view)
    db.commit()
    return {"detail": "Marked as seen."}


@router.post("/api/admin/whats-new/images", status_code=201)
def upload_whats_new_image(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_super_admin),
):

    data = file.file.read(MAX_IMAGE_BYTES + 1)
    if len(data) > MAX_IMAGE_BYTES:
        raise HTTPException(
            status_code=413,
            detail="Screenshot too large (max 2 MB). Crop it or save it as JPG, then try again.",
        )
    mime_type = detect_image_type(data)
    if mime_type is None:
        raise HTTPException(status_code=400, detail="Unsupported image. Use PNG, JPG or WebP.")
    image = models.WhatsNewImage(
        data=data,
        mime_type=mime_type,
        size_bytes=len(data),
        created_by_id=current_user.id,
    )
    db.add(image)
    db.commit()
    return {"id": image.id}


@router.put("/api/admin/whats-new")
def update_whats_new(
    data: WhatsNewUpdate,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_super_admin),
):

    slides = [
        {"title": s.title.strip(), "html": s.html, "image_id": s.image_id, "admins_only": s.admins_only}
        for s in data.slides
    ]
    if not any(slide_has_content(s) for s in slides):
        slides = []
    for number, slide in enumerate(slides, start=1):
        if not slide_has_content(slide):
            raise HTTPException(
                status_code=400,
                detail=f"Slide {number} is empty. Add a title, a screenshot or some text, or delete it.",
            )
    used_ids = image_ids_of(slides)
    if existing_image_ids(db, used_ids) != used_ids:
        raise HTTPException(
            status_code=400,
            detail="A screenshot is no longer on the server. Remove it from its slide, add it again and publish.",
        )

    content = serialize_slides(slides)
    row = _get_row(db)
    now = utc_now()
    if not row:
        row = models.SiteContent(
            key=WHATS_NEW_KEY,
            page="whats_new",
            content=content,
            updated_by_id=current_user.id,
        )
        db.add(row)
    else:
        row.content = content
        row.updated_by_id = current_user.id
        row.updated_at = now

    if data.audience is not None:
        arow = (
            db.query(models.SiteContent)
            .filter(models.SiteContent.key == WHATS_NEW_AUDIENCE_KEY)
            .first()
        )
        if not arow:
            db.add(models.SiteContent(
                key=WHATS_NEW_AUDIENCE_KEY,
                page="whats_new",
                content=data.audience,
                updated_by_id=current_user.id,
            ))
        else:
            arow.content = data.audience
            arow.updated_by_id = current_user.id

    delete_images_except(db, used_ids)
    db.commit()
    return {"detail": "What's New updated."}
