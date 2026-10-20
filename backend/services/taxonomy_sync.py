from typing import Optional, Union

from sqlalchemy.orm import Session

import models
from services.versioning import record_version

TaxonomyEntity = Union[models.TopFamily, models.Family, models.Group]

LANGUAGE_COLUMN_BY_LEVEL = {
    models.TopFamily: models.Language.top_level_family,
    models.Family: models.Language.family,
    models.Group: models.Language.grp,
}


def _hierarchy(db: Session, entity: TaxonomyEntity):
    if isinstance(entity, models.TopFamily):
        return entity, None, None
    if isinstance(entity, models.Family):
        top = db.get(models.TopFamily, entity.top_family_id) if entity.top_family_id else None
        return top, entity, None
    family = db.get(models.Family, entity.family_id) if entity.family_id else None
    top = db.get(models.TopFamily, family.top_family_id) if family and family.top_family_id else None
    return top, family, entity


def _labels(lang: models.Language) -> tuple:
    return (lang.top_level_family or "", lang.family or "", lang.grp or "")


def realign_languages(
    db: Session,
    entity: TaxonomyEntity,
    *,
    matched_name: str,
    clear_missing_parents: bool,
    user_id: Optional[int],
    note: str,
) -> int:
    top, family, group = _hierarchy(db, entity)
    column = LANGUAGE_COLUMN_BY_LEVEL[type(entity)]
    languages = db.query(models.Language).filter(column == matched_name).all()

    changed_languages = 0
    for lang in languages:
        before = _labels(lang)
        if group is not None:
            lang.grp, lang.group_id = group.name, group.id
        if family is not None:
            lang.family, lang.family_id = family.name, family.id
        elif group is not None and clear_missing_parents:
            lang.family, lang.family_id = "", None
        if top is not None:
            lang.top_level_family, lang.top_family_id = top.name, top.id
        elif clear_missing_parents:
            lang.top_level_family, lang.top_family_id = "", None

        if _labels(lang) != before:
            db.flush()
            record_version(db, lang, operation="update", source="manual", user_id=user_id, note=note)
            changed_languages += 1
    return changed_languages
