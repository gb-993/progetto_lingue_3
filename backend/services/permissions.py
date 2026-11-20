from fastapi import HTTPException
from sqlalchemy.orm import Session

import models


def is_admin(user: models.User) -> bool:
    return user.role == "admin"


def is_assigned_to_language(user: models.User, language: models.Language) -> bool:
    return language.assigned_user_id == user.id


def is_assigned_to_parameter(db: Session, user: models.User, parameter_id: str) -> bool:
    return db.query(models.UserParameterAssignment).filter(
        models.UserParameterAssignment.user_id == user.id,
        models.UserParameterAssignment.parameter_id == parameter_id,
    ).first() is not None


def assigned_parameter_ids(db: Session, user: models.User) -> list[str]:
    return [
        parameter_id for (parameter_id,) in db.query(models.UserParameterAssignment.parameter_id)
        .filter(models.UserParameterAssignment.user_id == user.id)
        .order_by(models.UserParameterAssignment.parameter_id)
    ]


def ensure_can_access_language(user: models.User, language: models.Language) -> None:
    if not (is_admin(user) or is_assigned_to_language(user, language)):
        raise HTTPException(status_code=403, detail="You are not authorized to access this language.")


def ensure_can_access_parameter(db: Session, user: models.User, parameter_id: str) -> None:
    if not (is_admin(user) or is_assigned_to_parameter(db, user, parameter_id)):
        raise HTTPException(status_code=403, detail="You are not authorized to access this parameter.")


def ensure_can_edit_block(db: Session, user: models.User, language: models.Language, parameter_id: str) -> None:
    if not (
        is_admin(user)
        or is_assigned_to_language(user, language)
        or is_assigned_to_parameter(db, user, parameter_id)
    ):
        raise HTTPException(status_code=403, detail="You are not authorized to modify this language.")


def ensure_can_submit(user: models.User, language: models.Language) -> None:
    if is_admin(user):
        raise HTTPException(status_code=403, detail="Confirm is reserved for the assigned user. Admins validate or send back.")
    if not is_assigned_to_language(user, language):
        raise HTTPException(status_code=403, detail="Only the user assigned to this language can confirm it.")
