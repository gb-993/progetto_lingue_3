"""Conteggi delle due dashboard (routers/dashboard)."""
import models
from routers.dashboard import get_admin_dashboard, get_user_dashboard


def _seed_user(db):
    """Utente con una lingua, P1 e P2 attivi, P3 spento."""
    user = models.User(email="lin@example.com", hashed_password="x", role="user")
    db.add(user)
    db.flush()

    db.add(models.Language(id="ITA", name_full="Italiano", position=1, assigned_user_id=user.id))
    for param_id, is_active in (("P1", True), ("P2", True), ("P3", False)):
        db.add(models.ParameterDef(id=param_id, position=1, name=param_id, is_active=is_active))
        db.add(models.Question(id=f"{param_id}_01", parameter_id=param_id, text="q", is_active=True))
    db.commit()
    return user


def _answer(db, question_id, response_text, status="pending"):
    db.add(models.Answer(
        language_id="ITA", question_id=question_id,
        response_text=response_text, status=status,
    ))
    db.commit()


def _lang(db, user):
    return get_user_dashboard(db=db, current_user=user)["languages"][0]


def test_parametri_spenti_fuori_dal_totale(db_session):
    # se no il 100% sarebbe irraggiungibile
    user = _seed_user(db_session)
    assert _lang(db_session, user)["total_params"] == 2


def test_lingua_vuota(db_session):
    user = _seed_user(db_session)
    lang = _lang(db_session, user)
    assert (lang["complete_params"], lang["progress_pct"], lang["completion"]) == (0, 0, "empty")


def test_tutti_i_parametri_risolti_danno_cento(db_session):
    user = _seed_user(db_session)
    _answer(db_session, "P1_01", "no")
    _answer(db_session, "P2_01", "no")
    lang = _lang(db_session, user)
    assert (lang["complete_params"], lang["progress_pct"], lang["completion"]) == (2, 100, "complete")


def test_risposta_su_parametro_spento_non_conta(db_session):
    user = _seed_user(db_session)
    _answer(db_session, "P3_01", "yes")
    lang = _lang(db_session, user)
    assert (lang["complete_params"], lang["progress_pct"]) == (0, 0)


def test_unsure_non_e_un_parametro_completo(db_session):
    user = _seed_user(db_session)
    _answer(db_session, "P1_01", "unsure")
    _answer(db_session, "P2_01", "no")
    lang = _lang(db_session, user)
    assert (lang["complete_params"], lang["progress_pct"], lang["completion"]) == (1, 50, "incomplete")


def test_override_del_super_admin_vince_sul_calcolo(db_session):
    user = _seed_user(db_session)
    db_session.query(models.Language).filter_by(id="ITA").one().completion_override = "complete"
    db_session.commit()
    lang = _lang(db_session, user)
    assert lang["completion"] == "complete"
    assert lang["completion_forced"] is True
    # l'override non cambia il conteggio reale
    assert lang["complete_params"] == 0


def _seed_admin(db):
    """Admin e una lingua con un parametro da due domande."""
    admin = models.User(email="admin@example.com", hashed_password="x", role="admin")
    db.add(admin)
    db.add(models.Language(id="ITA", name_full="Italiano", position=1))
    db.add(models.ParameterDef(id="P1", position=1, name="P1", is_active=True))
    db.add(models.Question(id="P1_01", parameter_id="P1", text="q1", is_active=True))
    db.add(models.Question(id="P1_02", parameter_id="P1", text="q2", is_active=True))
    db.commit()
    return admin


def _to_fix(db, admin):
    return get_admin_dashboard(db=db, current_user=admin)["to_fix"]


def test_niente_da_sistemare(db_session):
    admin = _seed_admin(db_session)
    assert _to_fix(db_session, admin) == {
        "conflicts": [], "unusable_conditions": [], "to_recheck": [], "fake_examples": [], "needs_work": [],
    }


def test_conflitti_e_domande_da_ricontrollare_per_lingua(db_session):
    admin = _seed_admin(db_session)
    db_session.add(models.LanguageParameter(language_id="ITA", parameter_id="P1", warning_orig=True))
    db_session.add(models.LanguageParameterStatus(language_id="ITA", parameter_id="P1", needs_review=True))
    db_session.commit()

    result = _to_fix(db_session, admin)
    expected = [{"language_id": "ITA", "language_name": "Italiano", "params": [{"id": "P1", "count": 1}]}]
    assert result["conflicts"] == expected
    assert result["to_recheck"] == expected


def test_esempi_fake_contati_per_parametro(db_session):
    admin = _seed_admin(db_session)
    answer = models.Answer(language_id="ITA", question_id="P1_01", response_text="yes", status="pending")
    db_session.add(answer)
    db_session.flush()
    db_session.add_all([
        models.Example(answer_id=answer.id, textarea="a", is_test=True),
        models.Example(answer_id=answer.id, textarea="b", is_test=True),
        models.Example(answer_id=answer.id, textarea="c", is_test=False),
    ])
    db_session.commit()

    assert _to_fix(db_session, admin)["fake_examples"] == [
        {"language_id": "ITA", "language_name": "Italiano", "params": [{"id": "P1", "count": 2}]},
    ]


def test_parametri_spenti_esclusi(db_session):
    admin = _seed_admin(db_session)
    db_session.add(models.ParameterDef(id="OFF", position=2, name="OFF", is_active=False, needs_work=["questions"]))
    db_session.add(models.LanguageParameter(language_id="ITA", parameter_id="OFF", warning_orig=True))
    db_session.commit()

    result = _to_fix(db_session, admin)
    assert result["conflicts"] == []
    assert result["needs_work"] == []


def test_parametri_needs_work(db_session):
    admin = _seed_admin(db_session)
    db_session.get(models.ParameterDef, "P1").needs_work = ["questions"]
    db_session.commit()
    assert _to_fix(db_session, admin)["needs_work"] == [{"id": "P1", "sections": ["questions"]}]


def test_avanzamento_per_lingua_e_per_parametro(db_session):
    admin = _seed_admin(db_session)
    db_session.add(models.Language(id="BUL", name_full="Bulgarian", position=2))
    db_session.commit()
    _answer(db_session, "P1_01", "no")
    _answer(db_session, "P1_02", "no")

    data = get_admin_dashboard(db=db_session, current_user=admin)
    languages = [(row["id"], row["complete_params"], row["total_params"]) for row in data["languages_progress"]]
    assert languages == [("BUL", 0, 1), ("ITA", 1, 1)]
    assert [(row["id"], row["complete_languages"], row["total_languages"]) for row in data["parameters_progress"]] == [
        ("P1", 1, 2),
    ]


def test_parametri_spenti_fuori_dall_avanzamento(db_session):
    admin = _seed_admin(db_session)
    db_session.add(models.ParameterDef(id="OFF", position=2, name="OFF", is_active=False))
    db_session.add(models.Question(id="OFF_01", parameter_id="OFF", text="q", is_active=True))
    db_session.commit()

    data = get_admin_dashboard(db=db_session, current_user=admin)
    assert [row["id"] for row in data["parameters_progress"]] == ["P1"]
    assert data["languages_progress"][0]["total_params"] == 1


def test_last_worked_on_una_riga_per_blocco_dalla_piu_recente(db_session):
    from datetime import timedelta
    from time_utils import utc_now

    admin = _seed_admin(db_session)
    now = utc_now()
    for minutes_ago, entity_type, entity_id in (
        (30, "answer", "ITA:P1_01"),
        (20, "parameter", "P1"),
        (10, "answer", "ITA:P1_02"),
        (5, "answer", "ITA:P1_01"),
    ):
        db_session.add(models.EntityVersion(
            entity_type=entity_type, entity_id=entity_id, snapshot={}, source="manual",
            user_id=admin.id, created_at=now - timedelta(minutes=minutes_ago),
        ))
    db_session.add(models.EntityVersion(
        entity_type="parameter", entity_id="P9", snapshot={}, source="excel_import",
        user_id=admin.id, created_at=now,
    ))
    db_session.commit()

    items = get_admin_dashboard(db=db_session, current_user=admin)["last_worked_on"]
    assert [(i["kind"], i.get("language_id"), i.get("parameter_id"), i.get("id")) for i in items] == [
        ("block", "ITA", "P1", None),
        ("parameter", None, None, "P1"),
    ]


def test_last_worked_on_fino_al_limite(db_session):
    from datetime import timedelta
    from routers.dashboard import LAST_WORKED_ON_LIMIT
    from time_utils import utc_now

    admin = _seed_admin(db_session)
    now = utc_now()
    total = LAST_WORKED_ON_LIMIT + 5
    for i in range(total):
        db_session.add(models.EntityVersion(
            entity_type="parameter", entity_id=f"P{i}", snapshot={}, source="manual",
            user_id=admin.id, created_at=now - timedelta(minutes=i),
        ))
    db_session.commit()

    items = get_admin_dashboard(db=db_session, current_user=admin)["last_worked_on"]
    assert [i["id"] for i in items] == [f"P{i}" for i in range(LAST_WORKED_ON_LIMIT)]


def test_assegnatari_e_ultima_modifica(db_session):
    admin = _seed_admin(db_session)
    linguist = models.User(email="ross@example.com", hashed_password="x", role="user", name="Anna", surname="Rossi")
    db_session.add(linguist)
    db_session.flush()
    db_session.get(models.Language, "ITA").assigned_user_id = linguist.id
    db_session.add(models.UserParameterAssignment(user_id=linguist.id, parameter_id="P1"))
    db_session.commit()
    _answer(db_session, "P1_01", "no")

    data = get_admin_dashboard(db=db_session, current_user=admin)
    language = data["languages_progress"][0]
    parameter = data["parameters_progress"][0]
    assert language["assigned"] == ["Anna Rossi"]
    assert parameter["assigned"] == ["Anna Rossi"]
    assert language["last_change"] is not None
    assert parameter["last_change"] == language["last_change"]


def test_team_activity_per_persona(db_session):
    from datetime import timedelta
    from time_utils import utc_now

    admin = _seed_admin(db_session)
    now = utc_now()
    rows = [
        ("answer", "ITA:P1_01", 1), ("answer", "ITA:P1_02", 2), ("answer", "BUL:P1_01", 3),
        ("parameter", "P1", 4), ("answer", "ITA:P1_01", 60 * 24 * 8),
    ]
    for entity_type, entity_id, minutes_ago in rows:
        db_session.add(models.EntityVersion(
            entity_type=entity_type, entity_id=entity_id, snapshot={}, source="manual",
            user_id=admin.id, created_at=now - timedelta(minutes=minutes_ago),
        ))
    db_session.commit()

    [person] = get_admin_dashboard(db=db_session, current_user=admin)["team_activity"]
    assert (person["answers"], person["languages"], person["other_edits"]) == (3, ["ITA", "BUL"], 1)
