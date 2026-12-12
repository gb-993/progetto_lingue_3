"""Badge ✎ sulla singola domanda: chi accende il segno, chi lo spegne, cosa mostrano le pagine."""
from datetime import datetime

import pytest
from fastapi import BackgroundTasks
from sqlalchemy import text

import models
from routers.compilation import (
    ParameterBlockSavePayload, QuestionAnswerPayload, get_language_compilation_data, get_param_block_for_language,
    save_parameter_block,
)
from routers.parameters import get_parameter_by_language
from routers.questions import QuestionUpdate, update_admin_question
from services.question_delete import delete_question_permanently


@pytest.fixture
def db(db_session):
    db_session.execute(text("PRAGMA foreign_keys = ON"))
    db_session.add(models.User(id=1, email="admin@example.org", hashed_password="x", role="admin"))
    for position, language_id in enumerate(("ITA", "FRA", "ENG"), start=1):
        db_session.add(models.Language(id=language_id, name_full=language_id, position=position))
    db_session.add(models.ParameterDef(id="P1", position=1, name="P1", is_active=True))
    db_session.add(models.ParameterDef(id="P2", position=2, name="P2", is_active=True))
    db_session.add(models.Question(id="P1_Q1", parameter_id="P1", text="q1", is_active=True))
    db_session.add(models.Question(id="P1_Q2", parameter_id="P1", text="q2", is_active=True))
    db_session.add(models.Question(id="P2_Q1", parameter_id="P2", text="r1", is_active=True))
    db_session.add(models.Answer(language_id="ITA", question_id="P1_Q1", response_text="no"))
    db_session.add(models.Answer(language_id="ITA", question_id="P2_Q1", response_text="no"))
    db_session.add(models.Answer(language_id="FRA", question_id="P1_Q2", response_text="no"))
    db_session.commit()
    return db_session


def admin(db):
    return db.query(models.User).filter_by(id=1).one()


def edit_question(db, question_id, change_note="wording", **changes):
    question = db.query(models.Question).filter_by(id=question_id).one()
    fields = dict(
        id=question.id, parameter_id=question.parameter_id, text=question.text,
        is_stop_question=bool(question.is_stop_question),
        allowed_motivations=[], change_note=change_note,
    )
    fields.update(changes)
    update_admin_question(question_id, QuestionUpdate(**fields), BackgroundTasks(), db, admin(db))


def marks(db):
    return {(m.language_id, m.question_id) for m in db.query(models.ModifiedQuestionMark).all()}


def review_notice(db, language_id, parameter_id):
    data = get_language_compilation_data(language_id, db=db, current_user=admin(db))
    param = next(p for p in data["parameters"] if p["id"] == parameter_id)
    return next((n for n in param["notices"] if n["kind"] == "review"), None)


def save_block(db, language_id, parameter_id, question_id):
    payload = ParameterBlockSavePayload(answers=[QuestionAnswerPayload(question_id=question_id, response_text="no")])
    save_parameter_block(language_id, parameter_id, payload, BackgroundTasks(), db, admin(db))


def test_editing_a_question_marks_it_for_the_languages_that_answered_the_parameter(db):
    edit_question(db, "P1_Q2")

    assert marks(db) == {("ITA", "P1_Q2"), ("FRA", "P1_Q2")}


def test_the_compilation_badge_points_to_the_modified_question(db):
    edit_question(db, "P1_Q2")

    assert review_notice(db, "ITA", "P1") == {
        "kind": "review", "question_id": "P1_Q2", "question_ids": ["P1_Q2"], "count": 1,
    }


def test_two_modified_questions_are_both_listed(db):
    edit_question(db, "P1_Q2")
    edit_question(db, "P1_Q1")
    edit_question(db, "P1_Q2")

    assert len(marks(db)) == 4
    assert review_notice(db, "ITA", "P1")["question_ids"] == ["P1_Q1", "P1_Q2"]


def test_parameter_page_shows_the_same_badge(db):
    edit_question(db, "P1_Q2")

    data = get_parameter_by_language("P1", db, admin(db))
    notices = {lang["id"]: lang["notices"] for lang in data["languages"]}

    assert notices["ITA"] == [{"kind": "review", "question_id": "P1_Q2", "question_ids": ["P1_Q2"], "count": 1}]
    assert notices["ENG"] == []


def test_a_test_edit_marks_nothing(db):
    edit_question(db, "P1_Q2", change_note="Test edit: typo")

    assert marks(db) == set()
    assert review_notice(db, "ITA", "P1") is None


def test_saving_the_block_clears_only_that_language_and_parameter(db):
    edit_question(db, "P1_Q2")
    edit_question(db, "P2_Q1")

    save_block(db, "ITA", "P1", "P1_Q1")

    assert marks(db) == {("FRA", "P1_Q2"), ("ITA", "P2_Q1")}
    assert review_notice(db, "ITA", "P1") is None
    assert review_notice(db, "ITA", "P2")["question_id"] == "P2_Q1"


def test_renaming_a_question_keeps_its_mark(db):
    edit_question(db, "P1_Q2")

    edit_question(db, "P1_Q2", change_note="Test edit: rename", id="P1_Q2X")

    assert marks(db) == {("ITA", "P1_Q2X"), ("FRA", "P1_Q2X")}
    assert review_notice(db, "ITA", "P1")["question_id"] == "P1_Q2X"


def test_deleting_a_question_removes_its_marks(db):
    edit_question(db, "P1_Q2")
    db.query(models.Question).filter_by(id="P1_Q2").one().is_active = False
    db.commit()

    delete_question_permanently(db, db.query(models.Question).filter_by(id="P1_Q2").one(), 1)
    db.commit()

    assert marks(db) == set()


def test_moving_a_question_marks_it_only_in_the_new_parameter(db):
    edit_question(db, "P1_Q2", parameter_id="P2")

    assert review_notice(db, "FRA", "P2")["question_id"] == "P1_Q2"
    assert review_notice(db, "ITA", "P1") is None
    assert not db.query(models.LanguageParameterStatus).filter_by(parameter_id="P1", needs_review=True).count()


def save_block_opened_at(db, language_id, parameter_id, question_id, opened_at):
    payload = ParameterBlockSavePayload(
        answers=[QuestionAnswerPayload(question_id=question_id, response_text="no")],
        opened_at=opened_at,
    )
    save_parameter_block(language_id, parameter_id, payload, BackgroundTasks(), db, admin(db))


def opened_at_of_block(db, language_id, parameter_id):
    data = get_language_compilation_data(language_id, db=db, current_user=admin(db))
    return next(p for p in data["parameters"] if p["id"] == parameter_id)["opened_at"]


def test_a_mark_made_after_the_block_was_opened_survives_the_save(db):
    edit_question(db, "P1_Q1")
    opened_at = opened_at_of_block(db, "ITA", "P1")
    edit_question(db, "P1_Q2", change_note="reworded while the linguist was working")

    save_block_opened_at(db, "ITA", "P1", "P1_Q1", opened_at)

    assert marks(db) == {("ITA", "P1_Q2"), ("FRA", "P1_Q1"), ("FRA", "P1_Q2")}
    assert review_notice(db, "ITA", "P1")["question_ids"] == ["P1_Q2"]


def test_marks_seen_when_the_block_was_opened_are_cleared(db):
    edit_question(db, "P1_Q2")
    opened_at = opened_at_of_block(db, "ITA", "P1")

    save_block_opened_at(db, "ITA", "P1", "P1_Q1", opened_at)

    assert ("ITA", "P1_Q2") not in marks(db)
    assert review_notice(db, "ITA", "P1") is None


def test_a_question_reworded_again_after_opening_keeps_its_mark(db):
    edit_question(db, "P1_Q2")
    opened_at = opened_at_of_block(db, "ITA", "P1")
    edit_question(db, "P1_Q2", text="q2 reworded again")

    save_block_opened_at(db, "ITA", "P1", "P1_Q1", opened_at)

    assert ("ITA", "P1_Q2") in marks(db)
    assert review_notice(db, "ITA", "P1")["question_ids"] == ["P1_Q2"]


def test_the_block_page_also_sends_the_opening_time(db):
    data = get_param_block_for_language("ITA", "P1", db, admin(db))
    assert data["parameter"]["opened_at"]


def test_re_marking_moves_the_mark_time_forward(db):
    edit_question(db, "P1_Q2")
    mark = db.query(models.ModifiedQuestionMark).filter_by(language_id="ITA", question_id="P1_Q2").one()
    mark.created_at = datetime(2026, 1, 1)
    db.commit()

    edit_question(db, "P1_Q2", text="again")

    db.expire_all()
    mark = db.query(models.ModifiedQuestionMark).filter_by(language_id="ITA", question_id="P1_Q2").one()
    assert mark.created_at > datetime(2026, 1, 1)


def test_editing_a_question_does_not_change_whether_it_is_active(db):
    db.query(models.Question).filter_by(id="P1_Q2").one().is_active = False
    db.commit()

    edit_question(db, "P1_Q2", is_active=True)

    db.expire_all()
    assert db.query(models.Question).filter_by(id="P1_Q2").one().is_active is False
