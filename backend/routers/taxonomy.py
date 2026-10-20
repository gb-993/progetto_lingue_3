from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from sqlalchemy import func
from pydantic import BaseModel, StringConstraints
from typing import Annotated, Optional

import models
from dependencies import get_db, require_admin
from services.taxonomy_sync import realign_languages

router = APIRouter(prefix="/api/admin/taxonomy", tags=["Taxonomy"])

TaxonomyName = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=255)]


class TopFamilyCreate(BaseModel):
    name: TaxonomyName


class TopFamilyUpdate(BaseModel):
    name: Optional[TaxonomyName] = None


class FamilyCreate(BaseModel):
    name: TaxonomyName
    top_family_id: Optional[int] = None


class FamilyUpdate(BaseModel):
    name: Optional[TaxonomyName] = None
    top_family_id: Optional[int] = None
    set_top_family: bool = False


class GroupCreate(BaseModel):
    name: TaxonomyName
    family_id: Optional[int] = None


class GroupUpdate(BaseModel):
    name: Optional[TaxonomyName] = None
    family_id: Optional[int] = None
    set_family: bool = False


def _check_unique(db: Session, model, label: str, name: str, exclude_id: Optional[int] = None):
    q = db.query(model).filter(func.lower(model.name) == name.lower())
    if exclude_id is not None:
        q = q.filter(model.id != exclude_id)
    existing = q.first()
    if existing:
        raise HTTPException(status_code=400, detail=f"{label} '{existing.name}' already exists.")


def _languages_using(db: Session, column, value: str) -> int:
    return db.query(func.count(models.Language.id)).filter(column == value).scalar() or 0


def _history_note(kind: str, old_name: str, new_name: str, moved: bool, new_parent) -> str:
    changes = []
    if new_name != old_name:
        changes.append(f"renamed to '{new_name}'")
    if moved:
        changes.append(f"moved under '{new_parent.name}'" if new_parent else "moved to Unassigned")
    return f"Taxonomy: {kind} '{old_name}' {' and '.join(changes)}"


@router.get("/tree")
def get_tree(db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):

    top_families = db.query(models.TopFamily).order_by(
        models.TopFamily.position, models.TopFamily.name
    ).all()
    families = db.query(models.Family).order_by(
        models.Family.position, models.Family.name
    ).all()
    groups = db.query(models.Group).order_by(
        models.Group.position, models.Group.name
    ).all()

    languages_by_top: dict[str, list] = {}
    languages_by_family: dict[str, list] = {}
    languages_by_group: dict[str, list] = {}
    lang_rows = db.query(
        models.Language.id,
        models.Language.name_full,
        models.Language.isocode,
        models.Language.top_level_family,
        models.Language.family,
        models.Language.grp,
    ).order_by(func.lower(models.Language.id)).all()
    for lang_id, name_full, isocode, top_name, family_name, group_name in lang_rows:
        item = {"id": lang_id, "name_full": name_full, "isocode": isocode or ""}
        for index, value in ((languages_by_top, top_name), (languages_by_family, family_name), (languages_by_group, group_name)):
            if value:
                index.setdefault(value, []).append(item)

    groups_by_family: dict[Optional[int], list] = {}
    for g in groups:
        langs = languages_by_group.get(g.name, [])
        groups_by_family.setdefault(g.family_id, []).append({
            "id": g.id,
            "name": g.name,
            "position": g.position,
            "family_id": g.family_id,
            "language_count": len(langs),
            "languages": langs,
        })

    families_by_top: dict[Optional[int], list] = {}
    for f in families:
        langs = languages_by_family.get(f.name, [])
        families_by_top.setdefault(f.top_family_id, []).append({
            "id": f.id,
            "name": f.name,
            "position": f.position,
            "top_family_id": f.top_family_id,
            "language_count": len(langs),
            "languages": langs,
            "groups": groups_by_family.get(f.id, []),
        })

    top_families_out = []
    for tf in top_families:
        langs = languages_by_top.get(tf.name, [])
        top_families_out.append({
            "id": tf.id,
            "name": tf.name,
            "position": tf.position,
            "language_count": len(langs),
            "languages": langs,
            "families": families_by_top.get(tf.id, []),
        })

    orphan_families = families_by_top.get(None, [])
    orphan_groups = groups_by_family.get(None, [])

    def _unnormalized(languages_by_name: dict, known_names: set) -> list:
        return sorted([
            {"name": n, "language_count": len(langs)}
            for n, langs in languages_by_name.items() if n not in known_names
        ], key=lambda x: x["name"])

    unnormalized = {
        "top_families": _unnormalized(languages_by_top, {tf.name for tf in top_families}),
        "families": _unnormalized(languages_by_family, {f.name for f in families}),
        "groups": _unnormalized(languages_by_group, {g.name for g in groups}),
    }

    return {
        "top_families": top_families_out,
        "orphan_families": orphan_families,
        "orphan_groups": orphan_groups,
        "unnormalized": unnormalized,
    }


@router.post("/top-families")
def create_top_family(payload: TopFamilyCreate, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    _check_unique(db, models.TopFamily, "Top-family", payload.name)
    max_pos = db.query(func.coalesce(func.max(models.TopFamily.position), -1)).scalar()
    tf = models.TopFamily(name=payload.name, position=int(max_pos) + 1)
    db.add(tf)
    db.flush()
    realign_languages(
        db, tf, matched_name=tf.name, clear_missing_parents=False,
        user_id=current_user.id, note=f"Taxonomy: linked to new top-family '{tf.name}'",
    )
    db.commit()
    db.refresh(tf)
    return {"id": tf.id, "name": tf.name, "position": tf.position}


@router.patch("/top-families/{tf_id}")
def update_top_family(tf_id: int, payload: TopFamilyUpdate, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    tf = db.get(models.TopFamily, tf_id)
    if not tf:
        raise HTTPException(404, "Top-family not found")
    if payload.name is not None and payload.name != tf.name:
        _check_unique(db, models.TopFamily, "Top-family", payload.name, exclude_id=tf.id)
        old_name = tf.name
        tf.name = payload.name
        db.flush()
        realign_languages(
            db, tf, matched_name=old_name, clear_missing_parents=False,
            user_id=current_user.id, note=_history_note("top-family", old_name, tf.name, False, None),
        )
    db.commit()
    db.refresh(tf)
    return {"id": tf.id, "name": tf.name, "position": tf.position}


@router.delete("/top-families/{tf_id}")
def delete_top_family(tf_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    tf = db.get(models.TopFamily, tf_id)
    if not tf:
        raise HTTPException(404, "Top-family not found")
    child_count = db.query(func.count(models.Family.id)).filter(models.Family.top_family_id == tf.id).scalar() or 0
    if child_count > 0:
        raise HTTPException(400, f"Cannot delete: {child_count} subfamilies still attached. Reassign them first.")
    lang_count = _languages_using(db, models.Language.top_level_family, tf.name)
    if lang_count > 0:
        raise HTTPException(400, f"Cannot delete: {lang_count} languages still reference '{tf.name}'.")
    db.delete(tf)
    db.commit()
    return {"ok": True}


@router.post("/families")
def create_family(payload: FamilyCreate, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    _check_unique(db, models.Family, "Subfamily", payload.name)
    if payload.top_family_id is not None:
        if not db.get(models.TopFamily, payload.top_family_id):
            raise HTTPException(400, "Top-family not found")
    max_pos = db.query(func.coalesce(func.max(models.Family.position), -1)).scalar()
    f = models.Family(name=payload.name, top_family_id=payload.top_family_id, position=int(max_pos) + 1)
    db.add(f)
    db.flush()
    realign_languages(
        db, f, matched_name=f.name, clear_missing_parents=False,
        user_id=current_user.id, note=f"Taxonomy: linked to new subfamily '{f.name}'",
    )
    db.commit()
    db.refresh(f)
    return {"id": f.id, "name": f.name, "top_family_id": f.top_family_id, "position": f.position}


@router.patch("/families/{f_id}")
def update_family(f_id: int, payload: FamilyUpdate, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    f = db.get(models.Family, f_id)
    if not f:
        raise HTTPException(404, "Subfamily not found")
    old_name = f.name
    new_name = payload.name if payload.name is not None else f.name
    if new_name != old_name:
        _check_unique(db, models.Family, "Subfamily", new_name, exclude_id=f.id)
    moved = payload.set_top_family and payload.top_family_id != f.top_family_id
    new_top = None
    if moved and payload.top_family_id is not None:
        new_top = db.get(models.TopFamily, payload.top_family_id)
        if not new_top:
            raise HTTPException(400, "Top-family not found")

    if new_name != old_name or moved:
        f.name = new_name
        if moved:
            f.top_family_id = payload.top_family_id
        db.flush()
        realign_languages(
            db, f, matched_name=old_name, clear_missing_parents=moved,
            user_id=current_user.id, note=_history_note("subfamily", old_name, new_name, moved, new_top),
        )
    db.commit()
    db.refresh(f)
    return {"id": f.id, "name": f.name, "top_family_id": f.top_family_id, "position": f.position}


@router.delete("/families/{f_id}")
def delete_family(f_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    f = db.get(models.Family, f_id)
    if not f:
        raise HTTPException(404, "Subfamily not found")
    child_count = db.query(func.count(models.Group.id)).filter(models.Group.family_id == f.id).scalar() or 0
    if child_count > 0:
        raise HTTPException(400, f"Cannot delete: {child_count} groups still attached. Reassign them first.")
    lang_count = _languages_using(db, models.Language.family, f.name)
    if lang_count > 0:
        raise HTTPException(400, f"Cannot delete: {lang_count} languages still reference '{f.name}'.")
    db.delete(f)
    db.commit()
    return {"ok": True}


@router.post("/groups")
def create_group(payload: GroupCreate, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    _check_unique(db, models.Group, "Group", payload.name)
    if payload.family_id is not None:
        if not db.get(models.Family, payload.family_id):
            raise HTTPException(400, "Subfamily not found")
    max_pos = db.query(func.coalesce(func.max(models.Group.position), -1)).scalar()
    g = models.Group(name=payload.name, family_id=payload.family_id, position=int(max_pos) + 1)
    db.add(g)
    db.flush()
    realign_languages(
        db, g, matched_name=g.name, clear_missing_parents=False,
        user_id=current_user.id, note=f"Taxonomy: linked to new group '{g.name}'",
    )
    db.commit()
    db.refresh(g)
    return {"id": g.id, "name": g.name, "family_id": g.family_id, "position": g.position}


@router.patch("/groups/{g_id}")
def update_group(g_id: int, payload: GroupUpdate, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    g = db.get(models.Group, g_id)
    if not g:
        raise HTTPException(404, "Group not found")
    old_name = g.name
    new_name = payload.name if payload.name is not None else g.name
    if new_name != old_name:
        _check_unique(db, models.Group, "Group", new_name, exclude_id=g.id)
    moved = payload.set_family and payload.family_id != g.family_id
    new_family = None
    if moved and payload.family_id is not None:
        new_family = db.get(models.Family, payload.family_id)
        if not new_family:
            raise HTTPException(400, "Subfamily not found")

    if new_name != old_name or moved:
        g.name = new_name
        if moved:
            g.family_id = payload.family_id
        db.flush()
        realign_languages(
            db, g, matched_name=old_name, clear_missing_parents=moved,
            user_id=current_user.id, note=_history_note("group", old_name, new_name, moved, new_family),
        )
    db.commit()
    db.refresh(g)
    return {"id": g.id, "name": g.name, "family_id": g.family_id, "position": g.position}


@router.delete("/groups/{g_id}")
def delete_group(g_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    g = db.get(models.Group, g_id)
    if not g:
        raise HTTPException(404, "Group not found")
    lang_count = _languages_using(db, models.Language.grp, g.name)
    if lang_count > 0:
        raise HTTPException(400, f"Cannot delete: {lang_count} languages still reference '{g.name}'.")
    db.delete(g)
    db.commit()
    return {"ok": True}


class ReorderPayload(BaseModel):
    ids: list[int]


@router.post("/reorder/top-families")
def reorder_top_families(payload: ReorderPayload, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    for idx, tf_id in enumerate(payload.ids):
        db.query(models.TopFamily).filter(models.TopFamily.id == tf_id).update(
            {models.TopFamily.position: idx}, synchronize_session=False
        )
    db.commit()
    return {"ok": True}


@router.post("/reorder/families")
def reorder_families(payload: ReorderPayload, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    for idx, f_id in enumerate(payload.ids):
        db.query(models.Family).filter(models.Family.id == f_id).update(
            {models.Family.position: idx}, synchronize_session=False
        )
    db.commit()
    return {"ok": True}


@router.post("/reorder/groups")
def reorder_groups(payload: ReorderPayload, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    for idx, g_id in enumerate(payload.ids):
        db.query(models.Group).filter(models.Group.id == g_id).update(
            {models.Group.position: idx}, synchronize_session=False
        )
    db.commit()
    return {"ok": True}
