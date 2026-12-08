"""Export Excel: workbook per lingua, lista lingue, schema, glossario e backup."""
from __future__ import annotations
from dataclasses import dataclass
from typing import Iterable, List, Optional
from datetime import datetime
import io
import json
import os
import warnings
import zipfile

from openpyxl import Workbook
from openpyxl.cell import WriteOnlyCell
from openpyxl.styles import Font, Alignment, PatternFill
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.table import Table, TableStyleInfo
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload, selectinload

import models
from config import LEGAL_DOCUMENTS_DIR
from services.citation import apply_excel_citation


# header compatibili con il vecchio progetto

DATABASE_MODEL_HEADERS = [
    "Language",
    "Language_ID",
    "Parameter_Label",
    "Question_ID",
    "Language_Answer",
    "Language_Comments",
    "Language_Examples",
    "Language_Example_Transliteration",
    "Language_Example_Gloss",
    "Language_Example_Translation",
    "Language_References",
    # "TEST" = esempio segnaposto
    "Language_Example_Is_Test",
    # admin note del parametro, ripetuta su ogni riga
    "Motivations",
    "Admin_Note",
    "Language_Internal_Variation",
]

EXAMPLES_HEADERS = [
    "Language ID",
    "Question ID",
    "Example #",
    "Example text",
    "Transliteration",
    "Gloss",
    "English translation",
    "Reference",
    "Is Test",
]

ANSWERS_HEADERS = [
    "Language ID",
    "Parameter Label",
    "Question ID",
    "Question",
    "Question status",
    "Answer",
    "Parameter value",
    "Motivation",
    "Comments",
    "Internal variation",
]

# sheet schema
MOTIVATIONS_HEADERS = ["ID", "Code", "Label"]

PARAMETERS_HEADERS = [
    "ID", "Position", "Name", "Schema", "Type", "Level",
    "Short Description", "Long Description",
    "Implicational Condition", "Explanation of Implicational Condition",
    "Is Active",
]

QUESTIONS_HEADERS = [
    "ID", "Parameter ID", "Text", "Template Type",
    "Instruction", "Instruction YES", "Instruction NO",
    "Example YES", "Help Info",
    "Is Stop Question", "Is Active",
]

QUESTION_ALLOWED_MOTIVATIONS_HEADERS = ["Question ID", "Motivation Code"]

# sheet solo admin
ADMIN_NOTES_HEADERS = ["Parameter ID", "Parameter Name", "Admin Note"]

LANGUAGE_LIST_HEADERS = [
    "Name",
    "ID",
    "Top-level family",
    "Family",
    "Group",
    "ISO code",
    "Glottocode",
    "Location",
    "Latitude",
    "Longitude",
    "Supervisor",
    "Informant",
    "Historical",
    "Source",
    "Status",
    "Assigned user",
    "Email",
    "Date last change",
]


_BOLD_WHITE = Font(bold=True, color="FFFFFF")


def _split_lines_to_str(value: Optional[str]) -> str:
    """Normalizza newlines per concatenare in cella multilinea."""
    if not value:
        return ""
    return str(value).replace("\r\n", "\n").replace("\r", "\n")


def _style_table(ws, name: str, n_cols: int, widths: List[int]):
    """Applica TableStyle e larghezze colonne."""
    if ws.max_row < 2:
        for idx, w in enumerate(widths, start=1):
            if idx > n_cols:
                break
            ws.column_dimensions[get_column_letter(idx)].width = w
        return
    ref = f"A1:{get_column_letter(n_cols)}{ws.max_row}"
    tbl = Table(displayName=name, ref=ref)
    tbl.tableStyleInfo = _table_style()
    ws.add_table(tbl)
    ws.freeze_panes = "A2"
    for idx, w in enumerate(widths, start=1):
        if idx > n_cols:
            break
        ws.column_dimensions[get_column_letter(idx)].width = w


def _table_style() -> TableStyleInfo:
    return TableStyleInfo(
        name="TableStyleMedium2",
        showFirstColumn=False, showLastColumn=False,
        showRowStripes=True, showColumnStripes=False,
    )


def _bold_header_row(ws, n_cols: int):
    for i in range(1, n_cols + 1):
        ws.cell(row=1, column=i).font = _BOLD_WHITE


_DB_BATCH_SIZE = 500


class _StreamedTable:
    def __init__(self, wb: Workbook, title: str, table_name: str,
                 headers: List[str], widths: List[int]):
        self._ws = wb.create_sheet(title)
        self._table_name = table_name
        self._headers = headers
        self._data_rows = 0
        for idx, width in enumerate(widths[:len(headers)], start=1):
            self._ws.column_dimensions[get_column_letter(idx)].width = width

    def __enter__(self) -> "_StreamedTable":
        return self

    def append(self, row: list) -> None:
        if self._data_rows == 0:
            self._ws.freeze_panes = "A2"
            self._append_header()
        self._ws.append(row)
        self._data_rows += 1

    def _append_header(self) -> None:
        cells = []
        for header in self._headers:
            cell = WriteOnlyCell(self._ws, value=header)
            cell.font = _BOLD_WHITE
            cells.append(cell)
        self._ws.append(cells)

    def __exit__(self, exc_type, exc, tb) -> None:
        if exc_type is not None:
            return
        if self._data_rows == 0:
            self._append_header()
            return
        ref = f"A1:{get_column_letter(len(self._headers))}{self._data_rows + 1}"
        table = Table(displayName=self._table_name, ref=ref)
        table.tableStyleInfo = _table_style()
        table._initialise_columns()
        for column, header in zip(table.tableColumns, self._headers):
            column.name = header
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")
            self._ws.add_table(table)


def _pretty_qc_from_status(status: Optional[str]) -> str:
    """Status di un Answer come etichetta leggibile."""
    s = (status or "").lower()
    if s == "approved":
        return "Done"
    if s in ("waiting_for_approval", "waiting"):
        return "Needs review"
    return "Not compiled"


# workbook di una lingua

@dataclass
class _LanguageWorkbookSchema:
    params: List[models.ParameterDef]
    questions_by_param: dict
    motivations_by_id: dict


def _load_language_workbook_schema(db: Session, include_inactive: bool) -> _LanguageWorkbookSchema:
    params_query = db.query(models.ParameterDef)
    questions_query = db.query(models.Question)
    if not include_inactive:
        params_query = params_query.filter(models.ParameterDef.is_active == True)
        questions_query = questions_query.filter(models.Question.is_active == True)

    questions_by_param: dict[str, list[models.Question]] = {}
    for q in questions_query.order_by(
        models.Question.parameter_id, models.Question.is_stop_question, models.Question.id,
    ).all():
        questions_by_param.setdefault(q.parameter_id, []).append(q)

    return _LanguageWorkbookSchema(
        params=params_query.order_by(models.ParameterDef.position, models.ParameterDef.id).all(),
        questions_by_param=questions_by_param,
        motivations_by_id={m.id: m for m in db.query(models.Motivation).all()},
    )


def build_language_workbook(
    db: Session,
    lang: models.Language,
    is_admin: bool = True,
    include_inactive: bool = False,
    schema: Optional[_LanguageWorkbookSchema] = None,
) -> Workbook:
    """Workbook di una lingua: 7 sheet per admin, solo Examples per gli altri."""
    schema = schema or _load_language_workbook_schema(db, include_inactive)
    params = schema.params
    questions_by_param = schema.questions_by_param
    mot_by_id = schema.motivations_by_id

    answers = (
        db.query(models.Answer)
        .options(selectinload(models.Answer.examples), selectinload(models.Answer.answer_motivations))
        .filter(models.Answer.language_id == lang.id)
        .all()
    )
    answers_by_qid = {a.question_id: a for a in answers}

    examples_by_qid: dict[str, list[models.Example]] = {}
    for a in answers:
        if a.examples:
            examples_by_qid[a.question_id] = sorted(
                list(a.examples),
                key=lambda e: _example_sort_key(e),
            )

    notes_by_pid = {
        s.parameter_id: (s.admin_note or "")
        for s in db.query(models.LanguageParameterStatus)
        .filter(models.LanguageParameterStatus.language_id == lang.id)
        .all()
        if s.admin_note
    }

    wb = Workbook()

    # sheet Examples (sempre)
    ws_examples = wb.active
    ws_examples.title = "Examples"
    ws_examples.append(EXAMPLES_HEADERS)
    _bold_header_row(ws_examples, len(EXAMPLES_HEADERS))

    for p in params:
        for q in questions_by_param.get(p.id, []):
            for ex in examples_by_qid.get(q.id, []):
                ws_examples.append([
                    lang.id,
                    q.id,
                    ex.number or "",
                    ex.textarea or "",
                    ex.transliteration or "",
                    ex.gloss or "",
                    ex.translation or "",
                    ex.reference or "",
                    "TEST" if ex.is_test else "",
                ])

    _style_table(ws_examples, "Examples", len(EXAMPLES_HEADERS), [14, 14, 10, 36, 22, 22, 26, 24, 8])

    if not is_admin:
        apply_excel_citation(wb)
        return wb

    # sheet Database_model (admin)
    ws_db = wb.create_sheet("Database_model", 0)
    ws_db.append(DATABASE_MODEL_HEADERS)
    _bold_header_row(ws_db, len(DATABASE_MODEL_HEADERS))

    for p in params:
        param_admin_note = notes_by_pid.get(p.id, "")
        for q in questions_by_param.get(p.id, []):
            a = answers_by_qid.get(q.id)
            lang_answer = ""
            lang_comments = ""
            lang_internal_variation = ""
            mot_codes_str = ""
            if a:
                if a.response_text == "yes":
                    lang_answer = "YES"
                elif a.response_text == "no":
                    lang_answer = "NO"
                elif a.response_text == "unsure":
                    lang_answer = "UNSURE"
                elif a.response_text == "missing":
                    lang_answer = "MISSING"
                lang_comments = a.comments or ""
                lang_internal_variation = "YES" if a.internal_variation else ""
                # codici, non label: restano stabili
                codes = []
                for am in a.answer_motivations:
                    m = mot_by_id.get(am.motivation_id)
                    if m and m.code:
                        codes.append(m.code)
                mot_codes_str = "; ".join(codes)

            ex_list = examples_by_qid.get(q.id, [])
            cell_examples = "\n".join((ex.textarea or "") for ex in ex_list) if ex_list else ""
            cell_translit = "\n".join((ex.transliteration or "") for ex in ex_list) if ex_list else ""
            cell_gloss = "\n".join((ex.gloss or "") for ex in ex_list) if ex_list else ""
            cell_transl = "\n".join((ex.translation or "") for ex in ex_list) if ex_list else ""
            cell_refs = "\n".join((ex.reference or "") for ex in ex_list) if ex_list else ""
            cell_is_test = "\n".join(("TEST" if ex.is_test else "") for ex in ex_list) if ex_list else ""

            ws_db.append([
                lang.name_full,
                lang.id,
                p.id,
                q.id,
                lang_answer,
                lang_comments,
                cell_examples,
                cell_translit,
                cell_gloss,
                cell_transl,
                cell_refs,
                cell_is_test,
                mot_codes_str,
                param_admin_note,
                lang_internal_variation,
            ])

    _style_table(
        ws_db, "DatabaseModel", len(DATABASE_MODEL_HEADERS),
        [18, 12, 14, 18, 12, 26, 30, 22, 22, 22, 22, 10, 22, 30, 14],
    )

    # wrap + allineamento in alto (vedi DEV-NOTES.md)
    _MULTILINE_COLS = (
        "Language_Comments", "Language_Examples", "Language_Example_Transliteration",
        "Language_Example_Gloss", "Language_Example_Translation",
        "Language_References", "Language_Example_Is_Test", "Admin_Note",
    )
    _wrap_top = Alignment(wrap_text=True, vertical="top")
    _col_idx = {name: i + 1 for i, name in enumerate(DATABASE_MODEL_HEADERS)}
    for r in range(2, ws_db.max_row + 1):
        for col_name in _MULTILINE_COLS:
            ws_db.cell(row=r, column=_col_idx[col_name]).alignment = _wrap_top

    # sheet Answers (admin)
    ws_ans = wb.create_sheet("Answers", 1)
    ws_ans.append(ANSWERS_HEADERS)
    _bold_header_row(ws_ans, len(ANSWERS_HEADERS))

    lp_qs = (
        db.query(models.LanguageParameter)
        .options(selectinload(models.LanguageParameter.eval))
        .filter(models.LanguageParameter.language_id == lang.id)
        .all()
    )
    value_orig_by_pid = {lp.parameter_id: (lp.value_orig or "") for lp in lp_qs}
    value_eval_by_pid: dict[str, str] = {}
    for lp in lp_qs:
        if lp.eval and lp.eval.value_eval:
            value_eval_by_pid[lp.parameter_id] = lp.eval.value_eval
        else:
            value_eval_by_pid[lp.parameter_id] = ""

    for p in params:
        for q in questions_by_param.get(p.id, []):
            a = answers_by_qid.get(q.id)
            param_value = value_eval_by_pid.get(q.parameter_id) or value_orig_by_pid.get(q.parameter_id) or ""
            if a:
                mot_codes = []
                for am in a.answer_motivations:
                    m = mot_by_id.get(am.motivation_id)
                    if m:
                        mot_codes.append(m.label or m.code)
                ws_ans.append([
                    lang.id,
                    p.id,
                    q.id,
                    q.text or "",
                    _pretty_qc_from_status(a.status),
                    a.response_text or "",
                    param_value,
                    "; ".join(mot_codes),
                    a.comments or "",
                    "Yes" if a.internal_variation else "",
                ])
            else:
                ws_ans.append([
                    lang.id,
                    p.id,
                    q.id,
                    q.text or "",
                    "Not compiled",
                    "",
                    param_value,
                    "",
                    "",
                    "",
                ])

    _style_table(ws_ans, "Answers", len(ANSWERS_HEADERS), [14, 18, 14, 36, 18, 10, 16, 28, 26, 14])

    # sheet Admin Notes (solo parametri con nota)
    ws_notes = wb.create_sheet("Admin Notes")
    ws_notes.append(ADMIN_NOTES_HEADERS)
    _bold_header_row(ws_notes, len(ADMIN_NOTES_HEADERS))

    for p in params:
        note = notes_by_pid.get(p.id, "")
        if note:
            ws_notes.append([p.id, p.name or "", note])

    _style_table(ws_notes, "AdminNotes", len(ADMIN_NOTES_HEADERS), [14, 36, 60])


    apply_excel_citation(wb)
    return wb


def _example_sort_key(ex: models.Example):
    """Ordina gli esempi per number, poi per id."""
    try:
        return (0, int(ex.number or "0"), ex.id or 0)
    except (ValueError, TypeError):
        return (1, str(ex.number or ""), ex.id or 0)


def build_parameter_data_matrix_workbook(db: Session, parameter) -> Workbook:
    """Matrice esempi di un parametro: righe = lingue, colonne = question attive."""
    questions = (
        db.query(models.Question)
        .filter(
            models.Question.parameter_id == parameter.id,
            models.Question.is_active == True,  # noqa: E712
        )
        .order_by(models.Question.is_stop_question, models.Question.id)
        .all()
    )
    q_ids = [q.id for q in questions]

    languages = db.query(models.Language).order_by(func.lower(models.Language.id)).all()

    examples_by_cell: dict[tuple[str, str], list[str]] = {}
    if q_ids:
        answers = (
            db.query(models.Answer)
            .options(joinedload(models.Answer.examples))
            .filter(models.Answer.question_id.in_(q_ids))
            .all()
        )
        for a in answers:
            texts = [
                _split_lines_to_str(ex.textarea).strip()
                for ex in sorted(a.examples, key=_example_sort_key)
            ]
            texts = [t for t in texts if t]
            if texts:
                examples_by_cell[(a.question_id, a.language_id)] = texts

    wb = Workbook()
    ws = wb.active
    ws.title = "Data"

    header_fill = PatternFill("solid", fgColor="4472C4")
    header_align = Alignment(vertical="center", horizontal="center", wrap_text=True)
    top_wrap = Alignment(vertical="top", wrap_text=True)

    ws.merge_cells("A1:A2")
    corner = ws.cell(row=1, column=1, value="Language")
    corner.font = _BOLD_WHITE
    corner.fill = header_fill
    corner.alignment = header_align
    ws.cell(row=2, column=1).fill = header_fill

    # riga 1 = id question, riga 2 = testo
    for j, q in enumerate(questions, start=2):
        c1 = ws.cell(row=1, column=j, value=q.id)
        c1.font = _BOLD_WHITE
        c1.fill = header_fill
        c1.alignment = header_align
        c2 = ws.cell(row=2, column=j, value=_split_lines_to_str(q.text))
        c2.font = Font(bold=True, color="FFFFFF", size=9)
        c2.fill = header_fill
        c2.alignment = header_align

    for i, lang in enumerate(languages, start=3):
        name = lang.name_full or ""
        label = f"{lang.id} — {name}" if name else str(lang.id)
        lc = ws.cell(row=i, column=1, value=label)
        lc.font = Font(bold=True)
        lc.alignment = top_wrap
        for j, q in enumerate(questions, start=2):
            texts = examples_by_cell.get((q.id, lang.id))
            if texts:
                value = (
                    "\n\n".join(f"{k}) {t}" for k, t in enumerate(texts, start=1))
                    if len(texts) > 1 else texts[0]
                )
            else:
                value = ""
            cell = ws.cell(row=i, column=j, value=value)
            cell.alignment = top_wrap

    ws.column_dimensions["A"].width = 30
    for j in range(2, len(questions) + 2):
        ws.column_dimensions[get_column_letter(j)].width = 40
    ws.freeze_panes = "B3"

    apply_excel_citation(wb)
    return wb


# lista lingue

def _xlsx_sanitize(v):
    """Valori non adatti a Excel -> stringa."""
    if v is None:
        return ""
    if isinstance(v, bool):
        return "Yes" if v else "No"
    if isinstance(v, datetime):
        return v.replace(tzinfo=None) if v.tzinfo else v
    return v


def build_language_list_workbook(
    db: Session,
    languages: Iterable[models.Language],
) -> Workbook:
    """Workbook con lo sheet Languages."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Languages"
    ws.append(LANGUAGE_LIST_HEADERS)
    _bold_header_row(ws, len(LANGUAGE_LIST_HEADERS))

    languages = list(languages)
    assigned_user_ids = {L.assigned_user_id for L in languages if L.assigned_user_id}
    users_by_id = {
        u.id: u for u in db.query(models.User).filter(models.User.id.in_(assigned_user_ids)).all()
    } if assigned_user_ids else {}

    for L in languages:
        assigned_name = ""
        assigned_email = ""
        if L.assigned_user_id:
            user = users_by_id.get(L.assigned_user_id)
            if user:
                full = f"{user.name or ''} {user.surname or ''}".strip()
                assigned_name = full or (user.email or "")
                assigned_email = user.email or ""

        ws.append([
            _xlsx_sanitize(L.name_full),
            _xlsx_sanitize(L.id),
            _xlsx_sanitize(L.top_level_family),
            _xlsx_sanitize(L.family),
            _xlsx_sanitize(L.grp),
            _xlsx_sanitize(L.isocode),
            _xlsx_sanitize(L.glottocode),
            _xlsx_sanitize(L.location),
            _xlsx_sanitize(float(L.latitude) if L.latitude is not None else None),
            _xlsx_sanitize(float(L.longitude) if L.longitude is not None else None),
            _xlsx_sanitize(L.supervisor),
            _xlsx_sanitize(L.informant),
            _xlsx_sanitize(L.historical_language),
            _xlsx_sanitize(L.source),
            _xlsx_sanitize(L.status or "draft"),
            _xlsx_sanitize(assigned_name),
            _xlsx_sanitize(assigned_email),
            L.updated_at if L.updated_at is not None else None,
        ])

    # serve il fill: senza, l'header bianco non si vede
    n_cols = len(LANGUAGE_LIST_HEADERS)
    widths = [22, 10, 16, 16, 14, 10, 12, 18, 10, 10, 16, 16, 10, 28, 12, 22, 26, 18]
    _style_table(ws, "Languages", n_cols, widths)

    # ultima colonna come data
    last_col = get_column_letter(n_cols)
    for cell in ws[last_col][1:]:
        cell.number_format = "yyyy-mm-dd hh:mm"

    apply_excel_citation(wb)
    return wb


# workbook schema

def _append_schema_sheets(db: Session, wb: Workbook) -> None:
    """Aggiunge in coda i 4 sheet schema."""
    # Motivations
    ws_mot = wb.create_sheet("Motivations")
    ws_mot.append(MOTIVATIONS_HEADERS)
    _bold_header_row(ws_mot, len(MOTIVATIONS_HEADERS))
    motivations = db.query(models.Motivation).order_by(models.Motivation.code).all()
    motivation_codes = {m.id: m.code for m in motivations}
    for m in motivations:
        ws_mot.append([
            m.id,
            m.code or "",
            m.label or "",
        ])
    _style_table(ws_mot, "Motivations", len(MOTIVATIONS_HEADERS), [8, 14, 50])

    # Parameters
    ws_par = wb.create_sheet("Parameters")
    ws_par.append(PARAMETERS_HEADERS)
    _bold_header_row(ws_par, len(PARAMETERS_HEADERS))
    for p in db.query(models.ParameterDef).order_by(models.ParameterDef.position, models.ParameterDef.id).all():
        ws_par.append([
            p.id,
            p.position,
            p.name or "",
            p.schema or "",
            p.param_type or "",
            p.level_of_comparison or "",
            p.short_description or "",
            p.long_description or "",
            p.implicational_condition or "",
            p.description_of_the_implicational_condition or "",
            "Yes" if p.is_active else "No",
        ])
    _style_table(ws_par, "Parameters", len(PARAMETERS_HEADERS), [10, 8, 30, 16, 16, 18, 30, 30, 22, 30, 10])

    # Questions
    ws_q = wb.create_sheet("Questions")
    ws_q.append(QUESTIONS_HEADERS)
    _bold_header_row(ws_q, len(QUESTIONS_HEADERS))
    for q in db.query(models.Question).order_by(
        models.Question.parameter_id, models.Question.is_stop_question, models.Question.id,
    ).all():
        ws_q.append([
            q.id,
            q.parameter_id,
            q.text or "",
            q.template_type or "",
            q.instruction or "",
            q.instruction_yes or "",
            q.instruction_no or "",
            q.example_yes or "",
            q.help_info or "",
            "Yes" if q.is_stop_question else "No",
            "Yes" if q.is_active else "No",
        ])
    _style_table(ws_q, "Questions", len(QUESTIONS_HEADERS), [16, 14, 36, 14, 24, 24, 24, 24, 24, 12, 10])

    # QuestionAllowedMotivations
    ws_qam = wb.create_sheet("QuestionAllowedMotivations")
    ws_qam.append(QUESTION_ALLOWED_MOTIVATIONS_HEADERS)
    _bold_header_row(ws_qam, len(QUESTION_ALLOWED_MOTIVATIONS_HEADERS))
    for qam in (
        db.query(models.QuestionAllowedMotivation)
        .order_by(models.QuestionAllowedMotivation.question_id)
        .all()
    ):
        ws_qam.append([
            qam.question_id,
            motivation_codes.get(qam.motivation_id) or "",
        ])
    _style_table(ws_qam, "QuestionAllowedMotivations", len(QUESTION_ALLOWED_MOTIVATIONS_HEADERS), [16, 14])


def build_schema_workbook(db: Session) -> Workbook:
    """Workbook con i 4 sheet schema, per l'editing offline."""
    wb = Workbook()
    default = wb.active
    wb.remove(default)
    _append_schema_sheets(db, wb)
    apply_excel_citation(wb)
    return wb


# glossario

GLOSSARY_HEADERS = ["Word", "Description"]


def build_glossary_workbook(db: Session) -> Workbook:
    """Workbook con il solo sheet Glossary (Word, Description)."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Glossary"
    ws.append(GLOSSARY_HEADERS)
    _bold_header_row(ws, len(GLOSSARY_HEADERS))

    for g in db.query(models.Glossary).order_by(models.Glossary.word).all():
        ws.append([_xlsx_sanitize(g.word), _xlsx_sanitize(g.description)])

    _style_table(ws, "Glossary", len(GLOSSARY_HEADERS), [22, 60])
    apply_excel_citation(wb)
    return wb


# workbook extra, solo nel bundle full (vedi DEV-NOTES.md)

SITE_CONTENT_HEADERS = ["Key", "Content", "Page", "Updated At", "Updated By Email"]

SUBMISSIONS_HEADERS = ["ID", "Language ID", "Submitted By Email", "Submitted At", "Note"]
SUBMISSION_ANSWERS_HEADERS = [
    "ID", "Submission ID", "Question Code", "Response Text", "Comments",
]
SUBMISSION_EXAMPLES_HEADERS = [
    "ID", "Submission ID", "Question Code",
    "Textarea", "Transliteration", "Gloss", "Translation", "Reference", "Is Test",
]
SUBMISSION_ANSWER_MOTIVATIONS_HEADERS = [
    "ID", "Submission ID", "Question Code", "Motivation Code", "Motivation Label",
]
SUBMISSION_PARAMS_HEADERS = [
    "ID", "Submission ID", "Parameter ID",
    "Value Orig", "Warning Orig", "Value Eval", "Warning Eval", "Evaluated At",
]

PARAMETER_SUBMISSIONS_HEADERS = [
    "ID", "Parameter ID", "Parameter Name",
    "Submitted By Email", "Submitted At", "Note",
    "Short Description", "Long Description",
    "Implicational Condition", "Description Of Implicational Condition",
    "Is Active", "Position", "Schema", "Param Type", "Level Of Comparison",
]
PARAMETER_SUBMISSION_QUESTIONS_HEADERS = [
    "ID", "Submission ID", "Question Code", "Text", "Template Type",
    "Instruction", "Instruction YES", "Instruction NO",
    "Example YES", "Help Info", "Is Stop Question", "Is Active",
]
PARAMETER_SUBMISSION_ALLOWED_MOTIVATIONS_HEADERS = [
    "ID", "Question ID", "Motivation Code", "Motivation Label",
]

ARCHIVED_QUESTIONS_HEADERS = [
    "ID", "Original Question ID", "Parameter ID", "Parameter Name",
    "Text", "Template Type",
    "Instruction", "Instruction YES", "Instruction NO",
    "Example YES", "Help Info", "Is Stop Question", "Is Active",
    "Archived At", "Archived By Email", "Archive Note",
    "Answers Count", "Examples Count",
]
ARCHIVED_QUESTION_MOTIVATIONS_HEADERS = [
    "ID", "Archived Question ID", "Motivation Code", "Motivation Label",
]
ARCHIVED_ANSWERS_HEADERS = [
    "ID", "Archived Question ID", "Language ID", "Language Name Full",
    "Status", "Response Text", "Comments", "Original Updated At", "Internal Variation",
]
ARCHIVED_EXAMPLES_HEADERS = [
    "ID", "Archived Answer ID", "Number",
    "Textarea", "Transliteration", "Gloss", "Translation", "Reference",
]
ARCHIVED_ANSWER_MOTIVATIONS_HEADERS = [
    "ID", "Archived Answer ID", "Motivation Code", "Motivation Label",
]

PARAMETER_CHANGE_LOGS_HEADERS = [
    "ID", "Parameter ID", "User Email", "Change Note", "Created At",
]
PARAMETER_FLAGS_HEADERS = [
    "Language ID", "Parameter ID", "Needs Review",
]

LANGUAGE_ALIASES_HEADERS = ["Old ID", "Language ID", "Created At"]
PARAMETER_ALIASES_HEADERS = ["Old ID", "Parameter ID", "Created At"]
QUESTION_ALIASES_HEADERS = ["Old ID", "Question ID", "Created At"]

USERS_HEADERS = [
    "ID", "Email", "Name", "Surname", "Role", "Is Active",
    "Terms Accepted", "Terms Accepted At", "Date Joined", "Assigned Languages",
    "Assigned Parameters",
]

LEGAL_DOCUMENTS_HEADERS = [
    "ID", "Type", "Version", "File Path", "SHA256",
    "Published At", "Is Current", "Vexatious Clauses", "Note",
]
CONSENTS_HEADERS = [
    "ID", "User Email", "Document Type", "Document Version",
    "Accepted At", "IP Address", "User Agent", "Method",
    "Vexatious Clauses Approved", "Revoked At", "Revocation Reason",
]

TOP_FAMILIES_HEADERS = ["Name", "Position"]
FAMILIES_HEADERS = ["Name", "Position", "Top Family"]
GROUPS_HEADERS = ["Name", "Position", "Family"]
PARAMETER_LIST_HEADERS = ["Label"]
PARAMETER_LIST_SHEETS = [
    ("ParameterSchemas", models.ParamSchema),
    ("ParameterTypes", models.ParamType),
    ("ParameterLevels", models.ParamLevelOfComparison),
]

LANGUAGE_STATE_HEADERS = [
    "Language ID", "Position", "Top Family", "Family", "Group",
    "Completion Override", "Rejection Note", "Submitted At", "Reviewed At", "Updated At",
]
PARAMETER_STATE_HEADERS = ["Parameter ID", "Admin Remarks", "Needs Work"]
MODIFIED_QUESTION_MARKS_HEADERS = ["Language ID", "Question ID", "Created At"]
ANSWER_STATE_HEADERS = ["Language ID", "Question ID", "Status", "Updated At"]


def _user_email_map(db: Session) -> dict:
    """{user.id: email}: nei file extras gli utenti sono per email (vedi DEV-NOTES.md)."""
    return {u.id: u.email for u in db.query(models.User.id, models.User.email).all()}


def build_site_content_workbook(db: Session) -> Workbook:
    wb = Workbook()
    ws = wb.active
    ws.title = "SiteContents"
    ws.append(SITE_CONTENT_HEADERS)
    _bold_header_row(ws, len(SITE_CONTENT_HEADERS))

    user_email = _user_email_map(db)
    for r in db.query(models.SiteContent).order_by(models.SiteContent.key).all():
        ws.append([
            _xlsx_sanitize(r.key),
            _xlsx_sanitize(r.content),
            _xlsx_sanitize(r.page),
            _xlsx_sanitize(r.updated_at),
            user_email.get(r.updated_by_id, "") if r.updated_by_id else "",
        ])

    _style_table(ws, "SiteContents", len(SITE_CONTENT_HEADERS), [22, 60, 18, 18, 28])
    apply_excel_citation(wb)
    return wb


def build_submissions_workbook(db: Session) -> Workbook:
    """5 sheet: Submissions (master) + 4 figlie con FK su Submission ID."""
    wb = Workbook(write_only=True)

    user_email = _user_email_map(db)

    with _StreamedTable(wb, "Submissions", "Submissions", SUBMISSIONS_HEADERS,
                        [10, 14, 26, 18, 30]) as ws:
        for s in db.query(models.Submission).order_by(models.Submission.id).yield_per(_DB_BATCH_SIZE):
            ws.append([
                s.id,
                s.language_id,
                user_email.get(s.submitted_by_id, "") if s.submitted_by_id else "",
                _xlsx_sanitize(s.submitted_at),
                s.note or "",
            ])

    with _StreamedTable(wb, "SubmissionAnswers", "SubmissionAnswers", SUBMISSION_ANSWERS_HEADERS,
                        [10, 14, 14, 14, 30]) as ws:
        for sa in (
            db.query(models.SubmissionAnswer)
            .order_by(models.SubmissionAnswer.submission_id, models.SubmissionAnswer.id)
            .yield_per(_DB_BATCH_SIZE)
        ):
            ws.append([sa.id, sa.submission_id, sa.question_code, sa.response_text or "", sa.comments or ""])

    with _StreamedTable(wb, "SubmissionExamples", "SubmissionExamples", SUBMISSION_EXAMPLES_HEADERS,
                        [10, 14, 14, 36, 22, 22, 26, 24, 8]) as ws:
        for se in (
            db.query(models.SubmissionExample)
            .order_by(models.SubmissionExample.submission_id, models.SubmissionExample.id)
            .yield_per(_DB_BATCH_SIZE)
        ):
            ws.append([
                se.id, se.submission_id, se.question_code,
                se.textarea or "", se.transliteration or "",
                se.gloss or "", se.translation or "", se.reference or "",
                "TEST" if se.is_test else "",
            ])

    with _StreamedTable(wb, "SubmissionAnswerMotivations", "SubmissionAnswerMotivations",
                        SUBMISSION_ANSWER_MOTIVATIONS_HEADERS, [10, 14, 14, 16, 30]) as ws:
        for sam in (
            db.query(models.SubmissionAnswerMotivation)
            .order_by(models.SubmissionAnswerMotivation.submission_id, models.SubmissionAnswerMotivation.id)
            .yield_per(_DB_BATCH_SIZE)
        ):
            ws.append([sam.id, sam.submission_id, sam.question_code, sam.motivation_code, sam.motivation_label or ""])

    with _StreamedTable(wb, "SubmissionParams", "SubmissionParams", SUBMISSION_PARAMS_HEADERS,
                        [10, 14, 14, 12, 12, 12, 12, 18]) as ws:
        for sp in (
            db.query(models.SubmissionParam)
            .order_by(models.SubmissionParam.submission_id, models.SubmissionParam.id)
            .yield_per(_DB_BATCH_SIZE)
        ):
            ws.append([
                sp.id, sp.submission_id, sp.parameter_id,
                sp.value_orig or "", "Yes" if sp.warning_orig else "No",
                sp.value_eval or "", "Yes" if sp.warning_eval else "No",
                _xlsx_sanitize(sp.evaluated_at),
            ])

    apply_excel_citation(wb)
    return wb


def build_parameter_submissions_workbook(db: Session) -> Workbook:
    """3 sheet: ParameterSubmissions (master) + Questions + AllowedMotivations."""
    wb = Workbook(write_only=True)
    user_email = _user_email_map(db)

    with _StreamedTable(wb, "ParameterSubmissions", "ParameterSubmissions", PARAMETER_SUBMISSIONS_HEADERS,
                        [8, 10, 24, 26, 18, 24, 30, 30, 22, 30, 10, 10, 14, 14, 18]) as ws:
        for ps in (
            db.query(models.ParameterSubmission)
            .order_by(models.ParameterSubmission.id)
            .yield_per(_DB_BATCH_SIZE)
        ):
            ws.append([
                ps.id, ps.parameter_id, ps.parameter_name or "",
                user_email.get(ps.submitted_by_id, "") if ps.submitted_by_id else "",
                _xlsx_sanitize(ps.submitted_at), ps.note or "",
                ps.short_description or "", ps.long_description or "",
                ps.implicational_condition or "",
                ps.description_of_the_implicational_condition or "",
                "Yes" if ps.is_active else "No",
                ps.position if ps.position is not None else "",
                ps.schema or "", ps.param_type or "", ps.level_of_comparison or "",
            ])

    with _StreamedTable(wb, "Questions", "ParamSubmissionQuestions", PARAMETER_SUBMISSION_QUESTIONS_HEADERS,
                        [8, 10, 14, 36, 14, 24, 24, 24, 24, 24, 12, 10]) as ws:
        for psq in (
            db.query(models.ParameterSubmissionQuestion)
            .order_by(models.ParameterSubmissionQuestion.submission_id,
                      models.ParameterSubmissionQuestion.id)
            .yield_per(_DB_BATCH_SIZE)
        ):
            ws.append([
                psq.id, psq.submission_id, psq.question_code, psq.text or "",
                psq.template_type or "", psq.instruction or "",
                psq.instruction_yes or "", psq.instruction_no or "",
                psq.example_yes or "", psq.help_info or "",
                "Yes" if psq.is_stop_question else "No",
                "Yes" if psq.is_active else "No",
            ])

    with _StreamedTable(wb, "AllowedMotivations", "ParamSubmissionAllowedMotivations",
                        PARAMETER_SUBMISSION_ALLOWED_MOTIVATIONS_HEADERS, [8, 12, 16, 30]) as ws:
        for am in (
            db.query(models.ParameterSubmissionAllowedMotivation)
            .order_by(models.ParameterSubmissionAllowedMotivation.question_id,
                      models.ParameterSubmissionAllowedMotivation.id)
            .yield_per(_DB_BATCH_SIZE)
        ):
            ws.append([am.id, am.question_id, am.motivation_code, am.motivation_label or ""])

    apply_excel_citation(wb)
    return wb


def build_archived_questions_workbook(db: Session) -> Workbook:
    """5 sheet: ArchivedQuestions + 4 figlie/nipoti (3 livelli di gerarchia)."""
    wb = Workbook(write_only=True)
    user_email = _user_email_map(db)

    with _StreamedTable(wb, "ArchivedQuestions", "ArchivedQuestions", ARCHIVED_QUESTIONS_HEADERS,
                        [8, 14, 10, 24, 36, 14, 24, 24, 24, 24, 24, 12, 10, 18, 26, 30, 10, 10]) as ws:
        for aq in (
            db.query(models.ArchivedQuestion)
            .order_by(models.ArchivedQuestion.id)
            .yield_per(_DB_BATCH_SIZE)
        ):
            ws.append([
                aq.id, aq.original_question_id, aq.parameter_id, aq.parameter_name or "",
                aq.text or "", aq.template_type or "",
                aq.instruction or "", aq.instruction_yes or "", aq.instruction_no or "",
                aq.example_yes or "", aq.help_info or "",
                "Yes" if aq.is_stop_question else "No",
                "Yes" if aq.is_active else "No",
                _xlsx_sanitize(aq.archived_at),
                user_email.get(aq.archived_by_id, "") if aq.archived_by_id else "",
                aq.archive_note or "",
                aq.answers_count or 0, aq.examples_count or 0,
            ])

    with _StreamedTable(wb, "ArchivedQuestionMotivations", "ArchivedQuestionMotivations",
                        ARCHIVED_QUESTION_MOTIVATIONS_HEADERS, [8, 14, 16, 30]) as ws:
        for aqm in (
            db.query(models.ArchivedQuestionMotivation)
            .order_by(models.ArchivedQuestionMotivation.archived_question_id,
                      models.ArchivedQuestionMotivation.id)
            .yield_per(_DB_BATCH_SIZE)
        ):
            ws.append([aqm.id, aqm.archived_question_id, aqm.motivation_code, aqm.motivation_label or ""])

    with _StreamedTable(wb, "ArchivedAnswers", "ArchivedAnswers", ARCHIVED_ANSWERS_HEADERS,
                        [8, 14, 12, 22, 14, 14, 30, 18, 12]) as ws:
        for aa in (
            db.query(models.ArchivedAnswer)
            .order_by(models.ArchivedAnswer.archived_question_id, models.ArchivedAnswer.id)
            .yield_per(_DB_BATCH_SIZE)
        ):
            ws.append([
                aa.id, aa.archived_question_id, aa.language_id, aa.language_name_full or "",
                aa.status or "", aa.response_text or "", aa.comments or "",
                _xlsx_sanitize(aa.original_updated_at),
                bool(aa.internal_variation),
            ])

    with _StreamedTable(wb, "ArchivedExamples", "ArchivedExamples", ARCHIVED_EXAMPLES_HEADERS,
                        [8, 14, 10, 36, 22, 22, 26, 24]) as ws:
        for ae in (
            db.query(models.ArchivedExample)
            .order_by(models.ArchivedExample.archived_answer_id, models.ArchivedExample.id)
            .yield_per(_DB_BATCH_SIZE)
        ):
            ws.append([
                ae.id, ae.archived_answer_id, ae.number or "",
                ae.textarea or "", ae.transliteration or "",
                ae.gloss or "", ae.translation or "", ae.reference or "",
            ])

    with _StreamedTable(wb, "ArchivedAnswerMotivations", "ArchivedAnswerMotivations",
                        ARCHIVED_ANSWER_MOTIVATIONS_HEADERS, [8, 14, 16, 30]) as ws:
        for aam in (
            db.query(models.ArchivedAnswerMotivation)
            .order_by(models.ArchivedAnswerMotivation.archived_answer_id,
                      models.ArchivedAnswerMotivation.id)
            .yield_per(_DB_BATCH_SIZE)
        ):
            ws.append([aam.id, aam.archived_answer_id, aam.motivation_code, aam.motivation_label or ""])

    apply_excel_citation(wb)
    return wb


def build_parameter_change_logs_workbook(db: Session) -> Workbook:
    """1 sheet: il log 'ultima modifica' dei parametri (nota + autore + data)."""
    wb = Workbook()
    ws = wb.active
    ws.title = "ParameterChangeLogs"
    ws.append(PARAMETER_CHANGE_LOGS_HEADERS)
    _bold_header_row(ws, len(PARAMETER_CHANGE_LOGS_HEADERS))

    user_email = _user_email_map(db)
    for cl in (
        db.query(models.ParameterChangeLog)
        .order_by(models.ParameterChangeLog.parameter_id, models.ParameterChangeLog.id)
        .all()
    ):
        ws.append([
            cl.id,
            cl.parameter_id,
            user_email.get(cl.user_id, "") if cl.user_id else "",
            _xlsx_sanitize(cl.change_note),
            _xlsx_sanitize(cl.created_at),
        ])
    _style_table(ws, "ParameterChangeLogs", len(PARAMETER_CHANGE_LOGS_HEADERS),
                 [8, 12, 26, 50, 18])
    apply_excel_citation(wb)
    return wb


def build_parameter_flags_workbook(db: Session) -> Workbook:
    """Flag needs_review, anche quelli spenti."""
    wb = Workbook()
    ws = wb.active
    ws.title = "ParameterFlags"
    ws.append(PARAMETER_FLAGS_HEADERS)
    _bold_header_row(ws, len(PARAMETER_FLAGS_HEADERS))

    for s in (
        db.query(models.LanguageParameterStatus)
        .order_by(models.LanguageParameterStatus.language_id,
                  models.LanguageParameterStatus.parameter_id)
        .all()
    ):
        ws.append([
            s.language_id,
            s.parameter_id,
            "Yes" if s.needs_review else "",
        ])
    _style_table(ws, "ParameterFlags", len(PARAMETER_FLAGS_HEADERS), [14, 14, 13])
    apply_excel_citation(wb)
    return wb


def build_aliases_workbook(db: Session) -> Workbook:
    """Alias storici di lingue, parametri e question."""
    wb = Workbook()
    wb.remove(wb.active)

    ws = wb.create_sheet("LanguageAliases")
    ws.append(LANGUAGE_ALIASES_HEADERS)
    _bold_header_row(ws, len(LANGUAGE_ALIASES_HEADERS))
    for a in db.query(models.LanguageAlias).order_by(models.LanguageAlias.old_id).all():
        ws.append([a.old_id, a.language_id, _xlsx_sanitize(a.created_at)])
    _style_table(ws, "LanguageAliases", len(LANGUAGE_ALIASES_HEADERS), [14, 14, 18])

    ws = wb.create_sheet("ParameterAliases")
    ws.append(PARAMETER_ALIASES_HEADERS)
    _bold_header_row(ws, len(PARAMETER_ALIASES_HEADERS))
    for a in db.query(models.ParameterAlias).order_by(models.ParameterAlias.old_id).all():
        ws.append([a.old_id, a.parameter_id, _xlsx_sanitize(a.created_at)])
    _style_table(ws, "ParameterAliases", len(PARAMETER_ALIASES_HEADERS), [14, 14, 18])

    ws = wb.create_sheet("QuestionAliases")
    ws.append(QUESTION_ALIASES_HEADERS)
    _bold_header_row(ws, len(QUESTION_ALIASES_HEADERS))
    for a in db.query(models.QuestionAlias).order_by(models.QuestionAlias.old_id).all():
        ws.append([a.old_id, a.question_id, _xlsx_sanitize(a.created_at)])
    _style_table(ws, "QuestionAliases", len(QUESTION_ALIASES_HEADERS), [16, 16, 18])

    apply_excel_citation(wb)
    return wb


def build_users_workbook(db: Session) -> Workbook:
    """Utenti senza password; Assigned Languages ripristina le assegnazioni."""
    wb = Workbook()
    ws = wb.active
    ws.title = "Users"
    ws.append(USERS_HEADERS)
    _bold_header_row(ws, len(USERS_HEADERS))

    assigned_by_user: dict[int, list[str]] = {}
    for L in db.query(models.Language).filter(models.Language.assigned_user_id.isnot(None)).all():
        assigned_by_user.setdefault(L.assigned_user_id, []).append(L.id)
    parameters_by_user: dict[int, list[str]] = {}
    for assignment in db.query(models.UserParameterAssignment).all():
        parameters_by_user.setdefault(assignment.user_id, []).append(assignment.parameter_id)

    for u in db.query(models.User).order_by(models.User.id).all():
        ws.append([
            u.id,
            u.email or "",
            u.name or "",
            u.surname or "",
            u.role or "public",
            "Yes" if u.is_active else "No",
            "Yes" if u.terms_accepted else "No",
            _xlsx_sanitize(u.terms_accepted_at),
            _xlsx_sanitize(u.date_joined),
            ", ".join(sorted(assigned_by_user.get(u.id, []))),
            ", ".join(sorted(parameters_by_user.get(u.id, []))),
        ])
    _style_table(ws, "Users", len(USERS_HEADERS), [8, 30, 16, 16, 10, 10, 13, 18, 18, 30, 30])
    apply_excel_citation(wb)
    return wb


def build_legal_documents_workbook(db: Session) -> Workbook:
    """Metadati di documenti legali e consensi (i PDF sono in extras/legal_pdfs/)."""
    wb = Workbook()
    wb.remove(wb.active)

    ws = wb.create_sheet("LegalDocuments")
    ws.append(LEGAL_DOCUMENTS_HEADERS)
    _bold_header_row(ws, len(LEGAL_DOCUMENTS_HEADERS))
    for doc in (
        db.query(models.LegalDocument)
        .order_by(models.LegalDocument.type, models.LegalDocument.id)
        .all()
    ):
        ws.append([
            doc.id, doc.type, doc.version, doc.file_path, doc.sha256,
            _xlsx_sanitize(doc.published_at),
            "Yes" if doc.is_current else "",
            json.dumps(doc.vexatious_clauses) if doc.vexatious_clauses is not None else "",
            doc.note or "",
        ])
    _style_table(ws, "LegalDocuments", len(LEGAL_DOCUMENTS_HEADERS),
                 [8, 16, 10, 44, 40, 18, 10, 24, 30])

    ws = wb.create_sheet("Consents")
    ws.append(CONSENTS_HEADERS)
    _bold_header_row(ws, len(CONSENTS_HEADERS))
    user_email = _user_email_map(db)
    doc_key = {
        d.id: (d.type, d.version)
        for d in db.query(models.LegalDocument.id, models.LegalDocument.type,
                          models.LegalDocument.version).all()
    }
    for c in db.query(models.Consent).order_by(models.Consent.id).all():
        dtype, dversion = doc_key.get(c.legal_document_id, ("", ""))
        ws.append([
            c.id,
            user_email.get(c.user_id, "") if c.user_id else "",
            dtype, dversion,
            _xlsx_sanitize(c.accepted_at),
            c.ip_address or "",
            _xlsx_sanitize(c.user_agent),
            c.method or "",
            "Yes" if c.vexatious_clauses_approved else "",
            _xlsx_sanitize(c.revoked_at),
            c.revocation_reason or "",
        ])
    _style_table(ws, "Consents", len(CONSENTS_HEADERS),
                 [8, 26, 16, 10, 18, 16, 40, 20, 10, 18, 24])

    apply_excel_citation(wb)
    return wb


def build_taxonomy_workbook(db: Session) -> Workbook:
    wb = Workbook(write_only=True)
    top_family_names = {t.id: t.name for t in db.query(models.TopFamily).all()}
    family_names = {f.id: f.name for f in db.query(models.Family).all()}

    with _StreamedTable(wb, "TopFamilies", "TopFamilies", TOP_FAMILIES_HEADERS, [30, 10]) as ws:
        for t in db.query(models.TopFamily).order_by(models.TopFamily.position, models.TopFamily.name):
            ws.append([t.name, t.position])

    with _StreamedTable(wb, "Families", "Families", FAMILIES_HEADERS, [30, 10, 30]) as ws:
        for f in db.query(models.Family).order_by(models.Family.position, models.Family.name):
            ws.append([f.name, f.position, top_family_names.get(f.top_family_id, "")])

    with _StreamedTable(wb, "Groups", "Groups", GROUPS_HEADERS, [30, 10, 30]) as ws:
        for g in db.query(models.Group).order_by(models.Group.position, models.Group.name):
            ws.append([g.name, g.position, family_names.get(g.family_id, "")])

    for sheet_name, list_model in PARAMETER_LIST_SHEETS:
        with _StreamedTable(wb, sheet_name, sheet_name, PARAMETER_LIST_HEADERS, [40]) as ws:
            for item in db.query(list_model).order_by(list_model.label):
                ws.append([item.label])

    apply_excel_citation(wb)
    return wb


def build_state_workbook(db: Session) -> Workbook:
    wb = Workbook(write_only=True)
    top_family_names = {t.id: t.name for t in db.query(models.TopFamily).all()}
    family_names = {f.id: f.name for f in db.query(models.Family).all()}
    group_names = {g.id: g.name for g in db.query(models.Group).all()}

    with _StreamedTable(wb, "LanguageState", "LanguageState", LANGUAGE_STATE_HEADERS,
                        [14, 10, 24, 24, 24, 18, 30, 18, 18, 18]) as ws:
        for lang in db.query(models.Language).order_by(models.Language.position, models.Language.id):
            ws.append([
                lang.id, lang.position,
                top_family_names.get(lang.top_family_id, ""),
                family_names.get(lang.family_id, ""),
                group_names.get(lang.group_id, ""),
                lang.completion_override or "",
                lang.rejection_note or "",
                _xlsx_sanitize(lang.submitted_at),
                _xlsx_sanitize(lang.reviewed_at),
                _xlsx_sanitize(lang.updated_at),
            ])

    with _StreamedTable(wb, "ParameterState", "ParameterState", PARAMETER_STATE_HEADERS, [14, 50, 40]) as ws:
        for p in db.query(models.ParameterDef).order_by(models.ParameterDef.position, models.ParameterDef.id):
            ws.append([p.id, p.admin_remarks or "", json.dumps(p.needs_work or [])])

    with _StreamedTable(wb, "ModifiedQuestionMarks", "ModifiedQuestionMarks",
                        MODIFIED_QUESTION_MARKS_HEADERS, [14, 18, 18]) as ws:
        for mark in (
            db.query(models.ModifiedQuestionMark)
            .order_by(models.ModifiedQuestionMark.language_id, models.ModifiedQuestionMark.question_id)
            .yield_per(_DB_BATCH_SIZE)
        ):
            ws.append([mark.language_id, mark.question_id, _xlsx_sanitize(mark.created_at)])

    with _StreamedTable(wb, "AnswerState", "AnswerState", ANSWER_STATE_HEADERS, [14, 18, 20, 18]) as ws:
        for language_id, question_id, status, updated_at in (
            db.query(models.Answer.language_id, models.Answer.question_id,
                     models.Answer.status, models.Answer.updated_at)
            .order_by(models.Answer.language_id, models.Answer.question_id)
            .yield_per(_DB_BATCH_SIZE)
        ):
            ws.append([language_id, question_id, status or "", _xlsx_sanitize(updated_at)])

    apply_excel_citation(wb)
    return wb


def _write_entity_versions_jsonl(db: Session, out) -> None:
    """History in JSON Lines: gli snapshot superano il limite di Excel."""
    user_email = _user_email_map(db)
    for v in db.query(models.EntityVersion).order_by(models.EntityVersion.id).yield_per(_DB_BATCH_SIZE):
        line = json.dumps({
            "id": v.id,
            "entity_type": v.entity_type,
            "entity_id": v.entity_id,
            "snapshot": v.snapshot,
            "operation": v.operation,
            "source": v.source,
            "note": v.note,
            "user_email": user_email.get(v.user_id) if v.user_id else None,
            "created_at": v.created_at.isoformat() if v.created_at else None,
        }, ensure_ascii=False)
        out.write((line + "\n").encode("utf-8"))


# zip di backup (struttura in DEV-NOTES.md)

BACKUP_BUNDLE_VERSION = 1


def _wb_to_bytes(wb: Workbook) -> bytes:
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _write_workbook_entry(zf: zipfile.ZipFile, entry_name: str, wb: Workbook) -> None:
    zf.writestr(entry_name, _wb_to_bytes(wb), compress_type=zipfile.ZIP_STORED)


def _report_progress(callback, *args) -> None:
    if callback is None:
        return
    try:
        callback(*args)
    except Exception:
        # un errore di reporting non blocca il backup
        pass


def _write_base_bundle(
    zf: zipfile.ZipFile,
    db: Session,
    languages: list,
    on_language=None,
    include_inactive: bool = False,
) -> None:
    """Scrive nello zip i file del bundle base."""
    _write_workbook_entry(zf, "schema.xlsx", build_schema_workbook(db))
    _write_workbook_entry(zf, "languages_metadata.xlsx", build_language_list_workbook(db, languages))
    _write_workbook_entry(zf, "glossary.xlsx", build_glossary_workbook(db))

    schema = _load_language_workbook_schema(db, include_inactive)
    total = len(languages)
    for idx, lang in enumerate(languages, start=1):
        _report_progress(on_language, idx, total, lang)
        wb = build_language_workbook(db, lang, is_admin=True, schema=schema)
        _write_workbook_entry(zf, f"languages/{lang.id}.xlsx", wb)


def build_backup_zip_bytes(
    db: Session,
    languages: Iterable[models.Language],
    *,
    on_language=None,
) -> bytes:
    """Zip di backup base; on_language riceve il progresso."""
    languages = list(languages)
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        _write_base_bundle(zf, db, languages, on_language=on_language)
    return buf.getvalue()


_FULL_BACKUP_EXTRA_WORKBOOKS = [
    # prima gli alias: servono a risolvere gli id
    ("extras/aliases.xlsx", build_aliases_workbook),
    # prima gli utenti: gli altri li cercano per email
    ("extras/users.xlsx", build_users_workbook),
    ("extras/site_content.xlsx", build_site_content_workbook),
    ("extras/submissions.xlsx", build_submissions_workbook),
    ("extras/parameter_submissions.xlsx", build_parameter_submissions_workbook),
    ("extras/archived_questions.xlsx", build_archived_questions_workbook),
    ("extras/parameter_change_logs.xlsx", build_parameter_change_logs_workbook),
    ("extras/parameter_flags.xlsx", build_parameter_flags_workbook),
    ("extras/legal_documents.xlsx", build_legal_documents_workbook),
    ("extras/taxonomy.xlsx", build_taxonomy_workbook),
    ("extras/state.xlsx", build_state_workbook),
]
ENTITY_VERSIONS_ENTRY = "extras/entity_versions.jsonl"
FULL_BACKUP_EXTRA_STEPS = len(_FULL_BACKUP_EXTRA_WORKBOOKS) + 1


def write_full_backup_zip(
    db: Session,
    languages: Iterable[models.Language],
    destination,
    *,
    on_language=None,
    on_extra=None,
) -> None:
    """Bundle full: base + extras/ (vedi DEV-NOTES.md)."""
    languages = list(languages)
    with zipfile.ZipFile(destination, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        _write_base_bundle(zf, db, languages, on_language=on_language, include_inactive=True)
        for idx, (entry_name, build_workbook) in enumerate(_FULL_BACKUP_EXTRA_WORKBOOKS, start=1):
            _report_progress(on_extra, idx, FULL_BACKUP_EXTRA_STEPS, entry_name)
            _write_workbook_entry(zf, entry_name, build_workbook(db))
        # solo il nome del file, per sicurezza
        for doc in db.query(models.LegalDocument).all():
            fname = os.path.basename(doc.file_path or "")
            if not fname:
                continue
            pdf_path = os.path.join(LEGAL_DOCUMENTS_DIR, fname)
            if os.path.isfile(pdf_path):
                zf.write(pdf_path, f"extras/legal_pdfs/{fname}")
        _report_progress(on_extra, FULL_BACKUP_EXTRA_STEPS, FULL_BACKUP_EXTRA_STEPS, ENTITY_VERSIONS_ENTRY)
        with zf.open(ENTITY_VERSIONS_ENTRY, "w") as out:
            _write_entity_versions_jsonl(db, out)


def build_full_backup_zip_bytes(db: Session, languages: Iterable[models.Language]) -> bytes:
    buf = io.BytesIO()
    write_full_backup_zip(db, languages, buf)
    return buf.getvalue()
