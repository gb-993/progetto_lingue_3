import pytest
from fastapi import HTTPException

import models
from routers.history import list_versions, get_version_detail
from services.versioning import record_version


def _list(db, **kwargs):
    params = dict(
        entity_type=None, exclude_entity_type=None, entity_id=None, user_id=None,
        source=None, operation=None, since=None, until=None, search=None,
        page=1, per_page=50,
    )
    params.update(kwargs)
    return list_versions(db=db, current_user=None, **params)


@pytest.fixture
def seeded(db_session):
    mario = models.User(id=1, email="mario@x.it", hashed_password="x", role="admin", name="Mario", surname="Rossi")
    anna = models.User(id=2, email="anna@x.it", hashed_password="x", role="user", name="Anna", surname="Bianchi")
    db_session.add_all([mario, anna])
    p = models.ParameterDef(id="FGM", position=1, name="v1", is_active=True)
    lang = models.Language(id="ita", name_full="Italian", position=1)
    db_session.add_all([p, lang])
    db_session.commit()

    record_version(db_session, p, operation="create", user_id=mario.id)
    p.name = "v2"
    p.short_description = "desc"
    db_session.commit()
    record_version(db_session, p, operation="update", user_id=mario.id, note="renamed")
    record_version(db_session, lang, operation="create", user_id=anna.id)
    db_session.commit()
    return db_session


def test_list_returns_newest_first_with_total(seeded):
    res = _list(seeded)
    assert res["total"] == 3
    assert [i["entity_id"] for i in res["items"]] == ["ita", "FGM", "FGM"]


def test_filters_by_type_exclusion_id_and_operation(seeded):
    assert _list(seeded, entity_type="language")["total"] == 1
    assert _list(seeded, exclude_entity_type="language")["total"] == 2
    assert _list(seeded, entity_id="FGM", operation="update")["total"] == 1


def test_filters_by_user(seeded):
    res = _list(seeded, user_id=2)
    assert [i["entity_id"] for i in res["items"]] == ["ita"]


def test_search_matches_id_and_note(seeded):
    assert _list(seeded, search="fg")["total"] == 2
    assert _list(seeded, search="RENAMED")["total"] == 1


def test_search_matches_author_name_surname_and_email(seeded):
    assert _list(seeded, search="anna")["total"] == 1
    assert _list(seeded, search="rossi")["total"] == 2
    assert _list(seeded, search="mario@")["total"] == 2
    assert _list(seeded, search="nobody")["total"] == 0


def test_changed_fields_lists_only_what_changed_on_update(seeded):
    items = _list(seeded, entity_id="FGM")["items"]
    update, create = items
    assert update["changed_fields"] == ["name", "short_description"]
    assert create["changed_fields"] == []


def test_changed_fields_ignores_updated_at(db_session):
    lang = models.Language(id="eng", name_full="English", position=1)
    db_session.add(lang)
    db_session.commit()
    record_version(db_session, lang, operation="create")
    lang.name_full = "English (UK)"
    db_session.commit()
    v = record_version(db_session, lang, operation="update")
    v.snapshot = {**v.snapshot, "updated_at": "2026-11-22T10:00:00"}
    db_session.commit()

    item = _list(db_session, operation="update")["items"][0]
    assert item["changed_fields"] == ["name_full"]


def test_changed_fields_of_first_update_without_previous_version(db_session):
    p = models.ParameterDef(id="ABC", position=1, name="only", is_active=True)
    db_session.add(p)
    db_session.commit()
    record_version(db_session, p, operation="update")
    db_session.commit()

    item = _list(db_session)["items"][0]
    assert "name" in item["changed_fields"]


def test_date_filters_and_bad_format(seeded):
    assert _list(seeded, since="2000-01-01", until="2999-12-31")["total"] == 3
    assert _list(seeded, until="2000-01-01")["total"] == 0
    with pytest.raises(HTTPException):
        _list(seeded, since="yesterday")


def test_pagination(seeded):
    page2 = _list(seeded, page=2, per_page=2)
    assert page2["total"] == 3
    assert len(page2["items"]) == 1


def test_detail_has_diff_against_previous(seeded):
    update_id = _list(seeded, operation="update")["items"][0]["id"]
    detail = get_version_detail(update_id, db=seeded, current_user=None)
    assert detail["diff"]["name"] == {"old": "v1", "new": "v2"}
    assert detail["previous_version_id"] is not None


def test_detail_missing_version_is_404(seeded):
    with pytest.raises(HTTPException) as exc:
        get_version_detail(9999, db=seeded, current_user=None)
    assert exc.value.status_code == 404


def test_question_summary_label_marks_truncated_text(db_session):
    p = models.ParameterDef(id="FGM", position=1, name="p", is_active=True)
    short = models.Question(id="FGM_01", parameter_id="FGM", text="Short text?")
    long = models.Question(id="FGM_02", parameter_id="FGM", text="word " * 40)
    db_session.add_all([p, short, long])
    db_session.commit()
    record_version(db_session, short, operation="create")
    record_version(db_session, long, operation="create")
    db_session.commit()

    labels = {i["entity_id"]: i["summary_label"] for i in _list(db_session)["items"]}
    assert labels["FGM_01"] == "FGM_01 — Short text?"
    assert labels["FGM_02"].endswith("…")
    assert len(labels["FGM_02"]) <= len("FGM_02 — ") + 81
