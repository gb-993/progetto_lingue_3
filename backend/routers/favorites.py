from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import func
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import models
from dependencies import get_db, get_current_user
from services.permissions import is_admin

router = APIRouter(prefix="/api/me", tags=["Favorites"])


class FavoritesUpdate(BaseModel):
    ids: list[str]
    favorite: bool


def _update_favorites(db: Session, user: models.User, payload: FavoritesUpdate, model, item_column, id_column, accessible, noun: str) -> dict:
    ids = set(payload.ids)
    if not payload.favorite:
        db.query(model).filter(model.user_id == user.id, item_column.in_(ids)).delete(synchronize_session=False)
        db.commit()
        return {"detail": "Removed from favorites."}

    existing = {item_id for (item_id,) in db.query(id_column).filter(id_column.in_(ids))}
    if existing != ids:
        raise HTTPException(status_code=404, detail=f"{noun.capitalize()} not found")
    allowed = {item_id for (item_id,) in accessible.with_entities(id_column).filter(id_column.in_(ids))}
    if allowed != ids:
        raise HTTPException(status_code=403, detail=f"You are not authorized to access this {noun}.")

    already = {item_id for (item_id,) in db.query(item_column).filter(model.user_id == user.id, item_column.in_(ids))}
    for item_id in sorted(ids - already):
        db.add(model(user_id=user.id, **{item_column.key: item_id}))
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
    return {"detail": "Added to favorites."}


def _accessible_languages(db: Session, user: models.User):
    query = db.query(models.Language)
    if not is_admin(user):
        query = query.filter(models.Language.assigned_user_id == user.id)
    return query


@router.get("/favorite-languages")
def get_my_favorite_languages(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    query = (
        _accessible_languages(db, current_user)
        .join(models.FavoriteLanguage, models.FavoriteLanguage.language_id == models.Language.id)
        .filter(models.FavoriteLanguage.user_id == current_user.id)
    )
    return [
        {"id": l.id, "name_full": l.name_full}
        for l in query.order_by(func.lower(models.Language.id)).all()
    ]


@router.patch("/favorite-languages")
def update_my_favorite_languages(payload: FavoritesUpdate, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    return _update_favorites(
        db, current_user, payload, models.FavoriteLanguage, models.FavoriteLanguage.language_id,
        models.Language.id, _accessible_languages(db, current_user), "language",
    )


def _accessible_parameters(db: Session, user: models.User):
    query = db.query(models.ParameterDef)
    if not is_admin(user):
        query = query.join(
            models.UserParameterAssignment,
            models.UserParameterAssignment.parameter_id == models.ParameterDef.id,
        ).filter(models.UserParameterAssignment.user_id == user.id)
    return query


def _parameter_items(query) -> list[dict]:
    return [
        {"id": p.id, "name": p.name}
        for p in query.order_by(func.lower(models.ParameterDef.id)).all()
    ]


@router.get("/parameters")
def get_my_parameters(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    return _parameter_items(_accessible_parameters(db, current_user))


@router.get("/favorite-parameters")
def get_my_favorite_parameters(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    return _parameter_items(
        _accessible_parameters(db, current_user)
        .join(models.FavoriteParameter, models.FavoriteParameter.parameter_id == models.ParameterDef.id)
        .filter(models.FavoriteParameter.user_id == current_user.id)
    )


@router.patch("/favorite-parameters")
def update_my_favorite_parameters(payload: FavoritesUpdate, db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    return _update_favorites(
        db, current_user, payload, models.FavoriteParameter, models.FavoriteParameter.parameter_id,
        models.ParameterDef.id, _accessible_parameters(db, current_user), "parameter",
    )
