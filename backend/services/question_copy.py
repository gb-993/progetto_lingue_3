"""Copia risposte, esempi e motivazioni da una domanda all'altra."""
from __future__ import annotations
from typing import Dict

from sqlalchemy.orm import Session

import models


def copy_question_data(db: Session, source_question_id: str, dest_question_id: str) -> Dict[str, int]:

    answers = (
        db.query(models.Answer)
        .filter(models.Answer.question_id == source_question_id)
        .all()
    )
    answers_count = 0
    examples_count = 0
    for a in answers:
        new_a = models.Answer(
            language_id=a.language_id,
            question_id=dest_question_id,
            status=a.status,
            response_text=a.response_text,
            comments=a.comments,
            internal_variation=bool(a.internal_variation),
        )
        db.add(new_a)
        db.flush()  
        answers_count += 1

        for ex in a.examples:
            db.add(models.Example(
                answer_id=new_a.id,
                number=ex.number or "",
                textarea=ex.textarea,
                transliteration=ex.transliteration,
                gloss=ex.gloss,
                translation=ex.translation,
                reference=ex.reference,
                is_test=bool(ex.is_test),
            ))
            examples_count += 1

        for am in a.answer_motivations:
            db.add(models.AnswerMotivation(
                answer_id=new_a.id,
                motivation_id=am.motivation_id,
            ))

    return {"answers": answers_count, "examples": examples_count}
