import pytest

import models
from routers.parameters import get_parameter_by_language


@pytest.fixture
def admin(db_session):
    user = models.User(email="admin@example.org", hashed_password="x", role="admin")
    db_session.add(user)
    db_session.add(models.Language(id="ITA", name_full="Italiano", position=1))
    db_session.add(models.Language(id="FRA", name_full="Francais", position=2))
    db_session.add(models.ParameterDef(id="P1", position=1, name="P1", is_active=True))
    db_session.add(models.Question(id="P1_S", parameter_id="P1", text="stop", is_active=True, is_stop_question=True))
    db_session.add(models.Question(id="P1_B", parameter_id="P1", text="b", is_active=True))
    db_session.add(models.Question(id="P1_A", parameter_id="P1", text="a", is_active=True))
    db_session.add(models.Question(id="P1_OLD", parameter_id="P1", text="old", is_active=False))
    db_session.commit()
    return user


def answer(db, question_id, response, examples=(), language_id="ITA", internal_variation=False):
    row = models.Answer(
        language_id=language_id, question_id=question_id, response_text=response,
        internal_variation=internal_variation, comments="note" if internal_variation else None,
    )
    db.add(row)
    db.flush()
    for number, (text, is_test) in enumerate(examples, start=1):
        db.add(models.Example(answer_id=row.id, number=str(number), textarea=text, is_test=is_test))
    db.commit()


def language(db, user, language_id="ITA"):
    data = get_parameter_by_language("P1", db, user)
    return next(lang for lang in data["languages"] if lang["id"] == language_id)


def kinds(lang):
    return [notice["kind"] for notice in lang["notices"]]


def test_targets_follow_the_compilation_order(db_session, admin):
    targets = language(db_session, admin)["targets"]
    assert (targets["unfinished"], targets["unanswered"]) == ("P1_A", "P1_A")

    answer(db_session, "P1_A", "no")
    answer(db_session, "P1_B", "missing")

    targets = language(db_session, admin)["targets"]
    assert (targets["unfinished"], targets["unanswered"]) == ("P1_S", "P1_B")
    assert targets["unfinished_ids"] == ["P1_S"]


def test_unanswered_language_has_no_notices(db_session, admin):
    lang = language(db_session, admin)

    assert lang["color"] == "grey"
    assert lang["notices"] == []


def test_examples_are_counted_without_blank_ones_and_fakes_apart(db_session, admin):
    answer(db_session, "P1_A", "yes", [("one", False), ("   ", False), ("two", True)])
    answer(db_session, "P1_B", "no")
    answer(db_session, "P1_S", "no")

    lang = language(db_session, admin)

    assert lang["color"] == "yellow"
    assert lang["notices"] == [{"kind": "fake", "question_id": "P1_A", "question_ids": ["P1_A"], "count": 1}]


def test_internal_variation_is_per_language(db_session, admin):
    answer(db_session, "P1_B", "no", internal_variation=True)
    answer(db_session, "P1_B", "no", language_id="FRA")

    variation = [n for n in language(db_session, admin)["notices"] if n["kind"] == "variation"]

    assert variation == [{"kind": "variation", "question_id": "P1_B", "question_ids": ["P1_B"], "count": 1}]
    assert "variation" not in kinds(language(db_session, admin, "FRA"))


def test_answers_of_deactivated_questions_are_ignored(db_session, admin):
    answer(db_session, "P1_OLD", "no", [("fake", True)], internal_variation=True)

    assert language(db_session, admin)["notices"] == []


def test_needs_review_is_reported_only_where_flagged(db_session, admin):
    db_session.add(models.LanguageParameterStatus(language_id="ITA", parameter_id="P1", needs_review=True))
    db_session.add(models.LanguageParameterStatus(language_id="FRA", parameter_id="P1", needs_review=False))
    db_session.commit()

    assert kinds(language(db_session, admin)) == ["review"]
    assert kinds(language(db_session, admin, "FRA")) == []
