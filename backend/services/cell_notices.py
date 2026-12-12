"""Notifiche di una casella lingua x parametro (i badge dei quadratini)."""
from __future__ import annotations

CONFLICT = "conflict"
REVIEW = "review"
MISSING = "missing"
FEW_EXAMPLES = "few-examples"
FAKE = "fake"
VARIATION = "variation"

PRIORITY = [CONFLICT, REVIEW, MISSING, FEW_EXAMPLES, FAKE, VARIATION]


def summarize_answer(question, answer) -> dict:
    examples = answer.examples if answer else []
    return {
        "id": question.id,
        "is_stop_question": bool(question.is_stop_question),
        "response": (answer.response_text if answer else None) or "",
        "valid_examples": sum(1 for ex in examples if (ex.textarea or "").strip()),
        "fake_examples": sum(1 for ex in examples if ex.is_test),
        "internal_variation": bool(answer.internal_variation) if answer else False,
    }


def _notice(kind: str, questions: list[dict], count: int | None = None) -> dict:
    return {
        "kind": kind,
        "question_id": questions[0]["id"] if questions else None,
        "question_ids": [q["id"] for q in questions],
        "count": len(questions) if count is None else count,
    }


def cell_notices(
    questions: list[dict], answer_conflict: bool, needs_review: bool,
    modified_question_ids: set[str] = frozenset(),
) -> list[dict]:
    """Notifiche ordinate per priorità; question_id = la domanda a cui portare."""
    found = []
    if answer_conflict:
        found.append(_notice(CONFLICT, [q for q in questions if q["is_stop_question"] and q["response"] == "yes"]))
    if needs_review:
        found.append(_notice(REVIEW, [q for q in questions if q["id"] in modified_question_ids]))
    missing = [q for q in questions if q["response"] == "missing"]
    few_examples = [q for q in questions if q["response"] == "yes" and q["valid_examples"] < 2]
    with_fakes = [q for q in questions if q["fake_examples"] > 0]
    if missing:
        found.append(_notice(MISSING, missing))
    if few_examples:
        found.append(_notice(FEW_EXAMPLES, few_examples))
    if with_fakes:
        found.append(_notice(FAKE, with_fakes, sum(q["fake_examples"] for q in with_fakes)))
    with_variation = [q for q in questions if q["internal_variation"]]
    if with_variation:
        found.append(_notice(VARIATION, with_variation))
    if questions:
        for notice in found:
            notice["question_id"] = notice["question_id"] or questions[0]["id"]
    return sorted(found, key=lambda notice: PRIORITY.index(notice["kind"]))


def jump_targets(questions: list[dict]) -> dict:
    """Prima domanda vuota o UNSURE, e prima domanda senza YES/NO."""
    unfinished_ids = [q["id"] for q in questions if q["response"] in ("", "unsure")]
    return {
        "unfinished": unfinished_ids[0] if unfinished_ids else None,
        "unfinished_ids": unfinished_ids,
        "unanswered": next((q["id"] for q in questions if q["response"] not in ("yes", "no")), None),
    }
