from services.cell_notices import cell_notices, jump_targets


def q(qid, response="", valid=0, fake=0, stop=False, variation=False):
    return {
        "id": qid, "is_stop_question": stop, "response": response,
        "valid_examples": valid, "fake_examples": fake, "internal_variation": variation,
    }


def test_counts_are_questions_except_fake_which_counts_examples():
    questions = [
        q("A", "missing"), q("B", "missing"),
        q("C", "yes", valid=1, fake=2), q("D", "yes", valid=0, fake=1),
        q("E", "no", variation=True),
    ]

    notices = cell_notices(questions, answer_conflict=False, needs_review=False)

    assert notices == [
        {"kind": "missing", "question_id": "A", "question_ids": ["A", "B"], "count": 2},
        {"kind": "few-examples", "question_id": "C", "question_ids": ["C", "D"], "count": 2},
        {"kind": "fake", "question_id": "C", "question_ids": ["C", "D"], "count": 3},
        {"kind": "variation", "question_id": "E", "question_ids": ["E"], "count": 1},
    ]


def test_conflict_and_review_come_first():
    questions = [q("A", "yes", valid=2, variation=True), q("S", "yes", valid=2, stop=True)]

    notices = cell_notices(questions, answer_conflict=True, needs_review=True)

    assert [n["kind"] for n in notices] == ["conflict", "review", "variation"]
    assert notices[0]["question_id"] == "S"
    assert notices[1]["question_id"] == "A"


def test_conflict_without_a_stop_question_at_yes_points_to_the_first_question():
    notices = cell_notices([q("A", "yes", valid=2), q("B", "yes", valid=2)], answer_conflict=True, needs_review=False)

    assert notices == [{"kind": "conflict", "question_id": "A", "question_ids": [], "count": 0}]


def test_review_points_to_the_modified_questions_in_order():
    questions = [q("A", "no"), q("B", "no"), q("C", "no")]

    notices = cell_notices(questions, False, True, modified_question_ids={"C", "A", "OTHER"})

    assert notices == [{"kind": "review", "question_id": "A", "question_ids": ["A", "C"], "count": 2}]


def test_review_without_known_questions_points_to_the_first_question():
    notices = cell_notices([q("A", "no"), q("B", "no")], False, True)

    assert notices == [{"kind": "review", "question_id": "A", "question_ids": [], "count": 0}]


def test_marks_without_the_flag_show_nothing():
    assert cell_notices([q("A", "no")], False, False, modified_question_ids={"A"}) == []


def test_yellow_reasons_appear_also_when_another_question_is_unanswered():
    questions = [q("A", "missing"), q("B", "unsure"), q("C", "yes", valid=1, fake=1), q("D")]

    notices = cell_notices(questions, answer_conflict=False, needs_review=False)

    assert notices == [
        {"kind": "missing", "question_id": "A", "question_ids": ["A"], "count": 1},
        {"kind": "few-examples", "question_id": "C", "question_ids": ["C"], "count": 1},
        {"kind": "fake", "question_id": "C", "question_ids": ["C"], "count": 1},
    ]


def test_no_questions_no_notices():
    assert cell_notices([], answer_conflict=False, needs_review=False) == []


def test_jump_targets():
    questions = [q("A", "yes"), q("B", "missing"), q("C", "unsure"), q("D")]

    assert jump_targets(questions) == {"unfinished": "C", "unfinished_ids": ["C", "D"], "unanswered": "B"}
    assert jump_targets([q("A", "no")]) == {"unfinished": None, "unfinished_ids": [], "unanswered": None}
