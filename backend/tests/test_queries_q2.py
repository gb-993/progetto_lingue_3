import models
from routers.queries import query_2_distribution


def _seed(db):
    db.add(models.ParameterDef(id="FGM", position=1, name="FGM", is_active=True))
    names = {
        "ZUL": "Afrikaans", "abc": "basque", "ITA": "Italian",
        "BUL": "Zulu", "ENG": "English", "FRA": "French",
    }
    for position, (lang_id, name) in enumerate(names.items(), start=1):
        db.add(models.Language(id=lang_id, name_full=name, position=position))
    db.flush()

    with_eval = {"ZUL": "+", "ITA": "+", "abc": "-", "ENG": "0", "BUL": "0"}
    for lang_id, value in with_eval.items():
        lp = models.LanguageParameter(language_id=lang_id, parameter_id="FGM", value_orig=value)
        db.add(lp)
        db.flush()
        db.add(models.LanguageParameterEval(language_parameter_id=lp.id, value_eval=value))

    db.add(models.LanguageParameter(language_id="FRA", parameter_id="FGM", value_orig="+"))
    db.commit()


def test_q2_lists_sorted_by_language_name(db_session):
    _seed(db_session)
    res = query_2_distribution("FGM", db=db_session)
    assert [item["name"] for item in res["plus"]] == ["Afrikaans", "French", "Italian"]
    assert [item["name"] for item in res["minus"]] == ["basque"]
    assert [item["name"] for item in res["zero"]] == ["English", "Zulu"]
