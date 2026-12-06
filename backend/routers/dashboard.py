from collections import Counter
from datetime import timedelta

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import func, not_

import models
from time_utils import utc_now
from dependencies import get_db, require_admin, get_current_user
from services.dag_eval import formula_problems
from services.param_state import (
    GREEN,
    active_param_questions,
    compute_colors,
    language_completion_from_colors,
)

router = APIRouter(prefix="/api", tags=["Dashboard"])


def _user_label(u: models.User | None) -> dict | None:
    if u is None:
        return None
    full = (f"{u.name or ''} {u.surname or ''}").strip() or u.email
    return {"id": u.id, "name": full, "email": u.email}


def _answerable_questions(db: Session) -> dict[str, list[str]]:
    """Come il badge della lista lingue: solo parametri con domande attive."""
    return {
        param_id: question_ids
        for param_id, question_ids in active_param_questions(db).items()
        if question_ids
    }


def _language_progress(db: Session, langs, answerable_questions: dict[str, list[str]]) -> list[dict]:
    total_params = len(answerable_questions)
    colors = compute_colors(db, [l.id for l in langs], answerable_questions)
    rows = []
    for l in langs:
        param_colors = [colors[(l.id, param_id)] for param_id in answerable_questions]
        complete_params = sum(1 for color in param_colors if color == GREEN)
        rows.append({
            "id": l.id,
            "name_full": l.name_full,
            "family": l.family,
            "status": l.status,
            "completion": l.completion_override or language_completion_from_colors(param_colors),
            "completion_forced": l.completion_override is not None,
            "rejection_note": l.rejection_note,
            "complete_params": complete_params,
            "total_params": total_params,
            "progress_pct": round(100 * complete_params / total_params) if total_params else 0,
            "submitted_at": l.submitted_at.isoformat() if l.submitted_at else None,
            "reviewed_at": l.reviewed_at.isoformat() if l.reviewed_at else None,
        })
    return rows


def _parameter_progress(db: Session, params, answerable_questions: dict[str, list[str]]) -> list[dict]:
    if not params:
        return []
    all_language_ids = [lang_id for (lang_id,) in db.query(models.Language.id)]
    parameter_questions = {p.id: answerable_questions.get(p.id, []) for p in params}
    colors = compute_colors(db, all_language_ids, parameter_questions)
    total_languages = len(all_language_ids)
    rows = []
    for p in params:
        language_colors = [colors[(lang_id, p.id)] for lang_id in all_language_ids]
        complete_languages = sum(1 for color in language_colors if color == GREEN)
        rows.append({
            "id": p.id,
            "name": p.name,
            "completion": language_completion_from_colors(language_colors),
            "complete_languages": complete_languages,
            "total_languages": total_languages,
            "progress_pct": round(100 * complete_languages / total_languages) if total_languages else 0,
        })
    return rows


def _language_names(db: Session) -> dict[str, str]:
    return {lid: name for lid, name in db.query(models.Language.id, models.Language.name_full)}


def _by_language(pairs, names: dict[str, str]) -> list[dict]:
    groups: dict[str, dict] = {}
    for language_id, parameter_id, count in pairs:
        group = groups.setdefault(language_id, {
            "language_id": language_id,
            "language_name": names.get(language_id, language_id),
            "params": [],
        })
        group["params"].append({"id": parameter_id, "count": count})
    return sorted(groups.values(), key=lambda g: g["language_id"].lower())


def to_fix(db: Session) -> dict:
    active_ids = [pid for (pid,) in db.query(models.ParameterDef.id).filter(models.ParameterDef.is_active == True)]
    names = _language_names(db)

    conflicts = db.query(
        models.LanguageParameter.language_id, models.LanguageParameter.parameter_id,
    ).filter(
        models.LanguageParameter.warning_orig == True,
        models.LanguageParameter.parameter_id.in_(active_ids),
    ).all()

    to_recheck = db.query(
        models.LanguageParameterStatus.language_id, models.LanguageParameterStatus.parameter_id,
    ).filter(
        models.LanguageParameterStatus.needs_review == True,
        models.LanguageParameterStatus.parameter_id.in_(active_ids),
    ).all()

    fake_examples = db.query(
        models.Answer.language_id, models.Question.parameter_id, func.count(models.Example.id),
    ).join(
        models.Answer, models.Answer.id == models.Example.answer_id,
    ).join(
        models.Question, models.Question.id == models.Answer.question_id,
    ).filter(
        models.Example.is_test == True,
        models.Question.is_active == True,
        models.Question.parameter_id.in_(active_ids),
    ).group_by(models.Answer.language_id, models.Question.parameter_id).all()

    needs_work = db.query(models.ParameterDef.id, models.ParameterDef.needs_work).filter(
        models.ParameterDef.is_active == True,
    ).order_by(models.ParameterDef.position).all()

    return {
        "conflicts": _by_language([(lang, param, 1) for lang, param in conflicts], names),
        "unusable_conditions": [
            {"param_id": problem["param_id"], "reason": problem["reason"]}
            for problem in formula_problems(db)
        ],
        "to_recheck": _by_language([(lang, param, 1) for lang, param in to_recheck], names),
        "fake_examples": _by_language(fake_examples, names),
        "needs_work": [
            {"id": pid, "sections": list(sections)}
            for pid, sections in needs_work if sections
        ],
    }


def _iso(value):
    return value.isoformat() if value else None


def _user_name(user: models.User) -> str:
    return _user_label(user)["name"]


def _add_who_and_when(db: Session, languages: list[dict], parameters: list[dict]) -> None:
    language_users = {
        lang_id: _user_name(user)
        for lang_id, user in db.query(models.Language.id, models.User).join(
            models.User, models.User.id == models.Language.assigned_user_id,
        )
    }
    language_last = dict(
        db.query(models.Answer.language_id, func.max(models.Answer.updated_at)).group_by(models.Answer.language_id)
    )
    for row in languages:
        row["assigned"] = [language_users[row["id"]]] if row["id"] in language_users else []
        row["last_change"] = _iso(language_last.get(row["id"]))

    parameter_users: dict[str, list[str]] = {}
    for param_id, user in db.query(models.UserParameterAssignment.parameter_id, models.User).join(
        models.User, models.User.id == models.UserParameterAssignment.user_id,
    ):
        parameter_users.setdefault(param_id, []).append(_user_name(user))
    parameter_last = dict(
        db.query(models.Question.parameter_id, func.max(models.Answer.updated_at))
        .join(models.Answer, models.Answer.question_id == models.Question.id)
        .group_by(models.Question.parameter_id)
    )
    for row in parameters:
        row["assigned"] = sorted(parameter_users.get(row["id"], []))
        row["last_change"] = _iso(parameter_last.get(row["id"]))


TEAM_ACTIVITY_DAYS = 7
TEAM_ACTIVITY_LIMIT = 10
TEAM_ACTIVITY_LANGUAGES = 3


def team_activity(db: Session) -> list[dict]:
    since = utc_now() - timedelta(days=TEAM_ACTIVITY_DAYS)
    versions = db.query(
        models.EntityVersion.user_id, models.EntityVersion.entity_type,
        models.EntityVersion.entity_id, models.EntityVersion.created_at,
    ).filter(
        models.EntityVersion.created_at >= since,
        models.EntityVersion.source == "manual",
        models.EntityVersion.user_id.isnot(None),
    ).all()

    people: dict[int, dict] = {}
    for user_id, entity_type, entity_id, created_at in versions:
        person = people.setdefault(user_id, {"answers": 0, "other_edits": 0, "languages": Counter(), "last_at": None})
        if entity_type == "answer":
            person["answers"] += 1
            person["languages"][entity_id.split(":", 1)[0]] += 1
        else:
            person["other_edits"] += 1
        if person["last_at"] is None or created_at > person["last_at"]:
            person["last_at"] = created_at

    users = {u.id: u for u in db.query(models.User).filter(models.User.id.in_(list(people)))} if people else {}
    rows = [
        {
            "user": _user_name(users[user_id]),
            "answers": person["answers"],
            "languages": [lang for lang, _ in person["languages"].most_common(TEAM_ACTIVITY_LANGUAGES)],
            "more_languages": max(0, len(person["languages"]) - TEAM_ACTIVITY_LANGUAGES),
            "other_edits": person["other_edits"],
            "last_at": _iso(person["last_at"]),
        }
        for user_id, person in people.items() if user_id in users
    ]
    rows.sort(key=lambda row: row["last_at"] or "", reverse=True)
    return rows[:TEAM_ACTIVITY_LIMIT]


LAST_WORKED_ON_LIMIT = 20
LAST_WORKED_ON_SCAN = 300
WORKED_ON_TYPES = ("answer", "parameter", "question", "language")


def last_worked_on(db: Session, user_id: int) -> list[dict]:
    versions = db.query(
        models.EntityVersion.entity_type, models.EntityVersion.entity_id, models.EntityVersion.created_at,
    ).filter(
        models.EntityVersion.user_id == user_id,
        models.EntityVersion.source == "manual",
        models.EntityVersion.entity_type.in_(WORKED_ON_TYPES),
    ).order_by(models.EntityVersion.created_at.desc()).limit(LAST_WORKED_ON_SCAN).all()

    answer_question_ids = {
        entity_id.split(":", 1)[1] for entity_type, entity_id, _ in versions
        if entity_type == "answer" and ":" in entity_id
    }
    parameter_of = dict(
        db.query(models.Question.id, models.Question.parameter_id)
        .filter(models.Question.id.in_(answer_question_ids))
    ) if answer_question_ids else {}

    items, seen = [], set()
    for entity_type, entity_id, created_at in versions:
        if entity_type == "answer":
            language_id, _, question_id = entity_id.partition(":")
            parameter_id = parameter_of.get(question_id)
            if not parameter_id:
                continue
            key = ("block", language_id, parameter_id)
            item = {"kind": "block", "language_id": language_id, "parameter_id": parameter_id}
        else:
            key = (entity_type, entity_id)
            item = {"kind": entity_type, "id": entity_id}
        if key in seen:
            continue
        seen.add(key)
        items.append({**item, "at": created_at.isoformat() if created_at else None})
        if len(items) == LAST_WORKED_ON_LIMIT:
            break
    return items


@router.get("/admin/dashboard")
def get_admin_dashboard(db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):

    to_review_rows = db.query(models.Language).options(
        joinedload(models.Language.assigned_user)
    ).filter(
        models.Language.status == "submitted"
    ).order_by(models.Language.submitted_at.asc().nullslast()).all()

    to_review = [{
        "id": l.id,
        "name_full": l.name_full,
        "family": l.family,
        "submitted_at": l.submitted_at.isoformat() if l.submitted_at else None,
        "assigned_user": _user_label(l.assigned_user),
    } for l in to_review_rows]

    answerable_questions = _answerable_questions(db)
    all_languages = db.query(models.Language).order_by(func.lower(models.Language.name_full)).all()
    active_params = db.query(models.ParameterDef).filter(
        models.ParameterDef.id.in_(list(answerable_questions)),
    ).order_by(func.lower(models.ParameterDef.id)).all()
    languages_progress = _language_progress(db, all_languages, answerable_questions)
    parameters_progress = _parameter_progress(db, active_params, answerable_questions)
    _add_who_and_when(db, languages_progress, parameters_progress)

    status_counts_rows = db.query(
        models.Language.status,
        func.count(models.Language.id),
    ).group_by(models.Language.status).all()
    status_counts = {s: c for s, c in status_counts_rows}

    all_langs_rows = db.query(
        models.Language.id,
        models.Language.name_full,
        models.Language.status,
    ).order_by(func.lower(models.Language.id)).all()

    languages_by_status: dict[str, list[dict]] = {
        "draft": [],
        "submitted": [],
        "validated": [],
    }
    for lid, lname, lstatus in all_langs_rows:
        if lstatus in languages_by_status:
            languages_by_status[lstatus].append({"id": lid, "name_full": lname})

    changes_rows = db.query(models.ParameterChangeLog).options(
        joinedload(models.ParameterChangeLog.user),
        joinedload(models.ParameterChangeLog.parameter),
    ).filter(
        not_(models.ParameterChangeLog.change_note.startswith("Test edit")),
        not_(models.ParameterChangeLog.change_note.startswith("Test new question")),
        not_(models.ParameterChangeLog.change_note.startswith("DEACTIVATED")),
    ).order_by(models.ParameterChangeLog.created_at.desc()).limit(50).all()

    recent_changes = [{
        "id": c.id,
        "parameter_id": c.parameter_id,
        "parameter_name": c.parameter.name if c.parameter else "(deleted)",
        "change_note": c.change_note,
        "created_at": c.created_at.isoformat() if c.created_at else None,
        "user": _user_label(c.user),
    } for c in changes_rows]

    return {
        "to_fix": to_fix(db),
        "last_worked_on": last_worked_on(db, current_user.id),
        "team_activity": team_activity(db),
        "to_review": to_review,
        "languages_progress": languages_progress,
        "parameters_progress": parameters_progress,
        "recent_changes": recent_changes,
        "languages_by_status": languages_by_status,
        "stats": {
            "by_status": {
                "draft": status_counts.get("draft", 0),
                "submitted": status_counts.get("submitted", 0),
                "validated": status_counts.get("validated", 0),
            },
        }
    }


@router.get("/user/dashboard")
def get_user_dashboard(db: Session = Depends(get_db), current_user: models.User = Depends(get_current_user)):
    """Lingue assegnate all'utente, con status e completamento."""
    langs = db.query(models.Language).filter(
        models.Language.assigned_user_id == current_user.id
    ).order_by(func.lower(models.Language.id)).all()

    answerable_questions = _answerable_questions(db)
    languages = _language_progress(db, langs, answerable_questions)

    assigned_parameters = (
        db.query(models.ParameterDef)
        .join(models.UserParameterAssignment, models.UserParameterAssignment.parameter_id == models.ParameterDef.id)
        .filter(models.UserParameterAssignment.user_id == current_user.id)
        .order_by(models.ParameterDef.id)
        .all()
    )
    parameters = _parameter_progress(db, assigned_parameters, answerable_questions)

    return {"languages": languages, "parameters": parameters}
