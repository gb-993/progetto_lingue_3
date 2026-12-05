"""Heartbeat della presence: righe scadute, conteggio degli altri, riga propria scaduta."""
from datetime import timedelta

import pytest
from pydantic import ValidationError

import models
from routers.presence import PRESENCE_TTL_SECONDS, TYPING_WINDOW_SECONDS, PresencePayload, heartbeat
from time_utils import utc_now

PAYLOAD = PresencePayload(entity_type="language_parameter", entity_id="BUL:NQP")


def _user(db_session, email, name="N", surname="S"):
    user = models.User(email=email, hashed_password="x", name=name, surname=surname, role="user")
    db_session.add(user)
    db_session.commit()
    return user


def _session_row(db_session, user, seconds_ago):
    db_session.add(models.EditingSession(
        entity_type=PAYLOAD.entity_type, entity_id=PAYLOAD.entity_id, user_id=user.id,
        last_heartbeat=utc_now() - timedelta(seconds=seconds_ago),
    ))
    db_session.commit()


def _rows(db_session, user):
    return db_session.query(models.EditingSession).filter_by(user_id=user.id).all()


def test_first_heartbeat_creates_the_row(db_session):
    me = _user(db_session, "me@test.it")
    assert heartbeat(PAYLOAD, db=db_session, current_user=me)["others"] == 0
    assert len(_rows(db_session, me)) == 1


def test_own_expired_row_is_renewed_without_errors(db_session):
    # il segnale precedente è scaduto (portatile in sospensione, sito carico)
    me = _user(db_session, "me@test.it")
    _session_row(db_session, me, seconds_ago=PRESENCE_TTL_SECONDS * 2)

    heartbeat(PAYLOAD, db=db_session, current_user=me)

    rows = _rows(db_session, me)
    assert len(rows) == 1
    assert rows[0].last_heartbeat > utc_now() - timedelta(seconds=PRESENCE_TTL_SECONDS)


def test_active_colleague_is_counted(db_session):
    me = _user(db_session, "me@test.it")
    colleague = _user(db_session, "col@test.it")
    _session_row(db_session, colleague, seconds_ago=5)
    assert heartbeat(PAYLOAD, db=db_session, current_user=me)["others"] == 1


def test_expired_colleague_is_removed_and_not_counted(db_session):
    me = _user(db_session, "me@test.it")
    colleague = _user(db_session, "col@test.it")
    _session_row(db_session, colleague, seconds_ago=PRESENCE_TTL_SECONDS * 2)
    assert heartbeat(PAYLOAD, db=db_session, current_user=me)["others"] == 0
    assert _rows(db_session, colleague) == []


def _beat(db_session, user, section=None, typing=False):
    payload = PresencePayload(
        entity_type=PAYLOAD.entity_type, entity_id=PAYLOAD.entity_id, section=section, typing=typing,
    )
    return heartbeat(payload, db=db_session, current_user=user)


def _mario(db_session):
    return _user(db_session, "mario@test.it", "Mario", "Rossi")


def _anna(db_session):
    return _user(db_session, "anna@test.it", "Anna", "Bianchi")


def test_without_section_works_as_before(db_session):
    me = _user(db_session, "me@test.it")
    _beat(db_session, _mario(db_session))
    assert _beat(db_session, me) == {"others": 1, "people": ["Mario Rossi"], "sections": []}


def test_colleague_section_and_name_are_returned(db_session):
    me = _user(db_session, "me@test.it")
    _beat(db_session, _mario(db_session), section="Q3")
    assert _beat(db_session, me, section="Q1")["sections"] == [
        {"section": "Q3", "people": [{"name": "Mario Rossi", "typing": False}]},
    ]


def test_own_section_and_name_are_not_returned(db_session):
    me = _mario(db_session)
    assert _beat(db_session, me, section="Q1") == {"others": 0, "people": [], "sections": []}


def test_changing_section_moves_the_dot(db_session):
    me = _user(db_session, "me@test.it")
    mario = _mario(db_session)
    _beat(db_session, mario, section="Q3")
    _beat(db_session, mario, section="Q5")
    assert [s["section"] for s in _beat(db_session, me)["sections"]] == ["Q5"]


def test_two_colleagues_in_the_same_section(db_session):
    me = _user(db_session, "me@test.it")
    _beat(db_session, _mario(db_session), section="name")
    _beat(db_session, _anna(db_session), section="name", typing=True)
    result = _beat(db_session, me)
    assert result["others"] == 2
    assert result["people"] == ["Anna Bianchi", "Mario Rossi"]
    assert result["sections"] == [{"section": "name", "people": [
        {"name": "Anna Bianchi", "typing": True},
        {"name": "Mario Rossi", "typing": False},
    ]}]


def test_colleague_without_name_is_shown_as_another_user(db_session):
    me = _user(db_session, "me@test.it")
    _beat(db_session, _user(db_session, "x@test.it", name=None, surname="  "), section="Q3")
    result = _beat(db_session, me)
    assert result["people"] == ["Another user"]
    assert result["sections"][0]["people"][0]["name"] == "Another user"


def test_colleague_with_only_the_surname(db_session):
    me = _user(db_session, "me@test.it")
    _beat(db_session, _user(db_session, "x@test.it", name="", surname="Rossi"))
    assert _beat(db_session, me)["people"] == ["Rossi"]


def _typing(result):
    return result["sections"][0]["people"][0]["typing"]


def test_typing_is_shown_to_others(db_session):
    me = _user(db_session, "me@test.it")
    _beat(db_session, _mario(db_session), section="Q3", typing=True)
    assert _typing(_beat(db_session, me)) is True


def test_typing_stays_while_colleague_is_still_in_the_section(db_session):
    me = _user(db_session, "me@test.it")
    mario = _mario(db_session)
    _beat(db_session, mario, section="Q3", typing=True)
    _beat(db_session, mario, section="Q3")
    assert _typing(_beat(db_session, me)) is True


def test_typing_does_not_follow_to_another_section(db_session):
    me = _user(db_session, "me@test.it")
    mario = _mario(db_session)
    _beat(db_session, mario, section="Q3", typing=True)
    _beat(db_session, mario, section="Q5")
    assert _beat(db_session, me)["sections"] == [
        {"section": "Q5", "people": [{"name": "Mario Rossi", "typing": False}]},
    ]


def test_typing_expires_after_the_window(db_session):
    me = _user(db_session, "me@test.it")
    mario = _mario(db_session)
    _beat(db_session, mario, section="Q3", typing=True)
    row = _rows(db_session, mario)[0]
    row.typing_at = utc_now() - timedelta(seconds=TYPING_WINDOW_SECONDS + 1)
    db_session.commit()
    assert _typing(_beat(db_session, me)) is False


def test_expired_colleague_is_not_returned(db_session):
    me = _user(db_session, "me@test.it")
    mario = _mario(db_session)
    _beat(db_session, mario, section="Q3")
    row = _rows(db_session, mario)[0]
    row.last_heartbeat = utc_now() - timedelta(seconds=PRESENCE_TTL_SECONDS * 2)
    db_session.commit()
    assert _beat(db_session, me) == {"others": 0, "people": [], "sections": []}


def test_other_entity_is_not_mixed(db_session):
    me = _user(db_session, "me@test.it")
    other = PresencePayload(entity_type="language_parameter", entity_id="ITA:NQP", section="Q3")
    heartbeat(other, db=db_session, current_user=_mario(db_session))
    assert _beat(db_session, me, section="Q3") == {"others": 0, "people": [], "sections": []}


def test_blank_section_becomes_none():
    payload = PresencePayload(entity_type="question", entity_id="Q1", section="   ")
    assert payload.section is None


def test_too_long_section_is_rejected():
    with pytest.raises(ValidationError):
        PresencePayload(entity_type="question", entity_id="Q1", section="x" * 61)


def test_site_online_marks_the_user_and_expires(db_session):
    from routers.presence import online, online_user_ids

    me = _user(db_session, "me@test.it")
    gone = _user(db_session, "gone@test.it")
    online(db=db_session, current_user=me)
    db_session.add(models.EditingSession(
        entity_type="site", entity_id="app", user_id=gone.id,
        last_heartbeat=utc_now() - timedelta(seconds=PRESENCE_TTL_SECONDS + 5),
    ))
    db_session.commit()

    assert online_user_ids(db_session) == {me.id}


def test_site_online_twice_keeps_one_row(db_session):
    from routers.presence import online

    me = _user(db_session, "me@test.it")
    online(db=db_session, current_user=me)
    online(db=db_session, current_user=me)
    assert len(_rows(db_session, me)) == 1


def test_editing_a_form_also_counts_as_online(db_session):
    from routers.presence import online_user_ids

    me = _user(db_session, "me@test.it")
    heartbeat(PAYLOAD, db=db_session, current_user=me)
    assert online_user_ids(db_session) == {me.id}


def test_site_type_cannot_be_used_on_the_named_heartbeat():
    with pytest.raises(ValidationError):
        PresencePayload(entity_type="site", entity_id="app")
