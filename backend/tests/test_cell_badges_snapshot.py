"""Badge dei quadratini: le due pagine (compilazione e Parameter -> data) devono coincidere."""
import pytest

import models
from routers.compilation import get_language_compilation_data
from routers.parameters import get_parameter_by_language
from services.cell_notices import PRIORITY
from services.recompute import recompute_language

TWO_EXAMPLES = (("one", False), ("two", False))


def cell_from_compilation(db):
    data = get_language_compilation_data("ITA", db=db, current_user=models.User(role="admin"))
    param = next(p for p in data["parameters"] if p["id"] == "P1")
    return {key: param[key] for key in ("color", "notices", "targets")}


def cell_from_parameter_page(db):
    data = get_parameter_by_language("P1", db=db, current_user=models.User(role="admin"))
    lang = next(l for l in data["languages"] if l["id"] == "ITA")
    return {key: lang[key] for key in ("color", "notices", "targets")}


@pytest.fixture
def seeded(db_session):
    db_session.add(models.Language(id="ITA", name_full="Italiano", position=1))
    db_session.add(models.ParameterDef(id="P1", name="P1", position=1, is_active=True))
    db_session.add(models.Question(id="P1_A", parameter_id="P1", text="a", is_active=True))
    db_session.add(models.Question(id="P1_B", parameter_id="P1", text="b", is_active=True))
    db_session.add(models.Question(id="P1_S", parameter_id="P1", text="stop", is_active=True, is_stop_question=True))
    db_session.add(models.Question(id="P1_OLD", parameter_id="P1", text="old", is_active=False))
    db_session.commit()
    return db_session


def add_answer(db, question_id, response, examples=(), internal_variation=False):
    row = models.Answer(
        language_id="ITA", question_id=question_id, response_text=response, status="approved",
        internal_variation=internal_variation, comments="note" if internal_variation else None,
    )
    db.add(row)
    db.flush()
    for number, (text, is_test) in enumerate(examples, start=1):
        db.add(models.Example(answer_id=row.id, number=str(number), textarea=text, is_test=is_test))


def flag_needs_review(db):
    db.add(models.LanguageParameterStatus(language_id="ITA", parameter_id="P1", needs_review=True))


GREEN_BASE = [("P1_A", "yes", TWO_EXAMPLES), ("P1_B", "no", ()), ("P1_S", "no", ())]

CASES = {
    "empty": dict(answers=[], color="grey", notices=set()),
    "complete": dict(answers=GREEN_BASE, color="green", notices=set()),
    "partly answered": dict(answers=[("P1_A", "no", ())], color="red", notices=set()),
    "unsure": dict(
        answers=[("P1_A", "unsure", ()), ("P1_B", "no", ()), ("P1_S", "no", ())],
        color="red", notices=set(),
    ),
    "missing": dict(
        answers=[("P1_A", "missing", ()), ("P1_B", "no", ()), ("P1_S", "no", ())],
        color="yellow", notices={("missing", "P1_A")},
    ),
    "yes with one example": dict(
        answers=[("P1_A", "yes", (("one", False),)), ("P1_B", "no", ()), ("P1_S", "no", ())],
        color="yellow", notices={("few-examples", "P1_A")},
    ),
    "blank example does not count": dict(
        answers=[("P1_A", "yes", (("one", False), ("   ", False))), ("P1_B", "no", ()), ("P1_S", "no", ())],
        color="yellow", notices={("few-examples", "P1_A")},
    ),
    "fake example": dict(
        answers=[("P1_A", "yes", (("one", False), ("two", True))), ("P1_B", "no", ()), ("P1_S", "no", ())],
        color="yellow", notices={("fake", "P1_A")},
    ),
    "question modified": dict(
        answers=GREEN_BASE, needs_review=True, color="yellow", notices={("review", "P1_A")},
    ),
    "answer conflict": dict(
        answers=[("P1_A", "yes", TWO_EXAMPLES), ("P1_B", "no", ()), ("P1_S", "yes", TWO_EXAMPLES)],
        color="green", notices={("conflict", "P1_S")},
    ),
    "internal variation keeps the color": dict(
        answers=[("P1_A", "yes", TWO_EXAMPLES), ("P1_B", "no", (), True), ("P1_S", "no", ())],
        color="green", notices={("variation", "P1_B")},
    ),
    "red also shows the yellow reasons": dict(
        answers=[("P1_A", "missing", ()), ("P1_B", "unsure", (), True), ("P1_S", "yes", (("one", False),))],
        needs_review=True, color="red",
        notices={("review", "P1_A"), ("missing", "P1_A"), ("few-examples", "P1_S"), ("variation", "P1_B")},
    ),
    "everything at once": dict(
        answers=[
            ("P1_A", "yes", (("one", False),)),
            ("P1_B", "missing", ()),
            ("P1_S", "yes", (("one", False), ("two", True)), True),
        ],
        needs_review=True, color="yellow",
        notices={
            ("missing", "P1_B"), ("few-examples", "P1_A"), ("fake", "P1_S"),
            ("conflict", "P1_S"), ("review", "P1_A"), ("variation", "P1_S"),
        },
    ),
    "deactivated question is ignored": dict(
        answers=GREEN_BASE + [("P1_OLD", "yes", (("fake", True),), True)],
        color="green", notices=set(),
    ),
}


@pytest.mark.parametrize("case", CASES.values(), ids=CASES.keys())
def test_both_pages_show_the_same_badges(seeded, case):
    for answer in case["answers"]:
        add_answer(seeded, *answer)
    if case.get("needs_review"):
        flag_needs_review(seeded)
    seeded.commit()
    recompute_language(seeded, "ITA")

    compilation = cell_from_compilation(seeded)
    parameter_page = cell_from_parameter_page(seeded)

    assert compilation == parameter_page
    assert compilation["color"] == case["color"]


@pytest.mark.parametrize("case", CASES.values(), ids=CASES.keys())
def test_notices_match_the_popover_and_follow_the_priority(seeded, case):
    for answer in case["answers"]:
        add_answer(seeded, *answer)
    if case.get("needs_review"):
        flag_needs_review(seeded)
    seeded.commit()
    recompute_language(seeded, "ITA")

    notices = cell_from_compilation(seeded)["notices"]
    kinds = [n["kind"] for n in notices]

    assert {(n["kind"], n["question_id"]) for n in notices} == case["notices"]
    assert kinds == sorted(kinds, key=PRIORITY.index)
