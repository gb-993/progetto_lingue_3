import re
from datetime import datetime

import pytest
from fastapi.routing import APIRoute
from fastapi.testclient import TestClient
from jose import jwt
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import auth
import consent_enforcement
import dependencies
import main
import models
from routers import backup_restore as backup_restore_router
from routers import compilation as compilation_router
from routers import export as export_router
from routers import recompute as recompute_router
from services import admin_bootstrap
from services import recompute as recompute_service

SUPER_ADMIN_EMAIL = "super@test.it"

MODULES_WITH_OWN_SESSION = (
    consent_enforcement,
    dependencies,
    backup_restore_router,
    compilation_router,
    export_router,
    recompute_router,
    admin_bootstrap,
    recompute_service,
)

EXPECTED_PUBLIC_ROUTES = {
    "GET /healthz",
    "GET /legal-docs/{filename}",
    "POST /auth/login",
    "POST /auth/forgot-password",
    "POST /auth/reset-password",
    "GET /api/glossary",
    "GET /api/legal-documents/current",
    "GET /api/public/languages",
    "GET /api/public/map-data",
    "GET /api/public/site-content",
}


def _dependency_calls(dependant, found):
    for sub in dependant.dependencies:
        found.add(sub.call)
        _dependency_calls(sub, found)
    return found


def _routes_by_access_level():
    levels = {"public": [], "user": [], "admin": [], "super_admin": []}
    for route in main.app.routes:
        if not isinstance(route, APIRoute):
            continue
        calls = _dependency_calls(route.dependant, set())
        for method in sorted(route.methods):
            key = (method, route.path)
            if dependencies.require_super_admin in calls:
                levels["super_admin"].append(key)
            elif dependencies.require_admin in calls:
                levels["admin"].append(key)
            elif dependencies.get_current_user in calls:
                levels["user"].append(key)
            else:
                levels["public"].append(key)
    return levels


def _concrete_path(path):
    return re.sub(r"\{[^}]+\}", "x", path)


@pytest.fixture
def site(monkeypatch):
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    models.Base.metadata.create_all(engine)
    TestSession = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    for module in MODULES_WITH_OWN_SESSION:
        monkeypatch.setattr(module, "SessionLocal", TestSession)
    monkeypatch.setenv("ADMIN_EMAIL", SUPER_ADMIN_EMAIL)

    def test_db():
        db = TestSession()
        try:
            yield db
        finally:
            db.close()

    main.app.dependency_overrides[dependencies.get_db] = test_db
    db = TestSession()

    super_admin = models.User(email=SUPER_ADMIN_EMAIL, hashed_password="h-super", role="admin")
    admin = models.User(email="admin@test.it", hashed_password="h-admin", role="admin")
    linguist = models.User(email="ling@test.it", hashed_password="h-ling", role="user")
    other_linguist = models.User(email="other@test.it", hashed_password="h-other", role="user")
    db.add_all([super_admin, admin, linguist, other_linguist])
    db.flush()
    db.add_all([
        models.Language(id="ITA", name_full="Italian", position=1, status="draft", assigned_user_id=linguist.id),
        models.Language(id="ENG", name_full="English", position=2, status="draft", assigned_user_id=other_linguist.id),
        models.ParameterDef(id="P1", name="P1", position=1, is_active=True),
        models.Question(id="P1_01", parameter_id="P1", text="q", is_active=True),
    ])
    db.commit()

    client = TestClient(main.app, raise_server_exceptions=False)

    class Site:
        pass

    s = Site()
    s.db = db
    s.client = client
    s.super_admin, s.admin, s.linguist, s.other_linguist = super_admin, admin, linguist, other_linguist

    def call(method, path, user=None, token=None, **kwargs):
        headers = kwargs.pop("headers", {})
        if user is not None:
            token = auth.token_for_user(user)
        if token is not None:
            headers["Authorization"] = f"Bearer {token}"
        return client.request(method, path, headers=headers, **kwargs)

    def language(lang_id):
        db.expire_all()
        return db.get(models.Language, lang_id)

    def set_status(lang_id, status):
        language(lang_id).status = status
        db.commit()

    s.call = call
    s.language = language
    s.set_status = set_status
    try:
        yield s
    finally:
        main.app.dependency_overrides.pop(dependencies.get_db, None)
        db.close()
        engine.dispose()


SAVE_NO = {"answers": [{"question_id": "P1_01", "response_text": "no"}]}
SAVE_NO_COMMENTED = {"answers": [{"question_id": "P1_01", "response_text": "no", "comments": "changed"}]}


def test_public_routes_are_only_the_known_ones():
    public = {f"{m} {p}" for m, p in _routes_by_access_level()["public"]}
    assert public == EXPECTED_PUBLIC_ROUTES


def test_every_protected_route_asks_for_login(site):
    levels = _routes_by_access_level()
    protected = levels["user"] + levels["admin"] + levels["super_admin"]
    wrong = {}
    for method, path in protected:
        status = site.call(method, _concrete_path(path)).status_code
        if status != 401:
            wrong[f"{method} {path}"] = status
    assert wrong == {}


def test_every_admin_route_refuses_a_linguist(site):
    levels = _routes_by_access_level()
    wrong = {}
    for method, path in levels["admin"] + levels["super_admin"]:
        status = site.call(method, _concrete_path(path), user=site.linguist).status_code
        if status != 403:
            wrong[f"{method} {path}"] = status
    assert wrong == {}


def test_every_super_admin_route_refuses_a_normal_admin(site):
    wrong = {}
    for method, path in _routes_by_access_level()["super_admin"]:
        status = site.call(method, _concrete_path(path), user=site.admin).status_code
        if status != 403:
            wrong[f"{method} {path}"] = status
    assert wrong == {}


def test_unreadable_token_is_refused(site):
    assert site.call("GET", "/api/me", token="not-a-token").status_code == 401


def test_token_signed_with_another_key_is_refused(site):
    forged = jwt.encode(
        {"sub": str(site.admin.id), "pv": auth.password_fingerprint("h-admin")},
        "another-key", algorithm=auth.ALGORITHM,
    )
    assert site.call("GET", "/api/admin/dashboard", token=forged).status_code == 401


def test_role_written_in_the_token_is_ignored(site):
    token = auth.create_access_token({
        "sub": str(site.linguist.id),
        "role": "admin",
        "pv": auth.password_fingerprint(site.linguist.hashed_password),
    })
    assert site.call("GET", "/api/admin/dashboard", token=token).status_code == 403


def test_demoted_admin_loses_admin_routes_with_the_same_token(site):
    token = auth.token_for_user(site.admin)
    assert site.call("GET", "/api/admin/dashboard", token=token).status_code == 200

    site.admin.role = "user"
    site.db.commit()

    assert site.call("GET", "/api/admin/dashboard", token=token).status_code == 403


def test_deactivated_user_is_refused(site):
    token = auth.token_for_user(site.linguist)
    site.linguist.is_active = False
    site.db.commit()

    assert site.call("GET", "/api/languages/ITA/compilation", token=token).status_code == 401


def test_old_token_stops_working_after_password_change(site):
    token = auth.token_for_user(site.linguist)
    site.linguist.hashed_password = "h-ling-new"
    site.db.commit()

    assert site.call("GET", "/api/me", token=token).status_code == 401
    assert site.call("GET", "/api/me", user=site.linguist).status_code == 200


def test_token_of_deleted_user_is_refused(site):
    token = auth.token_for_user(site.other_linguist)
    site.db.query(models.Language).filter_by(id="ENG").update({"assigned_user_id": None})
    site.db.delete(site.other_linguist)
    site.db.commit()

    assert site.call("GET", "/api/me", token=token).status_code == 401


def test_linguist_lists_only_assigned_languages(site):
    mine = site.call("GET", "/api/admin/languages", user=site.linguist).json()
    everything = site.call("GET", "/api/admin/languages", user=site.admin).json()

    assert [lang["id"] for lang in mine] == ["ITA"]
    assert sorted(lang["id"] for lang in everything) == ["ENG", "ITA"]


@pytest.mark.parametrize("path", [
    "/api/admin/languages/{lang}",
    "/api/languages/{lang}/compilation",
    "/api/export/language/{lang}/xlsx",
])
def test_language_pages_follow_the_assignment(site, path):
    assert site.call("GET", path.format(lang="ITA"), user=site.linguist).status_code == 200
    assert site.call("GET", path.format(lang="ENG"), user=site.linguist).status_code == 403
    assert site.call("GET", path.format(lang="ENG"), user=site.admin).status_code == 200


def test_assigned_linguist_saves_a_draft_language(site):
    response = site.call("POST", "/api/languages/ITA/parameters/P1/save_block", user=site.linguist, json=SAVE_NO)

    assert response.status_code == 200
    site.db.expire_all()
    answer = site.db.query(models.Answer).filter_by(language_id="ITA", question_id="P1_01").one()
    assert answer.response_text == "no"


def test_linguist_cannot_save_a_language_of_someone_else(site):
    response = site.call("POST", "/api/languages/ENG/parameters/P1/save_block", user=site.linguist, json=SAVE_NO)

    assert response.status_code == 403
    assert site.db.query(models.Answer).count() == 0


@pytest.mark.parametrize("status", ["submitted", "validated"])
def test_linguist_saves_in_every_status(site, status):
    site.set_status("ITA", status)

    response = site.call("POST", "/api/languages/ITA/parameters/P1/save_block", user=site.linguist, json=SAVE_NO)

    assert response.status_code == 200
    assert site.db.query(models.Answer).count() == 1


@pytest.mark.parametrize("user_attr", ["linguist", "admin"])
def test_a_change_sets_a_validated_language_back_to_draft(site, user_attr):
    site.set_status("ITA", "validated")

    site.call("POST", "/api/languages/ITA/parameters/P1/save_block", user=getattr(site, user_attr), json=SAVE_NO)

    assert site.language("ITA").status == "draft"


def test_a_save_without_changes_keeps_the_language_validated(site):
    site.call("POST", "/api/languages/ITA/parameters/P1/save_block", user=site.linguist, json=SAVE_NO)
    site.set_status("ITA", "validated")

    response = site.call("POST", "/api/languages/ITA/parameters/P1/save_block", user=site.linguist, json=SAVE_NO)

    assert response.status_code == 200
    assert site.language("ITA").status == "validated"


def test_a_change_keeps_a_submitted_language_submitted(site):
    site.set_status("ITA", "submitted")

    site.call("POST", "/api/languages/ITA/parameters/P1/save_block", user=site.linguist, json=SAVE_NO)

    assert site.language("ITA").status == "submitted"


def test_reopen_no_longer_exists(site):
    site.set_status("ITA", "validated")

    response = site.call("POST", "/api/languages/ITA/workflow/reopen", user=site.admin)

    assert response.status_code in (404, 405)
    assert site.language("ITA").status == "validated"


@pytest.mark.parametrize("status", ["draft", "submitted", "validated"])
def test_admin_saves_in_every_status(site, status):
    site.set_status("ITA", status)

    response = site.call("POST", "/api/languages/ITA/parameters/P1/save_block", user=site.admin, json=SAVE_NO)

    assert response.status_code == 200


def test_save_of_a_missing_language_is_404(site):
    response = site.call("POST", "/api/languages/XXX/parameters/P1/save_block", user=site.admin, json=SAVE_NO)
    assert response.status_code == 404


def test_malformed_save_payload_is_rejected_before_writing(site):
    response = site.call(
        "POST", "/api/languages/ITA/parameters/P1/save_block",
        user=site.linguist, json={"answers": "no"},
    )

    assert response.status_code == 422
    assert site.db.query(models.Answer).count() == 0


def test_only_the_assigned_linguist_can_submit(site):
    assert site.call("POST", "/api/languages/ITA/workflow/submit", user=site.admin).status_code == 403
    assert site.call("POST", "/api/languages/ITA/workflow/submit", user=site.other_linguist).status_code == 403
    assert site.language("ITA").status == "draft"

    assert site.call("POST", "/api/languages/ITA/workflow/submit", user=site.linguist).status_code == 200
    assert site.language("ITA").status == "submitted"


@pytest.mark.parametrize("action, from_status, to_status", [
    ("validate", "submitted", "validated"),
    ("send_back", "submitted", "draft"),
])
def test_review_actions_are_for_admins_only(site, action, from_status, to_status):
    site.set_status("ITA", from_status)
    path = f"/api/languages/ITA/workflow/{action}"

    assert site.call("POST", path, user=site.linguist, json={}).status_code == 403
    assert site.language("ITA").status == from_status

    assert site.call("POST", path, user=site.admin, json={}).status_code == 200
    assert site.language("ITA").status == to_status


@pytest.mark.parametrize("action, wrong_statuses", [
    ("submit", ["submitted", "validated"]),
    ("validate", ["draft", "validated"]),
    ("send_back", ["draft", "validated"]),
])
def test_workflow_action_from_a_wrong_status_is_409(site, action, wrong_statuses):
    user = site.linguist if action == "submit" else site.admin
    for status in wrong_statuses:
        site.set_status("ITA", status)
        response = site.call("POST", f"/api/languages/ITA/workflow/{action}", user=user, json={})
        assert response.status_code == 409, status
        assert site.language("ITA").status == status


def test_full_review_cycle(site):
    ling, admin = site.linguist, site.admin

    site.call("POST", "/api/languages/ITA/workflow/submit", user=ling)
    site.call("POST", "/api/languages/ITA/workflow/send_back", user=admin, json={"note": "  check P1  "})
    assert (site.language("ITA").status, site.language("ITA").rejection_note) == ("draft", "check P1")

    assert site.call("POST", "/api/languages/ITA/parameters/P1/save_block", user=ling, json=SAVE_NO).status_code == 200
    site.call("POST", "/api/languages/ITA/workflow/submit", user=ling)
    assert (site.language("ITA").status, site.language("ITA").rejection_note) == ("submitted", None)

    site.call("POST", "/api/languages/ITA/workflow/validate", user=admin)
    assert site.language("ITA").status == "validated"
    assert site.call("POST", "/api/languages/ITA/parameters/P1/save_block", user=ling, json=SAVE_NO).status_code == 200
    assert site.language("ITA").status == "validated"

    assert site.call("POST", "/api/languages/ITA/parameters/P1/save_block", user=ling, json=SAVE_NO_COMMENTED).status_code == 200
    assert site.language("ITA").status == "draft"


def test_super_admin_sets_and_clears_the_completion_override(site):
    path = "/api/languages/ITA/completion-override"

    assert site.call("PUT", path, user=site.super_admin, json={"override": "Complete"}).status_code == 200
    assert site.language("ITA").completion_override == "complete"

    assert site.call("PUT", path, user=site.super_admin, json={"override": "done"}).status_code == 422
    assert site.language("ITA").completion_override == "complete"

    assert site.call("PUT", path, user=site.super_admin, json={"override": ""}).status_code == 200
    assert site.language("ITA").completion_override is None


def test_super_admin_needs_the_configured_email(site, monkeypatch):
    monkeypatch.setenv("ADMIN_EMAIL", "")
    response = site.call(
        "PUT", "/api/languages/ITA/completion-override",
        user=site.super_admin, json={"override": "complete"},
    )
    assert response.status_code == 403


def _publish_current_terms(site):
    doc = models.LegalDocument(
        type="terms_of_use", version="v2", file_path="tou_v2.pdf",
        sha256="c" * 64, published_at=datetime(2026, 6, 1), is_current=True,
    )
    site.db.add(doc)
    site.db.commit()
    return doc


@pytest.mark.parametrize("who", ["linguist", "admin"])
def test_missing_consent_blocks_the_site_but_not_the_account_pages(site, who):
    user = getattr(site, who)
    _publish_current_terms(site)

    blocked = site.call("GET", "/api/admin/languages", user=user)
    assert blocked.status_code == 403
    assert blocked.json()["required_acceptance"] is True

    assert site.call("GET", "/api/me", user=user).status_code == 200
    assert site.call("GET", "/api/consents/required", user=user).status_code == 200


def test_accepting_the_current_documents_unblocks_the_site(site):
    doc = _publish_current_terms(site)
    site.db.add(models.Consent(
        user_id=site.linguist.id, legal_document_id=doc.id,
        accepted_at=datetime(2026, 6, 2), method="first_login_modal",
    ))
    site.db.commit()

    assert site.call("GET", "/api/admin/languages", user=site.linguist).status_code == 200


def test_missing_consent_blocks_writes_too(site):
    _publish_current_terms(site)

    response = site.call("POST", "/api/languages/ITA/parameters/P1/save_block", user=site.linguist, json=SAVE_NO)

    assert response.status_code == 403
    assert site.db.query(models.Answer).count() == 0


def _assign_parameter(site, user, parameter_id="P1"):
    site.db.add(models.UserParameterAssignment(user_id=user.id, parameter_id=parameter_id))
    site.db.commit()


def _add_second_parameter(site):
    site.db.add_all([
        models.ParameterDef(id="P2", name="P2", position=2, is_active=True),
        models.Question(id="P2_01", parameter_id="P2", text="q", is_active=True),
    ])
    site.db.commit()


def test_parameter_linguist_saves_his_parameter_in_any_language(site):
    _assign_parameter(site, site.other_linguist)

    response = site.call("POST", "/api/languages/ITA/parameters/P1/save_block", user=site.other_linguist, json=SAVE_NO)

    assert response.status_code == 200
    assert site.db.query(models.Answer).filter_by(language_id="ITA", question_id="P1_01").count() == 1


def test_parameter_linguist_change_sets_a_validated_language_back_to_draft(site):
    _assign_parameter(site, site.other_linguist)
    site.set_status("ITA", "validated")

    site.call("POST", "/api/languages/ITA/parameters/P1/save_block", user=site.other_linguist, json=SAVE_NO)

    assert site.language("ITA").status == "draft"


def test_parameter_linguist_cannot_save_another_parameter(site):
    _assign_parameter(site, site.other_linguist)
    _add_second_parameter(site)
    payload = {"answers": [{"question_id": "P2_01", "response_text": "no"}]}

    response = site.call("POST", "/api/languages/ITA/parameters/P2/save_block", user=site.other_linguist, json=payload)

    assert response.status_code == 403
    assert site.db.query(models.Answer).count() == 0


def test_parameter_linguist_cannot_slip_questions_of_another_parameter_into_his_block(site):
    _assign_parameter(site, site.other_linguist)
    _add_second_parameter(site)
    payload = {"answers": [{"question_id": "P2_01", "response_text": "no"}]}

    response = site.call("POST", "/api/languages/ITA/parameters/P1/save_block", user=site.other_linguist, json=payload)

    assert response.status_code == 403
    assert site.db.query(models.Answer).count() == 0


@pytest.mark.parametrize("method, path", [
    ("GET", "/api/languages/ITA/compilation"),
    ("GET", "/api/admin/languages/ITA"),
    ("GET", "/api/export/language/ITA/xlsx"),
    ("POST", "/api/languages/ITA/workflow/submit"),
])
def test_parameter_linguist_does_not_get_the_whole_language(site, method, path):
    _assign_parameter(site, site.other_linguist)

    assert site.call(method, path, user=site.other_linguist).status_code == 403
    assert site.language("ITA").status == "draft"


def test_parameter_page_follows_the_parameter_assignment(site):
    _assign_parameter(site, site.other_linguist)
    _add_second_parameter(site)

    assert site.call("GET", "/api/admin/parameters/P1/by-language", user=site.other_linguist).status_code == 200
    assert site.call("GET", "/api/admin/parameters/P2/by-language", user=site.other_linguist).status_code == 403
    assert site.call("GET", "/api/admin/parameters/P1/by-language", user=site.linguist).status_code == 403
    assert site.call("GET", "/api/admin/parameters/P1/by-language", user=site.admin).status_code == 200


def test_block_is_readable_by_whoever_can_edit_it_without_the_admin_note(site):
    site.db.add(models.LanguageParameterStatus(language_id="ITA", parameter_id="P1", admin_note="secret"))
    site.db.commit()
    _assign_parameter(site, site.other_linguist)
    path = "/api/languages/ITA/parameters/P1/block"

    for user in (site.linguist, site.other_linguist):
        response = site.call("GET", path, user=user)
        assert response.status_code == 200
        assert response.json()["parameter"]["admin_note"] == ""
    assert site.call("GET", path, user=site.admin).json()["parameter"]["admin_note"] == "secret"
    assert site.call("GET", "/api/languages/ENG/parameters/P1/block", user=site.linguist).status_code == 403


def test_admin_assigns_parameters_to_a_linguist(site):
    _add_second_parameter(site)
    path = f"/api/admin/accounts/{site.linguist.id}/parameters"

    assert site.call("PUT", path, user=site.admin, json={"parameter_ids": ["P1", "P2"]}).status_code == 200
    assert site.call("PUT", path, user=site.admin, json={"parameter_ids": ["P2"]}).status_code == 200

    account = site.call("GET", f"/api/admin/accounts/{site.linguist.id}", user=site.admin).json()
    assert account["assigned_parameters"] == ["P2"]
    assert account["assigned_languages"] == ["ITA"]


def test_parameter_assignment_rejects_unknown_parameters_and_admins(site):
    linguist_path = f"/api/admin/accounts/{site.linguist.id}/parameters"
    admin_path = f"/api/admin/accounts/{site.admin.id}/parameters"

    assert site.call("PUT", linguist_path, user=site.admin, json={"parameter_ids": ["NOPE"]}).status_code == 400
    assert site.call("PUT", admin_path, user=site.admin, json={"parameter_ids": ["P1"]}).status_code == 400
    assert site.db.query(models.UserParameterAssignment).count() == 0


def test_a_parameter_can_have_more_linguists(site):
    _assign_parameter(site, site.linguist)
    _assign_parameter(site, site.other_linguist)

    for user in (site.linguist, site.other_linguist):
        assert site.call("GET", "/api/admin/parameters/P1/by-language", user=user).status_code == 200


def test_user_dashboard_lists_the_assigned_parameters(site):
    _assign_parameter(site, site.linguist)

    dashboard = site.call("GET", "/api/user/dashboard", user=site.linguist).json()

    assert [(p["id"], p["total_languages"], p["completion"]) for p in dashboard["parameters"]] == [("P1", 2, "empty")]
    assert [lang["id"] for lang in dashboard["languages"]] == ["ITA"]


def test_deleting_an_account_removes_its_parameter_assignments(site):
    _assign_parameter(site, site.other_linguist)

    assert site.call("DELETE", f"/api/admin/accounts/{site.other_linguist.id}", user=site.admin).status_code == 200
    assert site.db.query(models.UserParameterAssignment).count() == 0


def test_login_writes_user_id_on_success_and_email_on_failure(site, caplog):
    from rate_limit import limiter
    limiter.reset()
    site.linguist.hashed_password = auth.get_password_hash("right-password")
    site.db.commit()

    with caplog.at_level("INFO", logger="routers.auth"):
        ok = site.call("POST", "/auth/login", json={"email": "ling@test.it", "password": "right-password"})
        wrong = site.call("POST", "/auth/login", json={"email": "ling@test.it", "password": "wrong"})

    assert ok.status_code == 200
    assert wrong.status_code == 400
    assert f"login ok user={site.linguist.id}" in caplog.text
    assert "login failed email='ling@test.it'" in caplog.text
    assert "right-password" not in caplog.text


def test_online_flag_in_accounts_only_for_super_admin(site):
    assert site.call("POST", "/api/presence/online", user=site.linguist).status_code == 200

    as_super = site.call("GET", "/api/admin/accounts", user=site.super_admin).json()
    as_admin = site.call("GET", "/api/admin/accounts", user=site.admin).json()

    online = {a["id"]: a["online"] for a in as_super}
    assert online[site.linguist.id] is True
    assert online[site.other_linguist.id] is False
    assert all("online" not in a for a in as_admin)


def _set_favorites(site, kind, ids, favorite, user):
    return site.call("PATCH", f"/api/me/favorite-{kind}", user=user, json={"ids": ids, "favorite": favorite})


def _favorite_ids(site, user):
    return [lang["id"] for lang in site.call("GET", "/api/me/favorite-languages", user=user).json()]


def test_favorite_languages_are_added_listed_and_removed(site):
    assert _set_favorites(site, "languages", ["ITA"], True, user=site.linguist).status_code == 200
    assert _set_favorites(site, "languages", ["ITA"], True, user=site.linguist).status_code == 200

    assert site.call("GET", "/api/me/favorite-languages", user=site.linguist).json() == [{"id": "ITA", "name_full": "Italian"}]

    assert _set_favorites(site, "languages", ["ITA"], False, user=site.linguist).status_code == 200
    assert _set_favorites(site, "languages", ["ITA"], False, user=site.linguist).status_code == 200
    assert _favorite_ids(site, site.linguist) == []


def test_favorite_languages_belong_to_each_user(site):
    _set_favorites(site, "languages", ["ENG"], True, user=site.admin)
    _set_favorites(site, "languages", ["ITA"], True, user=site.super_admin)

    assert _favorite_ids(site, site.admin) == ["ENG"]
    assert _favorite_ids(site, site.super_admin) == ["ITA"]


def test_favorite_languages_are_sorted_by_id(site):
    site.db.add(models.Language(id="abc", name_full="Abc", position=3, status="draft"))
    site.db.commit()
    for lang_id in ("ITA", "abc", "ENG"):
        _set_favorites(site, "languages", [lang_id], True, user=site.admin)

    assert _favorite_ids(site, site.admin) == ["abc", "ENG", "ITA"]


def test_linguist_cannot_favorite_a_language_of_someone_else(site):
    assert _set_favorites(site, "languages", ["ENG"], True, user=site.linguist).status_code == 403
    assert _set_favorites(site, "languages", ["NOPE"], True, user=site.linguist).status_code == 404
    assert _favorite_ids(site, site.linguist) == []


def test_favorite_of_a_language_no_longer_assigned_is_hidden(site):
    _set_favorites(site, "languages", ["ITA"], True, user=site.linguist)
    site.db.query(models.Language).filter_by(id="ITA").update({"assigned_user_id": site.other_linguist.id})
    site.db.commit()

    assert _favorite_ids(site, site.linguist) == []


def test_deleting_an_account_removes_its_favorite_languages(site):
    _set_favorites(site, "languages", ["ENG"], True, user=site.other_linguist)

    assert site.call("DELETE", f"/api/admin/accounts/{site.other_linguist.id}", user=site.admin).status_code == 200
    assert site.db.query(models.FavoriteLanguage).count() == 0


def _favorite_parameter_ids(site, user):
    return [param["id"] for param in site.call("GET", "/api/me/favorite-parameters", user=user).json()]


def test_favorite_parameters_are_added_listed_and_removed(site):
    _assign_parameter(site, site.linguist)
    assert _set_favorites(site, "parameters", ["P1"], True, user=site.linguist).status_code == 200
    assert _set_favorites(site, "parameters", ["P1"], True, user=site.linguist).status_code == 200

    assert site.call("GET", "/api/me/favorite-parameters", user=site.linguist).json() == [{"id": "P1", "name": "P1"}]

    assert _set_favorites(site, "parameters", ["P1"], False, user=site.linguist).status_code == 200
    assert _set_favorites(site, "parameters", ["P1"], False, user=site.linguist).status_code == 200
    assert _favorite_parameter_ids(site, site.linguist) == []


def test_favorite_parameters_belong_to_each_user_and_are_sorted_by_id(site):
    _add_second_parameter(site)
    for param_id in ("P2", "P1"):
        _set_favorites(site, "parameters", [param_id], True, user=site.admin)
    _set_favorites(site, "parameters", ["P2"], True, user=site.super_admin)

    assert _favorite_parameter_ids(site, site.admin) == ["P1", "P2"]
    assert _favorite_parameter_ids(site, site.super_admin) == ["P2"]


def test_linguist_cannot_favorite_a_parameter_not_assigned(site):
    assert _set_favorites(site, "parameters", ["P1"], True, user=site.linguist).status_code == 403
    assert _set_favorites(site, "parameters", ["NOPE"], True, user=site.linguist).status_code == 404
    assert _favorite_parameter_ids(site, site.linguist) == []


def test_favorite_of_a_parameter_no_longer_assigned_is_hidden(site):
    _assign_parameter(site, site.linguist)
    _set_favorites(site, "parameters", ["P1"], True, user=site.linguist)
    site.db.query(models.UserParameterAssignment).delete()
    site.db.commit()

    assert _favorite_parameter_ids(site, site.linguist) == []


def test_my_parameters_lists_only_accessible_parameters(site):
    _add_second_parameter(site)
    _assign_parameter(site, site.linguist, "P2")

    assert site.call("GET", "/api/me/parameters", user=site.linguist).json() == [{"id": "P2", "name": "P2"}]
    assert [p["id"] for p in site.call("GET", "/api/me/parameters", user=site.admin).json()] == ["P1", "P2"]
    assert site.call("GET", "/api/me/parameters").status_code == 401


def test_deleting_an_account_removes_its_favorite_parameters(site):
    _assign_parameter(site, site.other_linguist)
    _set_favorites(site, "parameters", ["P1"], True, user=site.other_linguist)

    assert site.call("DELETE", f"/api/admin/accounts/{site.other_linguist.id}", user=site.admin).status_code == 200
    assert site.db.query(models.FavoriteParameter).count() == 0


def test_many_favorites_are_added_and_removed_at_once(site):
    _add_second_parameter(site)

    assert _set_favorites(site, "parameters", ["P2", "P1"], True, user=site.admin).status_code == 200
    assert _set_favorites(site, "parameters", ["P1", "P2"], True, user=site.admin).status_code == 200
    assert _favorite_parameter_ids(site, site.admin) == ["P1", "P2"]
    assert _set_favorites(site, "languages", ["ITA", "ENG"], True, user=site.admin).status_code == 200
    assert _favorite_ids(site, site.admin) == ["ENG", "ITA"]

    assert _set_favorites(site, "parameters", ["P1", "P2"], False, user=site.admin).status_code == 200
    assert _set_favorites(site, "languages", ["ENG"], False, user=site.admin).status_code == 200
    assert _favorite_parameter_ids(site, site.admin) == []
    assert _favorite_ids(site, site.admin) == ["ITA"]


def test_adding_many_favorites_is_all_or_nothing(site):
    assert _set_favorites(site, "languages", ["ITA", "ENG"], True, user=site.linguist).status_code == 403
    assert _set_favorites(site, "languages", ["ITA", "NOPE"], True, user=site.linguist).status_code == 404
    assert _favorite_ids(site, site.linguist) == []


def test_favorites_update_requires_login(site):
    assert site.call("PATCH", "/api/me/favorite-languages", json={"ids": ["ITA"], "favorite": True}).status_code == 401
    assert site.call("PATCH", "/api/me/favorite-parameters", json={"ids": ["P1"], "favorite": True}).status_code == 401
