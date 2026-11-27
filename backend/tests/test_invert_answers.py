import pytest
from fastapi import HTTPException, BackgroundTasks
from sqlalchemy import text

import models
from routers.parameters import invert_question_answers


@pytest.fixture
def db_fk(db_session):
    db_session.execute(text("PRAGMA foreign_keys = ON"))
    return db_session


def _admin(db) -> models.User:
    u = models.User(id=1, email="a@b.it", hashed_password="x", role="admin")
    db.add(u); db.commit()
    return u


def _seed(db, *, param_active=True, q_active=True, statuses=None):
    db.add(models.ParameterDef(id="P1", position=1, name="P", is_active=param_active))
    db.flush()
    db.add(models.Question(id="P1_Q1", parameter_id="P1", text="?", is_active=q_active))
    db.add(models.Question(id="P1_Q2", parameter_id="P1", text="?", is_active=True))
    statuses = statuses or {}
    for i, lid in enumerate(["L0", "L1", "L2", "L3", "L4"]):
        db.add(models.Language(id=lid, name_full=lid, position=i + 1, status=statuses.get(lid, "draft")))
    db.commit()


def _answer(db, lang, qid, response, examples=0):
    a = models.Answer(language_id=lang, question_id=qid, response_text=response, status="pending", comments="c")
    db.add(a)
    db.flush()
    for i in range(examples):
        db.add(models.Example(answer_id=a.id, textarea=f"ex{i}"))
    db.commit()
    return a


def _run(db, user, qid="P1_Q1", pid="P1"):
    res = invert_question_answers(pid, qid, BackgroundTasks(), db=db, current_user=user)
    db.expire_all()
    return res


def _resp(db, lang, qid="P1_Q1"):
    return db.query(models.Answer).filter_by(language_id=lang, question_id=qid).one().response_text


def test_yes_and_no_are_swapped_and_others_untouched(db_fk):
    user = _admin(db_fk)
    _seed(db_fk)
    _answer(db_fk, "L0", "P1_Q1", "yes", examples=2)
    _answer(db_fk, "L1", "P1_Q1", "no")
    _answer(db_fk, "L2", "P1_Q1", "unsure", examples=2)
    _answer(db_fk, "L3", "P1_Q1", "missing")
    _answer(db_fk, "L4", "P1_Q1", None)

    res = _run(db_fk, user)

    assert res == {"inverted": 2, "languages_touched": 2, "recompute_started": True}
    assert [_resp(db_fk, l) for l in ["L0", "L1", "L2", "L3", "L4"]] == ["no", "yes", "unsure", "missing", None]


def test_other_questions_are_not_touched(db_fk):
    user = _admin(db_fk)
    _seed(db_fk)
    _answer(db_fk, "L0", "P1_Q1", "yes", examples=2)
    _answer(db_fk, "L0", "P1_Q2", "yes", examples=2)

    _run(db_fk, user)

    assert _resp(db_fk, "L0", "P1_Q2") == "yes"


def test_examples_and_comments_are_kept(db_fk):
    user = _admin(db_fk)
    _seed(db_fk)
    a = _answer(db_fk, "L0", "P1_Q1", "yes", examples=2)

    _run(db_fk, user)

    a = db_fk.query(models.Answer).filter_by(id=a.id).one()
    assert a.comments == "c"
    assert db_fk.query(models.Example).filter_by(answer_id=a.id).count() == 2


def test_motivations_are_dropped_when_no_becomes_yes(db_fk):
    user = _admin(db_fk)
    _seed(db_fk)
    db_fk.add(models.Motivation(id=1, code="M1", label="m"))
    db_fk.commit()
    a = _answer(db_fk, "L0", "P1_Q1", "no")
    db_fk.add(models.AnswerMotivation(answer_id=a.id, motivation_id=1))
    db_fk.commit()

    _run(db_fk, user)

    assert db_fk.query(models.AnswerMotivation).filter_by(answer_id=a.id).count() == 0


def test_inversion_twice_restores_original(db_fk):
    user = _admin(db_fk)
    _seed(db_fk)
    _answer(db_fk, "L0", "P1_Q1", "yes", examples=2)
    _answer(db_fk, "L1", "P1_Q1", "no")

    _run(db_fk, user)
    _run(db_fk, user)

    assert _resp(db_fk, "L0") == "yes"
    assert _resp(db_fk, "L1") == "no"


def test_history_entry_per_changed_answer_only(db_fk):
    user = _admin(db_fk)
    _seed(db_fk)
    _answer(db_fk, "L0", "P1_Q1", "yes", examples=2)
    _answer(db_fk, "L1", "P1_Q1", "unsure", examples=2)

    _run(db_fk, user)

    versions = db_fk.query(models.EntityVersion).filter_by(entity_type="answer").all()
    assert [v.entity_id for v in versions] == ["L0:P1_Q1"]
    assert versions[0].operation == "invert"
    assert versions[0].source == "manual"
    assert versions[0].user_id == user.id
    assert versions[0].note is None


def test_validated_language_goes_back_to_draft_only_if_changed(db_fk):
    user = _admin(db_fk)
    _seed(db_fk, statuses={"L0": "validated", "L1": "validated", "L2": "submitted"})
    _answer(db_fk, "L0", "P1_Q1", "yes", examples=2)
    _answer(db_fk, "L1", "P1_Q1", "unsure", examples=2)
    _answer(db_fk, "L2", "P1_Q1", "no")

    _run(db_fk, user)

    status = {l.id: l.status for l in db_fk.query(models.Language).all()}
    assert status["L0"] == "draft"
    assert status["L1"] == "validated"
    assert status["L2"] == "submitted"


def test_modified_question_flags_are_set(db_fk):
    user = _admin(db_fk)
    _seed(db_fk)
    _answer(db_fk, "L0", "P1_Q1", "yes", examples=2)

    _run(db_fk, user)

    st = db_fk.query(models.LanguageParameterStatus).filter_by(language_id="L0", parameter_id="P1").one()
    assert st.needs_review is True
    assert db_fk.query(models.ModifiedQuestionMark).filter_by(language_id="L0", question_id="P1_Q1").count() == 1


def test_nothing_to_invert_changes_nothing(db_fk):
    user = _admin(db_fk)
    _seed(db_fk)
    _answer(db_fk, "L0", "P1_Q1", "unsure", examples=2)

    res = _run(db_fk, user)

    assert res == {"inverted": 0, "languages_touched": 0, "recompute_started": False}
    assert db_fk.query(models.EntityVersion).count() == 0
    assert db_fk.query(models.ModifiedQuestionMark).count() == 0


def test_recompute_after_inversion_changes_parameter_value(db_fk):
    from services.param_consolidate import recompute_and_persist_language_parameter

    user = _admin(db_fk)
    _seed(db_fk)
    _answer(db_fk, "L0", "P1_Q1", "no")
    _answer(db_fk, "L0", "P1_Q2", "no")
    recompute_and_persist_language_parameter("L0", "P1", db_fk)
    db_fk.commit()
    assert db_fk.query(models.LanguageParameter).filter_by(language_id="L0", parameter_id="P1").one().value_orig == "-"

    _run(db_fk, user)
    recompute_and_persist_language_parameter("L0", "P1", db_fk)
    db_fk.commit()

    assert db_fk.query(models.LanguageParameter).filter_by(language_id="L0", parameter_id="P1").one().value_orig == "+"


def test_rejects_deactivated_parameter(db_fk):
    user = _admin(db_fk)
    _seed(db_fk, param_active=False)
    with pytest.raises(HTTPException) as exc:
        _run(db_fk, user)
    assert exc.value.status_code == 409


def test_rejects_deactivated_question(db_fk):
    user = _admin(db_fk)
    _seed(db_fk, q_active=False)
    with pytest.raises(HTTPException) as exc:
        _run(db_fk, user)
    assert exc.value.status_code == 409


def test_404_on_unknown_parameter_or_question(db_fk):
    user = _admin(db_fk)
    _seed(db_fk)
    with pytest.raises(HTTPException) as exc:
        _run(db_fk, user, pid="NOPE")
    assert exc.value.status_code == 404
    with pytest.raises(HTTPException) as exc:
        _run(db_fk, user, qid="NOPE")
    assert exc.value.status_code == 404


def test_question_of_another_parameter_is_rejected(db_fk):
    user = _admin(db_fk)
    _seed(db_fk)
    db_fk.add(models.ParameterDef(id="P2", position=2, name="P2", is_active=True))
    db_fk.flush()
    db_fk.add(models.Question(id="P2_Q1", parameter_id="P2", text="?", is_active=True))
    db_fk.commit()
    with pytest.raises(HTTPException) as exc:
        _run(db_fk, user, pid="P1", qid="P2_Q1")
    assert exc.value.status_code == 404


def test_history_shows_inversion_without_field_list(db_fk):
    from routers.history import list_versions, get_version_detail

    user = _admin(db_fk)
    _seed(db_fk)
    _answer(db_fk, "L0", "P1_Q1", "no")

    _run(db_fk, user)

    items = list_versions(
        entity_type="answer", exclude_entity_type=None, entity_id=None, user_id=None,
        source=None, operation="invert", since=None, until=None, search=None,
        page=1, per_page=50, db=db_fk, current_user=None,
    )["items"]
    assert len(items) == 1
    assert items[0]["changed_fields"] == []

    detail = get_version_detail(items[0]["id"], db=db_fk, current_user=None)
    assert detail["diff"] == {"response_text": {"old": "no", "new": "yes"}}


def test_history_detail_of_inversion_uses_previous_version_when_present(db_fk):
    from routers.history import get_version_detail
    from services.versioning import record_version

    user = _admin(db_fk)
    _seed(db_fk)
    a = _answer(db_fk, "L0", "P1_Q1", "yes", examples=2)
    record_version(db_fk, a, operation="create", user_id=user.id)
    db_fk.commit()

    _run(db_fk, user)

    v = db_fk.query(models.EntityVersion).filter_by(operation="invert").one()
    detail = get_version_detail(v.id, db=db_fk, current_user=None)
    assert detail["diff"]["response_text"] == {"old": "yes", "new": "no"}
    assert "examples" not in detail["diff"]
