"""Internal variation: spunta su una risposta YES/NO, commento obbligatorio, badge sul parametro."""
import io

import pytest
from fastapi import BackgroundTasks, HTTPException
from openpyxl import load_workbook

import models
from routers.compilation import (
    ExampleInput,
    ParameterBlockSavePayload,
    QuestionAnswerPayload,
    get_language_compilation_data,
    get_param_block_for_language,
    save_parameter_block,
)
from routers.languages import duplicate_admin_language
from routers.parameters import get_parameter_by_language
from services.archive_service import build_archived_question_workbook, snapshot_question_data
from services.backup_restore import restore_backup_bundle
from services.excel_export import _wb_to_bytes, build_full_backup_zip_bytes, build_language_workbook
from services.excel_import import import_excel
from services.question_copy import copy_question_data


@pytest.fixture
def admin(db_session):
    user = models.User(email="admin@example.org", hashed_password="x", role="admin")
    db_session.add(user)
    db_session.add(models.Language(id="ITA", name_full="Italiano", position=1))
    db_session.add(models.ParameterDef(id="P1", position=1, name="P1", is_active=True))
    db_session.add(models.Question(id="P1_Q1", parameter_id="P1", text="q1", is_active=True))
    db_session.add(models.Question(id="P1_Q2", parameter_id="P1", text="q2", is_active=True))
    db_session.commit()
    return user


def two_examples():
    return [ExampleInput(textarea="ex one"), ExampleInput(textarea="ex two")]


def save(db, user, *answers):
    payload = ParameterBlockSavePayload(answers=list(answers))
    return save_parameter_block("ITA", "P1", payload, BackgroundTasks(), db, user)


def stored_answer(db, question_id, language_id="ITA"):
    return db.query(models.Answer).filter_by(language_id=language_id, question_id=question_id).first()


def flagged_answer(db, language_id="ITA", question_id="P1_Q1", response="no"):
    answer = models.Answer(
        language_id=language_id, question_id=question_id, response_text=response,
        comments="speakers from the north say NO", internal_variation=True,
    )
    db.add(answer)
    db.commit()
    return answer


def compilation_param(db, user, param_id="P1"):
    data = get_language_compilation_data("ITA", db, user)
    return next(p for p in data["parameters"] if p["id"] == param_id)


@pytest.mark.parametrize("response,examples", [("yes", two_examples()), ("no", [])])
def test_flag_is_saved_on_yes_or_no_with_a_comment(db_session, admin, response, examples):
    save(db_session, admin, QuestionAnswerPayload(
        question_id="P1_Q1", response_text=response, examples=examples,
        comments="older speakers answer differently", internal_variation=True,
    ))

    assert stored_answer(db_session, "P1_Q1").internal_variation is True


@pytest.mark.parametrize("response", ["unsure", "missing", ""])
def test_flag_on_an_answer_that_is_not_yes_or_no_is_rejected(db_session, admin, response):
    examples = two_examples() if response == "unsure" else []
    with pytest.raises(HTTPException) as error:
        save(db_session, admin, QuestionAnswerPayload(
            question_id="P1_Q1", response_text=response, examples=examples,
            comments="a comment", internal_variation=True,
        ))
    db_session.rollback()

    assert error.value.status_code == 400
    assert error.value.detail["code"] == "internal_variation_not_allowed"
    assert error.value.detail["question_id"] == "P1_Q1"
    assert db_session.query(models.Answer).count() == 0


@pytest.mark.parametrize("comment", ["", "   \n  "])
def test_flag_without_a_comment_is_rejected_and_nothing_is_saved(db_session, admin, comment):
    with pytest.raises(HTTPException) as error:
        save(
            db_session, admin,
            QuestionAnswerPayload(question_id="P1_Q1", response_text="no"),
            QuestionAnswerPayload(question_id="P1_Q2", response_text="no", comments=comment, internal_variation=True),
        )
    db_session.rollback()

    assert error.value.status_code == 400
    assert error.value.detail["code"] == "internal_variation_comment_required"
    assert error.value.detail["question_id"] == "P1_Q2"
    assert db_session.query(models.Answer).count() == 0


def test_flag_is_off_when_the_client_does_not_send_it(db_session, admin):
    save(db_session, admin, QuestionAnswerPayload(question_id="P1_Q1", response_text="no", comments="note"))

    assert stored_answer(db_session, "P1_Q1").internal_variation is False


def test_unchecking_the_flag_clears_it(db_session, admin):
    flagged_answer(db_session)

    save(db_session, admin, QuestionAnswerPayload(question_id="P1_Q1", response_text="no", comments="still a note"))

    db_session.expire_all()
    assert stored_answer(db_session, "P1_Q1").internal_variation is False


def test_changing_only_the_flag_writes_a_history_version(db_session, admin):
    save(db_session, admin, QuestionAnswerPayload(question_id="P1_Q1", response_text="no", comments="note"))
    save(db_session, admin, QuestionAnswerPayload(question_id="P1_Q1", response_text="no", comments="note", internal_variation=True))

    versions = (
        db_session.query(models.EntityVersion)
        .filter_by(entity_type="answer", entity_id="ITA:P1_Q1")
        .order_by(models.EntityVersion.id)
        .all()
    )
    assert [v.snapshot["internal_variation"] for v in versions] == [False, True]


def has_variation(cell):
    return any(notice["kind"] == "variation" for notice in cell["notices"])


def test_compilation_marks_the_parameter_and_the_answer(db_session, admin):
    flagged_answer(db_session)

    param = compilation_param(db_session, admin)
    answers = {q["id"]: q["answer"] for q in param["questions"]}

    assert {"kind": "variation", "question_id": "P1_Q1", "question_ids": ["P1_Q1"], "count": 1} in param["notices"]
    assert answers["P1_Q1"]["internal_variation"] is True
    assert answers["P1_Q2"] is None


def test_parameter_without_flagged_answers_has_no_badge(db_session, admin):
    db_session.add(models.Answer(language_id="ITA", question_id="P1_Q1", response_text="no"))
    db_session.commit()

    assert not has_variation(compilation_param(db_session, admin))


def test_flag_on_a_deactivated_question_does_not_mark_the_parameter(db_session, admin):
    db_session.add(models.Question(id="P1_OLD", parameter_id="P1", text="old", is_active=False))
    db_session.commit()
    flagged_answer(db_session, question_id="P1_OLD")

    assert not has_variation(compilation_param(db_session, admin))


def test_flag_does_not_change_the_square_color(db_session, admin):
    db_session.add(models.Answer(language_id="ITA", question_id="P1_Q1", response_text="no"))
    db_session.add(models.Answer(language_id="ITA", question_id="P1_Q2", response_text="no"))
    db_session.commit()
    color_before = compilation_param(db_session, admin)["color"]

    answer = stored_answer(db_session, "P1_Q1")
    answer.internal_variation = True
    answer.comments = "different speakers"
    db_session.commit()

    assert color_before == "green"
    assert compilation_param(db_session, admin)["color"] == "green"


def test_parameter_by_language_marks_only_the_languages_with_the_flag(db_session, admin):
    db_session.add(models.Language(id="FRA", name_full="Francais", position=2))
    db_session.commit()
    flagged_answer(db_session)
    db_session.add(models.Answer(language_id="FRA", question_id="P1_Q1", response_text="no"))
    db_session.commit()

    data = get_parameter_by_language("P1", db_session, admin)
    flags = {lang["id"]: has_variation(lang) for lang in data["languages"]}

    assert flags == {"ITA": True, "FRA": False}


def test_block_endpoint_returns_the_flag(db_session, admin):
    flagged_answer(db_session)

    data = get_param_block_for_language("ITA", "P1", db_session, admin)
    answers = {q["id"]: q["answer"] for q in data["parameter"]["questions"]}

    assert answers["P1_Q1"]["internal_variation"] is True


def excel_bytes(db, language_id="ITA"):
    language = db.query(models.Language).filter_by(id=language_id).one()
    return _wb_to_bytes(build_language_workbook(db, language, is_admin=True))


def sheet_rows(file_bytes, sheet):
    rows = list(load_workbook(io.BytesIO(file_bytes))[sheet].iter_rows(values_only=True))
    header = rows[0]
    return [dict(zip(header, row)) for row in rows[1:]]


def test_excel_export_shows_the_flag(db_session, admin):
    flagged_answer(db_session)
    db_session.add(models.Answer(language_id="ITA", question_id="P1_Q2", response_text="no"))
    db_session.commit()

    file_bytes = excel_bytes(db_session)
    database_model = {row["Question_ID"]: row for row in sheet_rows(file_bytes, "Database_model")}
    answers_sheet = {row["Question ID"]: row for row in sheet_rows(file_bytes, "Answers")}

    assert database_model["P1_Q1"]["Language_Internal_Variation"] == "YES"
    assert database_model["P1_Q2"]["Language_Internal_Variation"] in (None, "")
    assert answers_sheet["P1_Q1"]["Internal variation"] == "Yes"
    assert answers_sheet["P1_Q2"]["Internal variation"] in (None, "")


def test_excel_roundtrip_keeps_the_flag(db_session, admin):
    flagged_answer(db_session)
    db_session.add(models.Answer(language_id="ITA", question_id="P1_Q2", response_text="no"))
    db_session.commit()

    report = import_excel(db_session, excel_bytes(db_session), admin.id)
    db_session.commit()

    assert report.errors == []
    assert stored_answer(db_session, "P1_Q1").internal_variation is True
    assert stored_answer(db_session, "P1_Q2").internal_variation is False


def edit_database_model(file_bytes, edit):
    workbook = load_workbook(io.BytesIO(file_bytes))
    edit(workbook["Database_model"])
    return _wb_to_bytes(workbook)


def column_index(sheet, name):
    header = [cell.value for cell in sheet[1]]
    return header.index(name) + 1


def test_excel_file_without_the_column_imports_without_flag(db_session, admin):
    flagged_answer(db_session)

    def drop_column(sheet):
        sheet.delete_cols(column_index(sheet, "Language_Internal_Variation"))

    report = import_excel(db_session, edit_database_model(excel_bytes(db_session), drop_column), admin.id)
    db_session.commit()

    assert report.errors == []
    assert stored_answer(db_session, "P1_Q1").internal_variation is False


def test_excel_flag_on_an_answer_that_is_not_yes_or_no_is_ignored(db_session, admin):
    flagged_answer(db_session)

    def make_missing(sheet):
        answer_col = column_index(sheet, "Language_Answer")
        for row in range(2, sheet.max_row + 1):
            sheet.cell(row=row, column=answer_col).value = "MISSING"

    report = import_excel(db_session, edit_database_model(excel_bytes(db_session), make_missing), admin.id)
    db_session.commit()

    answer = stored_answer(db_session, "P1_Q1")
    assert report.errors == []
    assert answer.response_text == "missing"
    assert answer.internal_variation is False


def test_duplicating_a_language_keeps_the_flag(db_session, admin):
    flagged_answer(db_session)

    result = duplicate_admin_language("ITA", None, db_session, admin)
    new_id = result["id"] if isinstance(result, dict) else result.id

    assert stored_answer(db_session, "P1_Q1", language_id=new_id).internal_variation is True


def test_copying_question_data_keeps_the_flag(db_session, admin):
    db_session.add(models.Question(id="P1_Q3", parameter_id="P1", text="q3", is_active=True))
    db_session.commit()
    flagged_answer(db_session)

    copy_question_data(db_session, "P1_Q1", "P1_Q3")
    db_session.commit()

    assert stored_answer(db_session, "P1_Q3").internal_variation is True


def test_archiving_a_question_keeps_the_flag(db_session, admin):
    flagged_answer(db_session)
    question = db_session.query(models.Question).filter_by(id="P1_Q1").one()

    archived = snapshot_question_data(db_session, question, admin.id)
    db_session.commit()

    assert [a.internal_variation for a in archived.answers] == [True]
    rows = sheet_rows(_wb_to_bytes(build_archived_question_workbook(db_session, archived)), "Database_model")
    assert rows[0]["Language Internal Variation"] == "YES"


def test_full_backup_restore_keeps_the_flag_on_answers_and_archive(db_session, admin):
    flagged_answer(db_session)
    question = db_session.query(models.Question).filter_by(id="P1_Q1").one()
    snapshot_question_data(db_session, question, admin.id)
    db_session.commit()

    zip_bytes = build_full_backup_zip_bytes(db_session, db_session.query(models.Language).all())
    restore_backup_bundle(db_session, zip_bytes, admin.id, wipe=True)
    db_session.commit()

    assert stored_answer(db_session, "P1_Q1").internal_variation is True
    assert [a.internal_variation for a in db_session.query(models.ArchivedAnswer).all()] == [True]
