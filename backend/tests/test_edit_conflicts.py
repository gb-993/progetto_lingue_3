import pytest
from fastapi import BackgroundTasks, HTTPException

import models
from routers.languages import LanguageBase, LanguageUpdate, get_admin_language, update_admin_language
from routers.parameters import ParameterUpdate, get_admin_parameter, update_admin_parameter
from routers.questions import QuestionUpdate, get_admin_question, update_admin_question


@pytest.fixture
def db(db_session):
    db_session.add(models.User(id=1, email="a@example.org", hashed_password="x", role="admin"))
    db_session.add(models.Language(id="ITA", name_full="Italiano", position=1, isocode="ita"))
    db_session.add(models.ParameterDef(id="P1", position=1, name="P1", short_description="short", is_active=True))
    db_session.add(models.Question(id="P1_Q1", parameter_id="P1", text="q1", is_active=True))
    db_session.add(models.Motivation(id=1, code="M1", label="m1"))
    db_session.add(models.Motivation(id=2, code="M2", label="m2"))
    db_session.add(models.QuestionAllowedMotivation(question_id="P1_Q1", motivation_id=1))
    db_session.commit()
    return db_session


def admin(db):
    return db.get(models.User, 1)


def open_parameter(db):
    return get_admin_parameter("P1", db, admin(db))


def save_parameter(db, opened, **changes):
    fields = opened.model_dump(exclude={"questions", "change_logs", "fingerprint"})
    fields.update(changes)
    item = ParameterUpdate(**fields, expected_fingerprint=opened.fingerprint)
    update_admin_parameter("P1", item, BackgroundTasks(), db, admin(db))


def open_question(db):
    return get_admin_question("P1_Q1", db, admin(db))


def save_question(db, opened, **changes):
    fields = {k: v for k, v in opened.items() if k != "fingerprint"}
    fields.update(changes)
    item = QuestionUpdate(**fields, change_note="Test edit", expected_fingerprint=opened["fingerprint"])
    update_admin_question("P1_Q1", item, BackgroundTasks(), db, admin(db))


def open_language(db):
    return get_admin_language("ITA", db, admin(db))


def save_language(db, opened, **changes):
    fields = {k: opened[k] for k in LanguageBase.model_fields if k in opened}
    fields = {k: ("" if v is None and isinstance(LanguageBase.model_fields[k].default, str) else v) for k, v in fields.items()}
    fields.update(changes)
    item = LanguageUpdate(**fields, expected_fingerprint=opened["fingerprint"])
    update_admin_language("ITA", item, db, admin(db))


def assert_stale(call):
    with pytest.raises(HTTPException) as exc:
        call()
    assert exc.value.status_code == 409
    assert exc.value.detail["error"] == "stale_entity"


def test_parameter_save_with_fresh_fingerprint_succeeds(db):
    save_parameter(db, open_parameter(db), name="renamed")
    assert db.get(models.ParameterDef, "P1").name == "renamed"


def test_parameter_stale_save_is_rejected_and_changes_nothing(db):
    opened_by_a = opened_by_b = open_parameter(db)
    save_parameter(db, opened_by_a, name="A's name")

    assert_stale(lambda: save_parameter(db, opened_by_b, short_description="B's description"))

    db.expire_all()
    parameter = db.get(models.ParameterDef, "P1")
    assert parameter.name == "A's name"
    assert parameter.short_description == "short"


def test_parameter_fingerprint_changes_only_with_content(db):
    first = open_parameter(db).fingerprint
    assert open_parameter(db).fingerprint == first
    save_parameter(db, open_parameter(db), needs_work=["questions"])
    assert open_parameter(db).fingerprint != first


def test_parameter_deactivation_does_not_make_the_form_stale(db):
    opened = open_parameter(db)
    db.get(models.ParameterDef, "P1").is_active = False
    db.commit()

    save_parameter(db, opened, name="still fine")
    assert db.get(models.ParameterDef, "P1").name == "still fine"


def test_parameter_save_without_fingerprint_skips_the_check(db):
    stale = open_parameter(db)
    save_parameter(db, open_parameter(db), name="A's name")
    fields = stale.model_dump(exclude={"questions", "change_logs", "fingerprint"})
    update_admin_parameter("P1", ParameterUpdate(**fields), BackgroundTasks(), db, admin(db))
    assert db.get(models.ParameterDef, "P1").name == "P1"


def test_question_stale_save_is_rejected(db):
    opened_by_a = opened_by_b = open_question(db)
    save_question(db, opened_by_a, text="A's wording")

    assert_stale(lambda: save_question(db, opened_by_b, instruction="B's instruction"))
    db.expire_all()
    assert db.get(models.Question, "P1_Q1").text == "A's wording"


def test_question_allowed_motivations_change_makes_the_form_stale(db):
    opened_by_a = opened_by_b = open_question(db)
    save_question(db, opened_by_a, allowed_motivations=[1, 2])

    assert_stale(lambda: save_question(db, opened_by_b, text="B"))
    allowed = {m.motivation_id for m in db.query(models.QuestionAllowedMotivation).filter_by(question_id="P1_Q1")}
    assert allowed == {1, 2}


def test_question_save_with_fresh_fingerprint_succeeds(db):
    save_question(db, open_question(db), text="new wording")
    assert db.get(models.Question, "P1_Q1").text == "new wording"


def test_language_stale_save_is_rejected(db):
    opened_by_a = opened_by_b = open_language(db)
    save_language(db, opened_by_a, name_full="Italian (A)")

    assert_stale(lambda: save_language(db, opened_by_b, isocode="xxx"))
    db.expire_all()
    language = db.get(models.Language, "ITA")
    assert language.name_full == "Italian (A)"
    assert language.isocode == "ita"


def test_language_save_with_fresh_fingerprint_succeeds(db):
    save_language(db, open_language(db), informant="someone")
    assert db.get(models.Language, "ITA").informant == "someone"


def test_language_status_change_does_not_make_the_form_stale(db):
    opened = open_language(db)
    db.get(models.Language, "ITA").status = "submitted"
    db.commit()

    save_language(db, opened, informant="someone")
    assert db.get(models.Language, "ITA").informant == "someone"


def assert_renamed(call, current_id):
    with pytest.raises(HTTPException) as exc:
        call()
    assert exc.value.status_code == 409
    assert exc.value.detail["error"] == "stale_entity"
    assert exc.value.detail["current_id"] == current_id


def test_parameter_save_after_rename_points_to_the_new_id(db):
    opened_by_a = opened_by_b = open_parameter(db)
    save_parameter(db, opened_by_a, id="P1X")

    assert_renamed(lambda: save_parameter(db, opened_by_b, name="B"), "P1X")
    assert db.get(models.ParameterDef, "P1X").name == "P1"


def test_question_save_after_rename_points_to_the_new_id(db):
    opened_by_a = opened_by_b = open_question(db)
    save_question(db, opened_by_a, id="P1_Q1X")

    assert_renamed(lambda: save_question(db, opened_by_b, text="B"), "P1_Q1X")


def test_language_save_after_rename_points_to_the_new_id(db):
    opened_by_a = opened_by_b = open_language(db)
    save_language(db, opened_by_a, id="ITX")

    assert_renamed(lambda: save_language(db, opened_by_b, informant="B"), "ITX")


def test_saving_an_id_that_never_existed_is_still_not_found(db):
    item = ParameterUpdate(**open_parameter(db).model_dump(exclude={"questions", "change_logs", "fingerprint"}))
    with pytest.raises(HTTPException) as exc:
        update_admin_parameter("NOPE", item, BackgroundTasks(), db, admin(db))
    assert exc.value.status_code == 404


def test_opened_question_tells_whether_it_is_active(db):
    assert open_question(db)["is_active"] is True


def test_deactivating_a_question_does_not_make_an_open_edit_stale(db):
    opened = open_question(db)
    db.get(models.Question, "P1_Q1").is_active = False
    db.commit()

    save_question(db, opened, text="new wording")

    db.expire_all()
    question = db.get(models.Question, "P1_Q1")
    assert question.text == "new wording"
    assert question.is_active is False
