"""Fingerprint del blocco: conta solo le question attive (se no 409 a ogni save)."""
from datetime import datetime

import models
from routers.compilation import _block_last_modified_iso


def test_fingerprint_ignores_inactive_question_answer(db_session):
    db_session.add(models.Language(id="ITA", name_full="Italiano", position=1))
    db_session.add(models.ParameterDef(id="P1", position=1, name="P1", is_active=True))
    db_session.add(models.Question(id="P1_01", parameter_id="P1", text="q1", is_active=True))
    db_session.add(models.Question(id="P1_02", parameter_id="P1", text="q2", is_active=False))
    db_session.commit()

    # attiva: aggiornata prima
    active_ans = models.Answer(
        language_id="ITA", question_id="P1_01", response_text="no",
        updated_at=datetime(2026, 1, 1, 10, 0, 0),
    )
    # disattivata: aggiornata dopo, è il MAX globale
    inactive_ans = models.Answer(
        language_id="ITA", question_id="P1_02", response_text="yes",
        updated_at=datetime(2026, 1, 2, 10, 0, 0),
    )
    db_session.add_all([active_ans, inactive_ans])
    db_session.commit()

    fp = _block_last_modified_iso(db_session, "ITA", "P1")

    assert fp == active_ans.updated_at.isoformat()
    assert fp != inactive_ans.updated_at.isoformat()


def test_fingerprint_is_max_over_active_questions(db_session):
    db_session.add(models.Language(id="ITA", name_full="Italiano", position=1))
    db_session.add(models.ParameterDef(id="P1", position=1, name="P1", is_active=True))
    db_session.add(models.Question(id="P1_01", parameter_id="P1", text="q1", is_active=True))
    db_session.add(models.Question(id="P1_02", parameter_id="P1", text="q2", is_active=True))
    db_session.commit()

    a1 = models.Answer(language_id="ITA", question_id="P1_01", response_text="no",
                       updated_at=datetime(2026, 1, 1, 10, 0, 0))
    a2 = models.Answer(language_id="ITA", question_id="P1_02", response_text="no",
                       updated_at=datetime(2026, 1, 3, 10, 0, 0))
    db_session.add_all([a1, a2])
    db_session.commit()

    fp = _block_last_modified_iso(db_session, "ITA", "P1")
    assert fp == a2.updated_at.isoformat()


def test_fingerprint_none_when_only_inactive_has_answer(db_session):
    db_session.add(models.Language(id="ITA", name_full="Italiano", position=1))
    db_session.add(models.ParameterDef(id="P1", position=1, name="P1", is_active=True))
    db_session.add(models.Question(id="P1_01", parameter_id="P1", text="q1", is_active=True))
    db_session.add(models.Question(id="P1_02", parameter_id="P1", text="q2", is_active=False))
    db_session.commit()

    db_session.add(models.Answer(
        language_id="ITA", question_id="P1_02", response_text="yes",
        updated_at=datetime(2026, 1, 2, 10, 0, 0),
    ))
    db_session.commit()

    assert _block_last_modified_iso(db_session, "ITA", "P1") is None


import pytest
from fastapi import BackgroundTasks, HTTPException

from routers.compilation import (
    ExampleInput, ParameterBlockSavePayload, QuestionAnswerPayload, get_param_block_for_language, save_parameter_block,
)
from services.question_transfer import copy_examples_only

OLD = datetime(2026, 1, 1, 10, 0, 0)


@pytest.fixture
def block_db(db_session):
    db_session.add(models.User(id=1, email="a@example.org", hashed_password="x", role="admin"))
    db_session.add(models.Language(id="ITA", name_full="Italiano", position=1))
    db_session.add(models.ParameterDef(id="P1", position=1, name="P1", is_active=True))
    db_session.add(models.Question(id="P1_01", parameter_id="P1", text="q1", is_active=True))
    db_session.add(models.Question(id="P1_02", parameter_id="P1", text="q2", is_active=True))
    db_session.add(models.Motivation(id=1, code="M1", label="m1"))
    db_session.add(models.Motivation(id=2, code="M2", label="m2"))
    yes = models.Answer(id=1, language_id="ITA", question_id="P1_01", response_text="yes", comments="", updated_at=OLD)
    no = models.Answer(id=2, language_id="ITA", question_id="P1_02", response_text="no", comments="", updated_at=OLD)
    db_session.add_all([yes, no])
    db_session.add(models.Example(answer_id=1, number="1", textarea="ex one"))
    db_session.add(models.Example(answer_id=1, number="2", textarea="ex two"))
    db_session.add(models.AnswerMotivation(answer_id=2, motivation_id=1))
    db_session.commit()
    return db_session


def _payload(examples=("ex one", "ex two"), motivations=(1,), comment="", expected=None):
    return ParameterBlockSavePayload(
        answers=[
            QuestionAnswerPayload(
                question_id="P1_01", response_text="yes", comments=comment,
                examples=[ExampleInput(number=str(i), textarea=t) for i, t in enumerate(examples, start=1)],
            ),
            QuestionAnswerPayload(question_id="P1_02", response_text="no", motivation_ids=list(motivations)),
        ],
        expected_last_modified=expected,
    )


def _save(db, payload):
    user = db.query(models.User).filter_by(id=1).one()
    return save_parameter_block("ITA", "P1", payload, BackgroundTasks(), db, user)


def _opened_fingerprint(db):
    user = db.query(models.User).filter_by(id=1).one()
    return get_param_block_for_language("ITA", "P1", db, user)["parameter"]["last_modified"]


def _example_texts(db, answer_id=1):
    return sorted(e.textarea for e in db.query(models.Example).filter_by(answer_id=answer_id))


def _motivation_ids(db, answer_id=2):
    return sorted(m.motivation_id for m in db.query(models.AnswerMotivation).filter_by(answer_id=answer_id))


def _add_source_question(db, example_text):
    db.add(models.ParameterDef(id="P2", position=2, name="P2", is_active=True))
    db.add(models.Question(id="P2_01", parameter_id="P2", text="src", is_active=True))
    db.add(models.Answer(id=3, language_id="ITA", question_id="P2_01", response_text="yes", updated_at=OLD))
    db.add(models.Example(answer_id=3, number="1", textarea=example_text))
    db.commit()


def test_examples_only_change_moves_fingerprint(block_db):
    opened = _opened_fingerprint(block_db)
    result = _save(block_db, _payload(examples=("ex one", "ex two", "ex three"), expected=opened))
    assert result["last_modified"] != opened


def test_stale_save_after_examples_only_change_is_rejected(block_db):
    opened_by_a = opened_by_b = _opened_fingerprint(block_db)
    _save(block_db, _payload(examples=("ex one", "ex two", "added by A"), expected=opened_by_a))

    with pytest.raises(HTTPException) as exc:
        _save(block_db, _payload(comment="B was here", expected=opened_by_b))

    assert exc.value.status_code == 409
    assert "added by A" in _example_texts(block_db)


def test_stale_save_after_edited_example_text_is_rejected(block_db):
    opened_by_a = opened_by_b = _opened_fingerprint(block_db)
    _save(block_db, _payload(examples=("ex one", "ex two fixed"), expected=opened_by_a))

    with pytest.raises(HTTPException) as exc:
        _save(block_db, _payload(expected=opened_by_b))

    assert exc.value.status_code == 409
    assert _example_texts(block_db) == ["ex one", "ex two fixed"]


def test_stale_save_after_motivations_only_change_is_rejected(block_db):
    opened_by_a = opened_by_b = _opened_fingerprint(block_db)
    _save(block_db, _payload(motivations=(1, 2), expected=opened_by_a))

    with pytest.raises(HTTPException) as exc:
        _save(block_db, _payload(expected=opened_by_b))

    assert exc.value.status_code == 409
    assert _motivation_ids(block_db) == [1, 2]


def test_stale_save_after_comment_change_is_rejected(block_db):
    opened_by_a = opened_by_b = _opened_fingerprint(block_db)
    _save(block_db, _payload(comment="A comment", expected=opened_by_a))

    with pytest.raises(HTTPException) as exc:
        _save(block_db, _payload(expected=opened_by_b))

    assert exc.value.status_code == 409


def test_save_with_fresh_fingerprint_after_examples_change_succeeds(block_db):
    opened = _opened_fingerprint(block_db)
    first = _save(block_db, _payload(examples=("ex one", "ex two", "ex three"), expected=opened))
    _save(block_db, _payload(examples=("ex one", "ex two", "ex three", "ex four"), expected=first["last_modified"]))
    assert _example_texts(block_db) == ["ex four", "ex one", "ex three", "ex two"]


def test_unchanged_save_keeps_fingerprint_and_writes_no_history(block_db):
    opened = _opened_fingerprint(block_db)
    result = _save(block_db, _payload(expected=opened))
    assert result["last_modified"] == opened
    assert block_db.query(models.EntityVersion).count() == 0


def test_examples_change_bumps_only_the_changed_answer(block_db):
    _save(block_db, _payload(examples=("ex one", "ex two", "ex three"), expected=_opened_fingerprint(block_db)))
    block_db.expire_all()
    assert block_db.get(models.Answer, 1).updated_at > OLD
    assert block_db.get(models.Answer, 2).updated_at == OLD


def test_history_snapshot_carries_the_new_timestamp(block_db):
    _save(block_db, _payload(examples=("ex one", "ex two", "ex three"), expected=_opened_fingerprint(block_db)))
    block_db.expire_all()
    version = block_db.query(models.EntityVersion).filter_by(entity_type="answer").one()
    assert version.snapshot["updated_at"] == block_db.get(models.Answer, 1).updated_at.isoformat()


def test_copied_examples_move_destination_fingerprint(block_db):
    _add_source_question(block_db, "from elsewhere")
    opened = _opened_fingerprint(block_db)

    copy_examples_only(block_db, "P2_01", "P1_01")
    block_db.commit()

    assert _opened_fingerprint(block_db) != opened
    block_db.expire_all()
    assert block_db.get(models.Answer, 2).updated_at == OLD
    with pytest.raises(HTTPException) as exc:
        _save(block_db, _payload(expected=opened))
    assert exc.value.status_code == 409
    assert "from elsewhere" in _example_texts(block_db)


@pytest.fixture
def empty_block_db(db_session):
    db_session.add(models.User(id=1, email="a@example.org", hashed_password="x", role="admin"))
    db_session.add(models.Language(id="ITA", name_full="Italiano", position=1))
    db_session.add(models.ParameterDef(id="P1", position=1, name="P1", is_active=True))
    db_session.add(models.Question(id="P1_01", parameter_id="P1", text="q1", is_active=True))
    db_session.add(models.Question(id="P1_02", parameter_id="P1", text="q2", is_active=True))
    db_session.add(models.Motivation(id=1, code="M1", label="m1"))
    db_session.commit()
    return db_session


def test_empty_block_opens_without_fingerprint(empty_block_db):
    assert _opened_fingerprint(empty_block_db) is None


def test_first_save_on_empty_block_succeeds(empty_block_db):
    result = _save(empty_block_db, _payload(expected=_opened_fingerprint(empty_block_db)))
    assert result["last_modified"] is not None
    assert _example_texts(empty_block_db) == ["ex one", "ex two"]


def test_stale_save_on_block_that_was_empty_is_rejected(empty_block_db):
    opened_by_a = opened_by_b = _opened_fingerprint(empty_block_db)
    _save(empty_block_db, _payload(comment="A's work", expected=opened_by_a))

    with pytest.raises(HTTPException) as exc:
        _save(empty_block_db, _payload(examples=("b one", "b two"), expected=opened_by_b))

    assert exc.value.status_code == 409
    assert exc.value.detail["error"] == "stale_block"
    assert exc.value.detail["current_last_modified"] is not None
    answer = empty_block_db.query(models.Answer).filter_by(question_id="P1_01").one()
    assert answer.comments == "A's work"
    assert _example_texts(empty_block_db, answer.id) == ["ex one", "ex two"]


def test_save_without_fingerprint_field_skips_the_check(block_db):
    payload = _payload(comment="no check")
    payload = ParameterBlockSavePayload(answers=payload.answers)
    _save(block_db, payload)
    assert block_db.query(models.Answer).filter_by(question_id="P1_01").one().comments == "no check"


def test_copy_with_only_duplicates_leaves_destination_untouched(block_db):
    _add_source_question(block_db, "ex one")

    copy_examples_only(block_db, "P2_01", "P1_01")
    block_db.commit()

    block_db.expire_all()
    assert block_db.get(models.Answer, 1).updated_at == OLD
