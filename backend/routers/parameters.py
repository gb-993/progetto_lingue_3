from typing import Optional, List
from datetime import datetime
from time_utils import utc_now
import io
from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, field_validator
from sqlalchemy import func, case
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload, selectinload
import auth
import models
from services.permissions import ensure_can_access_parameter
from dependencies import get_db, require_admin, get_current_user
from services.condition_rules import ConditionError, check_condition, parameters_citing
from services.logic_parser import rename_param_in_expression
from services.recompute import recompute_parameter_for_all_languages
from services.versioning import record_version
from services.edit_conflicts import ensure_not_stale, fingerprint, form_values, load_for_edit
from services.pdf_export import build_parameter_pdf, build_all_parameters_pdf
from services.excel_export import build_parameter_data_matrix_workbook
from services.param_state import compute_colors, example_has_text_sql, flag_parameter_needs_review, modified_question_ids
from services.cell_notices import cell_notices, jump_targets

import re as _re

ID_MAX_LEN = 10  # lunghezza di ParameterDef.id
_VALID_PARAM_ID_RE = _re.compile(r'^[A-Za-z0-9_]+$')

router = APIRouter(prefix="/api/admin/parameters", tags=["Parameters"])

# sezioni che si possono segnare "da completare" (colonna "To do" della lista)
NEEDS_WORK_SECTIONS = (
    "short_description",
    "long_description",
    "implicational_condition",
    "description_of_the_implicational_condition",
    "questions",
)


class QuestionRead(BaseModel):
    id: str
    text: str
    is_stop_question: bool
    is_active: bool = True

    class Config:
        from_attributes = True

class ParameterChangeLogRead(BaseModel):
    id: int
    change_note: str
    created_at: datetime

    class Config:
        from_attributes = True

class ParameterBase(BaseModel):
    id: str
    name: str
    position: int
    short_description: str = ""
    long_description: str = ""
    admin_remarks: str = ""
    implicational_condition: Optional[str] = None
    description_of_the_implicational_condition: str = ""
    is_active: bool = True
    schema: str = ""
    param_type: str = ""
    level_of_comparison: str = ""
    needs_work: List[str] = []

    @field_validator(
        "short_description", "long_description", "admin_remarks",
        "description_of_the_implicational_condition",
        mode="before",
    )
    @classmethod
    def _none_to_empty(cls, v):
        return "" if v is None else v

    @field_validator("needs_work", mode="before")
    @classmethod
    def _known_sections_only(cls, v):
        # sezioni sconosciute scartate, ordine fisso, niente doppioni
        chosen = set(v or [])
        return [section for section in NEEDS_WORK_SECTIONS if section in chosen]

class ParameterListItem(ParameterBase):
    questions_count: int = 0
    stop_count: int = 0

class ParameterUpdate(ParameterBase):
    change_note: Optional[str] = ""
    expected_fingerprint: Optional[str] = None

class ParameterDetail(ParameterBase):
    questions: List[QuestionRead] = []
    change_logs: List[ParameterChangeLogRead] = []
    fingerprint: Optional[str] = None

    class Config:
        from_attributes = True

class DeactivatePayload(BaseModel):
    password: str
    reason: Optional[str] = ""


@router.get("", response_model=List[ParameterListItem])
def get_admin_parameters(db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    Q = models.Question
    questions_count = func.coalesce(
        func.sum(case((Q.is_stop_question == False, 1), else_=0)), 0
    ).label("questions_count")
    stop_count = func.coalesce(
        func.sum(case((Q.is_stop_question == True, 1), else_=0)), 0
    ).label("stop_count")

    rows = (
        db.query(models.ParameterDef, questions_count, stop_count)
        .outerjoin(Q, Q.parameter_id == models.ParameterDef.id)
        .group_by(models.ParameterDef.id)
        .order_by(models.ParameterDef.position, models.ParameterDef.id)
        .all()
    )

    out: List[ParameterListItem] = []
    for p, qc, sc in rows:
        out.append(ParameterListItem(
            id=p.id,
            name=p.name,
            position=p.position,
            short_description=p.short_description or "",
            long_description=p.long_description or "",
            admin_remarks=p.admin_remarks or "",
            implicational_condition=p.implicational_condition,
            description_of_the_implicational_condition=p.description_of_the_implicational_condition or "",
            is_active=p.is_active,
            schema=p.schema or "",
            param_type=p.param_type or "",
            level_of_comparison=p.level_of_comparison or "",
            needs_work=p.needs_work or [],
            questions_count=int(qc or 0),
            stop_count=int(sc or 0),
        ))
    return out

@router.get("/{id}", response_model=ParameterDetail)
def get_admin_parameter(id: str, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    parameter = db.query(models.ParameterDef).options(
        joinedload(models.ParameterDef.questions),
        selectinload(models.ParameterDef.change_logs)
    ).filter(models.ParameterDef.id == id).first()
    if not parameter:
        raise HTTPException(status_code=404, detail="Parameter not found")
    return ParameterDetail.model_validate(parameter).model_copy(
        update={"fingerprint": fingerprint(_parameter_form_values(parameter))}
    )


def _parameter_form_values(parameter: models.ParameterDef) -> dict:
    return form_values(parameter, ParameterBase, exclude={"is_active"})

@router.post("", status_code=status.HTTP_201_CREATED)
def create_admin_parameter(item: ParameterBase, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    # una condizione sbagliata falserebbe i valori finali di tutte le lingue: non si salva
    try:
        check_condition(db, item.id, item.implicational_condition, is_active=item.is_active)
    except ConditionError as e:
        raise HTTPException(status_code=400, detail=str(e))
    db_item = models.ParameterDef(**item.dict())
    db.add(db_item)
    try:
        db.commit()
        db.refresh(db_item)
        record_version(db, db_item, operation="create", source="manual", user_id=current_user.id)
        db.commit()
        return db_item
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Duplicate ID or invalid data.")

class ReorderPayload(BaseModel):
    moved_id: str
    order: List[str]


@router.patch("/reorder")
def reorder_parameters(
    payload: ReorderPayload,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_admin),
):
    if not payload.order:
        raise HTTPException(status_code=400, detail="Empty order.")
    if len(payload.order) != len(set(payload.order)):
        raise HTTPException(status_code=400, detail="Duplicate IDs in order.")

    db_params = db.query(models.ParameterDef).all()
    db_ids = {p.id for p in db_params}
    payload_ids = set(payload.order)

    if db_ids != payload_ids:
        raise HTTPException(
            status_code=409,
            detail="Parameter list out of sync with the server. Please refresh the page.",
        )
    if payload.moved_id not in db_ids:
        raise HTTPException(status_code=404, detail="Moved parameter not found.")

    by_id = {p.id: p for p in db_params}
    moved = by_id[payload.moved_id]
    old_position = moved.position
    new_position = payload.order.index(payload.moved_id) + 1

    changed = False
    for idx, pid in enumerate(payload.order):
        target_pos = idx + 1
        if by_id[pid].position != target_pos:
            by_id[pid].position = target_pos
            changed = True

    if not changed:
        return {
            "detail": "No change.",
            "moved_id": payload.moved_id,
            "old_position": old_position,
            "new_position": new_position,
        }

    log = models.ParameterChangeLog(
        parameter_id=payload.moved_id,
        user_id=current_user.id,
        change_note=f"Position: {old_position} → {new_position}",
    )
    db.add(log)

    try:
        db.commit()
        record_version(
            db, moved, operation="update", source="manual",
            user_id=current_user.id,
            note=f"Reorder: position {old_position} → {new_position}",
        )
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Reorder error.")

    return {
        "detail": "Reordered.",
        "moved_id": payload.moved_id,
        "old_position": old_position,
        "new_position": new_position,
    }


@router.put("/{id}")
def update_admin_parameter(id: str, item: ParameterUpdate, background_tasks: BackgroundTasks, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    db_item = load_for_edit(db, models.ParameterDef, models.ParameterAlias, "parameter_id", id, "Parameter not found")
    ensure_not_stale(_parameter_form_values(db_item), item)

    try:
        check_condition(
            db, db_item.id, item.implicational_condition,
            is_active=db_item.is_active, other_own_ids=[item.id],
        )
    except ConditionError as e:
        raise HTTPException(status_code=400, detail=str(e))

    new_id = (item.id or "").strip()
    if not new_id:
        raise HTTPException(status_code=422, detail="Parameter ID cannot be empty.")
    if len(new_id) > ID_MAX_LEN:
        raise HTTPException(
            status_code=422,
            detail=f"Parameter ID exceeds the {ID_MAX_LEN}-character limit.",
        )
    old_id = db_item.id
    renaming = new_id != old_id
    rename_note = None
    rewritten_param_ids: list[str] = []
    if renaming:
        if not _VALID_PARAM_ID_RE.match(new_id):
            raise HTTPException(
                status_code=422,
                detail="Parameter ID can only contain letters, digits and underscore (it is used inside formulas).",
            )
        if db.query(models.ParameterDef.id).filter(models.ParameterDef.id == new_id).first():
            raise HTTPException(status_code=409, detail=f"Parameter ID '{new_id}' is already in use.")

    update_data = item.dict(exclude={'is_active', 'change_note', 'id', 'expected_fingerprint'})
    for key, value in update_data.items():
        setattr(db_item, key, value)

    if renaming:
        # il nome passa a questo parametro, anche se era il vecchio nome di un altro
        db.query(models.ParameterAlias).filter(
            models.ParameterAlias.old_id == new_id,
        ).delete(synchronize_session=False)
        db_item.id = new_id
        db.flush()
        existing_alias = (
            db.query(models.ParameterAlias)
            .filter(models.ParameterAlias.old_id == old_id)
            .first()
        )
        if existing_alias is None:
            db.add(models.ParameterAlias(parameter_id=new_id, old_id=old_id))
        else:
            existing_alias.parameter_id = new_id

        candidates = (
            db.query(models.ParameterDef)
            .filter(models.ParameterDef.implicational_condition.ilike(f"%{old_id}%"))
            .all()
        )
        for p in candidates:
            cond = p.implicational_condition or ""
            new_cond = rename_param_in_expression(cond, old_id, new_id)
            if new_cond != cond:
                p.implicational_condition = new_cond
                rewritten_param_ids.append(p.id)
                db.add(models.ParameterChangeLog(
                    parameter_id=p.id,
                    user_id=current_user.id,
                    change_note=f"[Auto] Formula updated: parameter '{old_id}' renamed to '{new_id}'",
                ))
        rename_note = f"Renamed from {old_id} to {new_id}"
        if rewritten_param_ids:
            rename_note += f" (formulas rewritten in: {', '.join(sorted(set(rewritten_param_ids)))})"

    note_parts = []
    if item.change_note and item.change_note.strip():
        note_parts.append(item.change_note.strip())
    if renaming:
        note_parts.append(f"[Renamed {old_id} -> {new_id}]")
    if note_parts:
        db.add(models.ParameterChangeLog(
            parameter_id=new_id,
            user_id=current_user.id,
            change_note=" ".join(note_parts),
        ))

    try:
        db.commit()
        record_version(db, db_item, operation="update", source="manual",
                       user_id=current_user.id, note=(rename_note or item.change_note or None))
        db.commit()
        for pid in {new_id, *rewritten_param_ids}:
            background_tasks.add_task(recompute_parameter_for_all_languages, pid)
        return db_item
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Update error.")


@router.post("/{id}/deactivate")
def deactivate_parameter(id: str, payload: DeactivatePayload, background_tasks: BackgroundTasks, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    if not auth.verify_password(payload.password, current_user.hashed_password):
        raise HTTPException(status_code=403, detail="Wrong password. Cannot deactivate.")

    db_item = db.query(models.ParameterDef).filter(models.ParameterDef.id == id).first()
    if not db_item:
        raise HTTPException(status_code=404, detail="Parameter not found")

    blocking = [p.id for p in parameters_citing(db, id) if p.is_active]
    if blocking:
        raise HTTPException(
            status_code=400,
            detail=f"Cannot deactivate: the parameter is used in the implicational conditions of these active parameters: {', '.join(blocking)}.",
        )

    db_item.is_active = False

    if payload.reason:
        log = models.ParameterChangeLog(
            parameter_id=id,
            user_id=current_user.id,
            change_note=f"DEACTIVATED. Reason: {payload.reason}"
        )
        db.add(log)

    db.commit()
    record_version(db, db_item, operation="update", source="manual",
                   user_id=current_user.id,
                   note=f"Deactivated{f': {payload.reason}' if payload.reason else ''}")
    db.commit()
    background_tasks.add_task(recompute_parameter_for_all_languages, id)
    return {"detail": "Parameter successfully deactivated."}

class ParametersInfoPdfPayload(BaseModel):
    param_ids: Optional[List[str]] = None


@router.post("/export/info-pdf")
def export_parameters_info_pdf(
    payload: ParametersInfoPdfPayload,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_admin),
):

    q = db.query(models.ParameterDef)
    if payload.param_ids:
        q = q.filter(models.ParameterDef.id.in_(payload.param_ids))
    parameters = q.order_by(models.ParameterDef.position, models.ParameterDef.id).all()

    param_ids = [p.id for p in parameters]
    questions_by_param: dict[str, list] = {pid: [] for pid in param_ids}
    if param_ids:
        questions = (
            db.query(models.Question)
            .options(selectinload(models.Question.allowed_motivations).joinedload(models.QuestionAllowedMotivation.motivation))
            # nei PDF solo le domande attive
            .filter(models.Question.parameter_id.in_(param_ids), models.Question.is_active == True)
            .order_by(models.Question.is_stop_question, models.Question.id)
            .all()
        )
        for qst in questions:
            questions_by_param.setdefault(qst.parameter_id, []).append(qst)

    pdf_bytes = build_all_parameters_pdf(parameters, questions_by_param)
    buf = io.BytesIO(pdf_bytes)
    buf.seek(0)
    ts = utc_now().strftime("%Y%m%d_%H%M%S")
    filename = f"PCM_parameters_info_{ts}.pdf"
    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{id}/pdf")
def download_parameter_pdf(id: str, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    parameter = db.query(models.ParameterDef).filter(models.ParameterDef.id == id).first()
    if not parameter:
        raise HTTPException(status_code=404, detail="Parameter not found")

    questions = (
        db.query(models.Question)
        .options(selectinload(models.Question.allowed_motivations).joinedload(models.QuestionAllowedMotivation.motivation))
        # nel PDF solo le domande attive
        .filter(models.Question.parameter_id == id, models.Question.is_active == True)
        .order_by(models.Question.is_stop_question, models.Question.id)
        .all()
    )

    pdf_bytes = build_parameter_pdf(parameter, questions)
    buf = io.BytesIO(pdf_bytes)
    buf.seek(0)
    filename = f"Parameter_{parameter.id}.pdf"
    return StreamingResponse(
        buf,
        media_type="application/pdf",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.get("/{id}/data-xlsx")
def download_parameter_data_xlsx(id: str, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):

    parameter = db.query(models.ParameterDef).filter(models.ParameterDef.id == id).first()
    if not parameter:
        raise HTTPException(status_code=404, detail="Parameter not found")

    wb = build_parameter_data_matrix_workbook(db, parameter)
    buf = io.BytesIO()
    wb.save(buf)
    buf.seek(0)
    filename = f"Parameter_{parameter.id}_data.xlsx"
    return StreamingResponse(
        buf,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="{filename}"'},
    )


@router.post("/{id}/reactivate")
def reactivate_parameter(id: str, background_tasks: BackgroundTasks, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    db_item = db.query(models.ParameterDef).filter(models.ParameterDef.id == id).first()
    if not db_item:
        raise HTTPException(status_code=404, detail="Parameter not found")

    # da attivo non può dipendere da parametri spenti
    try:
        check_condition(db, db_item.id, db_item.implicational_condition, is_active=True)
    except ConditionError as e:
        raise HTTPException(status_code=400, detail=f"Cannot reactivate this parameter. {e}")

    db_item.is_active = True
    db.commit()
    record_version(db, db_item, operation="update", source="manual",
                   user_id=current_user.id, note="Reactivated")
    db.commit()

    background_tasks.add_task(recompute_parameter_for_all_languages, id)

    return {"detail": "Parameter successfully reactivated."}


class QuickFillPayload(BaseModel):
    question_ids: Optional[List[str]] = None


@router.post("/{id}/quick-fill-answers")
def quick_fill_parameter_answers(
    id: str,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_admin),
    payload: Optional[QuickFillPayload] = None,
):
    param = db.query(models.ParameterDef).filter(models.ParameterDef.id == id).first()
    if not param:
        raise HTTPException(status_code=404, detail="Parameter not found")
    if not param.is_active:
        raise HTTPException(
            status_code=409,
            detail="Cannot quick-fill: parameter is deactivated. Reactivate it first.",
        )

    active_questions = [q for q in param.questions if q.is_active]
    if not active_questions:
        raise HTTPException(
            status_code=400,
            detail="Cannot quick-fill: parameter has no active questions.",
        )

    selected_ids = payload.question_ids if payload else None
    if selected_ids is not None:
        if not selected_ids:
            raise HTTPException(status_code=400, detail="Cannot quick-fill: no questions selected.")
        active_by_id = {q.id: q for q in active_questions}
        invalid = [qid for qid in selected_ids if qid not in active_by_id]
        if invalid:
            raise HTTPException(
                status_code=400,
                detail=f"Cannot quick-fill: not active questions of this parameter: {', '.join(invalid)}.",
            )
        active_questions = [q for q in active_questions if q.id in set(selected_ids)]

    languages = db.query(models.Language).all()
    if not languages:
        return {
            "created": 0, "skipped_existing": 0,
            "languages_touched": 0, "recompute_started": False,
        }

    q_ids = [q.id for q in active_questions]
    existing = db.query(models.Answer.language_id, models.Answer.question_id).filter(
        models.Answer.question_id.in_(q_ids)
    ).all()
    existing_set = {(lid, qid) for lid, qid in existing}

    created = 0
    skipped_existing = 0
    languages_touched: set[str] = set()
    for lang in languages:
        for q in active_questions:
            if (lang.id, q.id) in existing_set:
                skipped_existing += 1
                continue
            default = "yes" if q.is_stop_question else "no"
            db.add(models.Answer(
                language_id=lang.id,
                question_id=q.id,
                response_text=default,
                status="pending",
                comments="",
            ))
            created += 1
            languages_touched.add(lang.id)

    scope = (
        f"{len(active_questions)} selected question(s): {', '.join(q.id for q in active_questions)}. "
        if selected_ids is not None else ""
    )
    note = (
        f"Quick-fill: {scope}created {created} answers "
        f"({len([q for q in active_questions if q.is_stop_question])} stop->yes, "
        f"{len([q for q in active_questions if not q.is_stop_question])} normal->no) "
        f"across {len(languages_touched)} language(s); "
        f"skipped {skipped_existing} already-answered combinations."
    )
    record_version(
        db, param, operation="update", source="manual",
        user_id=current_user.id, note=note,
    )

    try:
        db.commit()
    except IntegrityError as e:
        db.rollback()
        raise HTTPException(
            status_code=400,
            detail=f"Could not quick-fill answers: {getattr(e, 'orig', e)}",
        )

    background_tasks.add_task(recompute_parameter_for_all_languages, id)

    return {
        "created": created,
        "skipped_existing": skipped_existing,
        "languages_touched": len(languages_touched),
        "recompute_started": True,
    }


@router.post("/{id}/questions/{question_id}/invert-answers")
def invert_question_answers(
    id: str,
    question_id: str,
    background_tasks: BackgroundTasks,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_admin),
):
    param = db.query(models.ParameterDef).filter(models.ParameterDef.id == id).first()
    if not param:
        raise HTTPException(status_code=404, detail="Parameter not found")
    if not param.is_active:
        raise HTTPException(
            status_code=409,
            detail="Cannot invert answers: parameter is deactivated. Reactivate it first.",
        )
    question = db.query(models.Question).filter(
        models.Question.id == question_id, models.Question.parameter_id == id
    ).first()
    if not question:
        raise HTTPException(status_code=404, detail="Question not found in this parameter")
    if not question.is_active:
        raise HTTPException(
            status_code=409,
            detail="Cannot invert answers: question is deactivated. Reactivate it first.",
        )

    flipped = {"yes": "no", "no": "yes"}
    answers = db.query(models.Answer).filter(
        models.Answer.question_id == question_id,
        models.Answer.response_text.in_(list(flipped)),
    ).all()

    languages_touched: set[str] = set()
    for answer in answers:
        answer.response_text = flipped[answer.response_text]
        if answer.response_text == "yes":
            db.query(models.AnswerMotivation).filter(
                models.AnswerMotivation.answer_id == answer.id
            ).delete()
        answer.updated_at = utc_now()
        db.flush()
        db.expire(answer)
        record_version(
            db, answer, operation="update", source="manual",
            user_id=current_user.id, note=f"Answers of {question_id} inverted (YES/NO)",
        )
        languages_touched.add(answer.language_id)

    if languages_touched:
        db.query(models.Language).filter(
            models.Language.id.in_(languages_touched),
            models.Language.status == "validated",
        ).update({models.Language.status: "draft"}, synchronize_session=False)
        flag_parameter_needs_review(db, id, question_id)

    try:
        db.commit()
    except IntegrityError as e:
        db.rollback()
        raise HTTPException(
            status_code=400,
            detail=f"Could not invert answers: {getattr(e, 'orig', e)}",
        )

    if languages_touched:
        background_tasks.add_task(recompute_parameter_for_all_languages, id)

    return {
        "inverted": len(answers),
        "languages_touched": len(languages_touched),
        "recompute_started": bool(languages_touched),
    }


class ConditionCheck(BaseModel):
    condition: str
    param_id: Optional[str] = None

@router.post("/validate-condition")
def validate_condition_api(payload: ConditionCheck, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    """Stesso controllo del salvataggio, per avvisare mentre si scrive la condizione."""
    if not payload.condition:
        return {"valid": True, "error": None}
    param_id = (payload.param_id or "").strip()
    existing = db.query(models.ParameterDef).filter(models.ParameterDef.id == param_id).first() if param_id else None
    try:
        check_condition(
            db, param_id, payload.condition,
            is_active=existing.is_active if existing else True,
        )
        return {"valid": True, "error": None}
    except ConditionError as e:
        return {"valid": False, "error": str(e)}

@router.get("/{id}/usage")
def get_parameter_usage(id: str, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    return [
        {"id": p.id, "name": p.name, "is_active": bool(p.is_active)}
        for p in parameters_citing(db, id)
    ]


@router.get("/{param_id}/by-language")
def get_parameter_by_language(
    param_id: str,
    db: Session = Depends(get_db),
    current_user: models.User = Depends(get_current_user),
):
    ensure_can_access_parameter(db, current_user, param_id)

    parameter = (
        db.query(models.ParameterDef)
        .filter(models.ParameterDef.id == param_id)
        .options(selectinload(models.ParameterDef.questions))
        .first()
    )
    if not parameter:
        raise HTTPException(status_code=404, detail="Parameter not found")

    active_qids = [q.id for q in parameter.questions if q.is_active]
    total_q = len(active_qids)

    answered_map: dict[str, int] = {}
    with_response_map: dict[str, int] = {}
    if active_qids:
        rows = (
            db.query(
                models.Answer.language_id,
                func.coalesce(func.sum(case((models.Answer.response_text.in_(["yes", "no"]), 1), else_=0)), 0),
                func.coalesce(func.sum(case((models.Answer.response_text.isnot(None), 1), else_=0)), 0),
            )
            .filter(models.Answer.question_id.in_(active_qids))
            .group_by(models.Answer.language_id)
            .all()
        )
        for lid, answered, with_resp in rows:
            answered_map[lid] = int(answered or 0)
            with_response_map[lid] = int(with_resp or 0)

    languages = db.query(models.Language).order_by(func.lower(models.Language.id)).all()
    colors = compute_colors(db, [l.id for l in languages], {param_id: active_qids})
    conflict_lang_ids = {
        language_id for (language_id,) in db.query(models.LanguageParameter.language_id).filter(
            models.LanguageParameter.parameter_id == param_id,
            models.LanguageParameter.warning_orig.is_(True),
        )
    }
    active_questions = sorted(
        (q for q in parameter.questions if q.is_active),
        key=lambda q: (bool(q.is_stop_question), q.id),
    )
    answer_summary_by_lang_and_question: dict[tuple[str, str], dict] = {}
    if active_qids:
        example_has_text = example_has_text_sql()
        rows = (
            db.query(
                models.Answer.language_id,
                models.Answer.question_id,
                models.Answer.response_text,
                models.Answer.internal_variation,
                func.count(case((example_has_text, 1))),
                func.count(case((models.Example.is_test.is_(True), 1))),
            )
            .outerjoin(models.Example, models.Example.answer_id == models.Answer.id)
            .filter(models.Answer.question_id.in_(active_qids))
            .group_by(
                models.Answer.id,
                models.Answer.language_id,
                models.Answer.question_id,
                models.Answer.response_text,
                models.Answer.internal_variation,
            )
        )
        for language_id, question_id, response_text, internal_variation, valid_examples, fake_examples in rows:
            answer_summary_by_lang_and_question[(language_id, question_id)] = {
                "response": response_text or "",
                "valid_examples": int(valid_examples or 0),
                "fake_examples": int(fake_examples or 0),
                "internal_variation": bool(internal_variation),
            }
    needs_review_lang_ids = {
        language_id for (language_id,) in db.query(models.LanguageParameterStatus.language_id).filter(
            models.LanguageParameterStatus.parameter_id == param_id,
            models.LanguageParameterStatus.needs_review.is_(True),
        )
    }

    marks = modified_question_ids(db, needs_review_lang_ids, active_qids)

    def question_summaries(language_id: str) -> list[dict]:
        empty = {"response": "", "valid_examples": 0, "fake_examples": 0, "internal_variation": False}
        return [
            {
                "id": q.id,
                "is_stop_question": bool(q.is_stop_question),
                **answer_summary_by_lang_and_question.get((language_id, q.id), empty),
            }
            for q in active_questions
        ]

    def language_row(l: models.Language) -> dict:
        color = colors.get((l.id, param_id), "grey")
        questions = question_summaries(l.id)
        return {
            "id": l.id,
            "name_full": l.name_full,
            "status": l.status,
            "top_level_family": l.top_level_family or "",
            "family": l.family or "",
            "grp": l.grp or "",
            "answered": answered_map.get(l.id, 0),
            "with_response": with_response_map.get(l.id, 0),
            "color": color,
            "notices": cell_notices(
                questions, color, l.id in conflict_lang_ids, l.id in needs_review_lang_ids,
                {qid for lid, qid in marks if lid == l.id},
            ),
            "targets": jump_targets(questions),
        }

    langs_out = [language_row(l) for l in languages]

    return {
        "parameter": {
            "id": parameter.id,
            "name": parameter.name,
            "short_description": parameter.short_description or "",
            "is_active": parameter.is_active,
            "total_questions": total_q,
        },
        "languages": langs_out,
    }


class LookupBase(BaseModel):
    label: str

@router.get("/lookups/schemas")
def get_schemas(db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    return [{"id": item.id, "label": item.label} for item in db.query(models.ParamSchema).all()]

@router.post("/lookups/schemas")
def create_schema(item: LookupBase, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    db_item = models.ParamSchema(label=item.label)
    db.add(db_item)
    try:
        db.commit()
        return {"id": db_item.id, "label": db_item.label}
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Schema already exists")

@router.delete("/lookups/schemas/{lookup_id}")
def delete_schema(lookup_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    item = db.query(models.ParamSchema).filter(models.ParamSchema.id == lookup_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Schema not found")
    in_use = db.query(models.ParameterDef).filter(models.ParameterDef.schema == item.label).count()
    if in_use > 0:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot delete: schema '{item.label}' is used by {in_use} parameter(s).",
        )
    db.delete(item)
    db.commit()
    return {"detail": "Schema deleted"}

@router.get("/lookups/types")
def get_types(db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    return [{"id": item.id, "label": item.label} for item in db.query(models.ParamType).all()]

@router.post("/lookups/types")
def create_type(item: LookupBase, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    db_item = models.ParamType(label=item.label)
    db.add(db_item)
    try:
        db.commit()
        return {"id": db_item.id, "label": db_item.label}
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Type already exists")

@router.delete("/lookups/types/{lookup_id}")
def delete_type(lookup_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    item = db.query(models.ParamType).filter(models.ParamType.id == lookup_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Type not found")
    in_use = db.query(models.ParameterDef).filter(models.ParameterDef.param_type == item.label).count()
    if in_use > 0:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot delete: type '{item.label}' is used by {in_use} parameter(s).",
        )
    db.delete(item)
    db.commit()
    return {"detail": "Type deleted"}

@router.get("/lookups/levels")
def get_levels(db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    return [{"id": item.id, "label": item.label} for item in db.query(models.ParamLevelOfComparison).all()]

@router.post("/lookups/levels")
def create_level(item: LookupBase, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    db_item = models.ParamLevelOfComparison(label=item.label)
    db.add(db_item)
    try:
        db.commit()
        return {"id": db_item.id, "label": db_item.label}
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=400, detail="Level already exists")

@router.delete("/lookups/levels/{lookup_id}")
def delete_level(lookup_id: int, db: Session = Depends(get_db), current_user: models.User = Depends(require_admin)):
    item = db.query(models.ParamLevelOfComparison).filter(models.ParamLevelOfComparison.id == lookup_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Level not found")
    in_use = db.query(models.ParameterDef).filter(models.ParameterDef.level_of_comparison == item.label).count()
    if in_use > 0:
        raise HTTPException(
            status_code=409,
            detail=f"Cannot delete: level '{item.label}' is used by {in_use} parameter(s).",
        )
    db.delete(item)
    db.commit()
    return {"detail": "Level deleted"}