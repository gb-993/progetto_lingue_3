"""Regole del salvataggio di un blocco (save_block), sul comportamento di oggi."""
import pytest
from fastapi import BackgroundTasks, HTTPException

import models
from routers.compilation import (
    ExampleInput,
    ParameterBlockSavePayload,
    QuestionAnswerPayload,
    save_parameter_block,
)


@pytest.fixture
def block(db_session):
    admin = models.User(email="admin@example.org", hashed_password="x", role="admin")
    db_session.add(admin)
    db_session.add(models.Language(id="ITA", name_full="Italiano", position=1))
    db_session.add(models.ParameterDef(id="P1", position=1, name="P1", is_active=True))
    db_session.add(models.Question(id="P1_Q1", parameter_id="P1", text="q1", is_active=True))
    db_session.add(models.Question(id="P1_Q2", parameter_id="P1", text="q2", is_active=True))
    motivation = models.Motivation(code="M1", label="Motivation one")
    db_session.add(motivation)
    db_session.commit()
    return {"admin": admin, "motivation_id": motivation.id}


def two_examples():
    return [ExampleInput(textarea="ex one"), ExampleInput(textarea="ex two")]


def save(db, user, *answers):
    payload = ParameterBlockSavePayload(answers=list(answers))
    return save_parameter_block("ITA", "P1", payload, BackgroundTasks(), db, user)


def stored_answer(db, question_id):
    return db.query(models.Answer).filter_by(language_id="ITA", question_id=question_id).first()


def answer_versions(db, question_id):
    return db.query(models.EntityVersion).filter_by(entity_type="answer", entity_id=f"ITA:{question_id}").count()


def test_yes_with_one_example_is_rejected_and_nothing_is_saved(db_session, block):
    with pytest.raises(HTTPException) as error:
        save(
            db_session, block["admin"],
            QuestionAnswerPayload(question_id="P1_Q1", response_text="no"),
            QuestionAnswerPayload(question_id="P1_Q2", response_text="yes", examples=[ExampleInput(textarea="only one")]),
        )
    db_session.rollback()

    assert error.value.status_code == 400
    assert error.value.detail["code"] == "missing_examples"
    assert error.value.detail["question_id"] == "P1_Q2"
    assert db_session.query(models.Answer).count() == 0


def test_unsure_also_needs_two_examples(db_session, block):
    with pytest.raises(HTTPException) as error:
        save(db_session, block["admin"], QuestionAnswerPayload(question_id="P1_Q1", response_text="unsure"))
    assert error.value.detail["code"] == "missing_examples"


def test_yes_with_two_examples_is_saved_with_its_examples(db_session, block):
    save(db_session, block["admin"], QuestionAnswerPayload(question_id="P1_Q1", response_text="yes", examples=two_examples()))

    answer = stored_answer(db_session, "P1_Q1")
    assert answer.response_text == "yes"
    assert sorted(ex.textarea for ex in answer.examples) == ["ex one", "ex two"]


def test_examples_with_empty_text_are_not_saved(db_session, block):
    save(
        db_session, block["admin"],
        QuestionAnswerPayload(
            question_id="P1_Q1", response_text="no",
            examples=[ExampleInput(textarea="kept"), ExampleInput(textarea="   ", gloss="lost")],
        ),
    )

    assert [ex.textarea for ex in stored_answer(db_session, "P1_Q1").examples] == ["kept"]


def test_motivations_are_kept_only_with_no(db_session, block):
    motivation_id = block["motivation_id"]
    save(db_session, block["admin"], QuestionAnswerPayload(question_id="P1_Q1", response_text="no", motivation_ids=[motivation_id]))
    assert [m.motivation_id for m in stored_answer(db_session, "P1_Q1").answer_motivations] == [motivation_id]

    save(
        db_session, block["admin"],
        QuestionAnswerPayload(question_id="P1_Q1", response_text="yes", examples=two_examples(), motivation_ids=[motivation_id]),
    )
    db_session.expire_all()
    assert stored_answer(db_session, "P1_Q1").answer_motivations == []


def test_saving_the_block_clears_the_modified_question_badge(db_session, block):
    db_session.add(models.LanguageParameterStatus(language_id="ITA", parameter_id="P1", needs_review=True))
    db_session.commit()

    save(db_session, block["admin"], QuestionAnswerPayload(question_id="P1_Q1", response_text="no"))

    status = db_session.query(models.LanguageParameterStatus).filter_by(language_id="ITA", parameter_id="P1").one()
    assert status.needs_review is False


def test_history_gets_a_version_only_when_the_answer_changes(db_session, block):
    answer = QuestionAnswerPayload(question_id="P1_Q1", response_text="no", comments="first")
    save(db_session, block["admin"], answer)
    assert answer_versions(db_session, "P1_Q1") == 1

    save(db_session, block["admin"], answer)
    assert answer_versions(db_session, "P1_Q1") == 1

    save(db_session, block["admin"], QuestionAnswerPayload(question_id="P1_Q1", response_text="no", comments="second"))
    assert answer_versions(db_session, "P1_Q1") == 2


def test_question_left_empty_without_comment_is_not_created(db_session, block):
    save(
        db_session, block["admin"],
        QuestionAnswerPayload(question_id="P1_Q1", response_text="no"),
        QuestionAnswerPayload(question_id="P1_Q2", response_text=""),
    )

    assert stored_answer(db_session, "P1_Q1") is not None
    assert stored_answer(db_session, "P1_Q2") is None
