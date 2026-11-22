"""Filtri Schema/Type/Level/Template di Tabella A con più valori."""
import pytest
from pydantic import ValidationError

import models
from routers.tablea import TableAFilterRequest, _get_filtered_data


def _seed(db):
    db.add(models.Language(id="AAA", name_full="Lang A", position=1))
    db.add_all([
        models.ParameterDef(id="P1", position=1, name="One", is_active=True,
                            schema="S1", param_type="T1", level_of_comparison="L1"),
        models.ParameterDef(id="P2", position=2, name="Two", is_active=True,
                            schema="S2", param_type="T1", level_of_comparison="L2"),
        models.ParameterDef(id="P3", position=3, name="Three", is_active=True,
                            schema="S3", param_type="T2", level_of_comparison="L1"),
    ])
    db.flush()
    db.add_all([
        models.Question(id="P1_Q1", parameter_id="P1", text="Q1?", template_type="A"),
        models.Question(id="P2_Q1", parameter_id="P2", text="Q2?", template_type="B"),
        models.Question(id="P3_Q1", parameter_id="P3", text="Q3?", template_type="C"),
    ])
    db.commit()


def _row_ids(db, **filters):
    _, rows = _get_filtered_data(db, TableAFilterRequest(**filters))
    return [row["id"] for row in rows]


def test_empty_lists_keep_all_rows(db_session):
    _seed(db_session)
    assert _row_ids(db_session, view="params") == ["P1", "P2", "P3"]
    assert _row_ids(db_session, view="questions") == ["P1_Q1", "P2_Q1", "P3_Q1"]


def test_values_in_same_filter_are_alternatives(db_session):
    _seed(db_session)
    assert _row_ids(db_session, view="params", f_p_schema=["S1", "S3"]) == ["P1", "P3"]
    assert _row_ids(db_session, view="params", f_p_level=["L1", "L2"]) == ["P1", "P2", "P3"]
    assert _row_ids(db_session, view="questions", f_q_template=["A", "B"]) == ["P1_Q1", "P2_Q1"]


def test_different_filters_must_all_match(db_session):
    _seed(db_session)
    assert _row_ids(db_session, view="params", f_p_type=["T1"], f_p_level=["L1", "L2"]) == ["P1", "P2"]
    assert _row_ids(db_session, view="params", f_p_schema=["S2", "S3"], f_p_type=["T1"], f_p_level=["L1"]) == []


def test_single_string_is_rejected(db_session):
    with pytest.raises(ValidationError):
        TableAFilterRequest(f_p_schema="S1")
