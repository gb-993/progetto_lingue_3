"""What's New a pagine: formato, pubblicazione e pulizia delle immagini."""
import io
import json

import pytest
from fastapi import HTTPException, UploadFile

import models
from routers.whats_new import (
    SlideIn,
    WhatsNewUpdate,
    get_whats_new,
    get_whats_new_image,
    update_whats_new,
    upload_whats_new_image,
)
from services.whats_new_slides import (
    MAX_IMAGE_BYTES,
    WHATS_NEW_KEY,
    delete_images_not_in_current_message,
    parse_slides,
)

PNG = b"\x89PNG\r\n\x1a\n" + b"\x00" * 32


def _user(db, email, role):
    user = models.User(email=email, hashed_password="x", role=role)
    db.add(user)
    db.commit()
    return user


def _image(db, data=PNG):
    image = models.WhatsNewImage(data=data, mime_type="image/png", size_bytes=len(data))
    db.add(image)
    db.commit()
    return image.id


def _publish(db, admin, slides, audience=None):
    return update_whats_new(
        data=WhatsNewUpdate(slides=[SlideIn(**s) for s in slides], audience=audience),
        db=db,
        current_user=admin,
    )


def _image_ids(db):
    return {r[0] for r in db.query(models.WhatsNewImage.id).all()}


def test_parse_legacy_html_becomes_one_slide():
    assert parse_slides("<p>Hello</p>") == [{"title": "", "html": "<p>Hello</p>", "image_id": None, "admins_only": False}]
    assert parse_slides("") == []


def test_parse_ignores_bad_image_ids():
    content = json.dumps({"slides": [
        {"title": "A", "html": "", "image_id": "3"},
        {"title": "B", "html": "", "image_id": True},
        {"title": "C", "html": "", "image_id": 7},
    ]})
    assert [s["image_id"] for s in parse_slides(content)] == [None, None, 7]


def test_publish_and_read_back(db_session):
    admin = _user(db_session, "admin@x", "admin")
    linguist = _user(db_session, "user@x", "user")
    image_id = _image(db_session)

    _publish(db_session, admin, [
        {"title": "First", "html": "<p>One</p>", "image_id": image_id},
        {"title": "", "html": "<p>Two</p>"},
    ])

    res = get_whats_new(db=db_session, current_user=linguist)
    assert res["should_show"] is True
    assert [s["title"] for s in res["slides"]] == ["First", ""]
    assert res["slides"][0]["image_id"] == image_id


def test_legacy_content_is_still_shown(db_session):
    linguist = _user(db_session, "user@x", "user")
    db_session.add(models.SiteContent(key=WHATS_NEW_KEY, content="<p>Old message</p>"))
    db_session.commit()

    res = get_whats_new(db=db_session, current_user=linguist)
    assert res["should_show"] is True
    assert res["slides"] == [{"title": "", "html": "<p>Old message</p>", "image_id": None, "admins_only": False}]


def test_publish_deletes_images_no_longer_used(db_session):
    admin = _user(db_session, "admin@x", "admin")
    kept = _image(db_session)
    dropped = _image(db_session)
    _publish(db_session, admin, [
        {"title": "A", "image_id": kept},
        {"title": "B", "image_id": dropped},
    ])

    _publish(db_session, admin, [{"title": "A", "image_id": kept}])

    assert _image_ids(db_session) == {kept}


def test_publishing_empty_removes_message_and_images(db_session):
    admin = _user(db_session, "admin@x", "admin")
    linguist = _user(db_session, "user@x", "user")
    image_id = _image(db_session)
    _publish(db_session, admin, [{"title": "A", "image_id": image_id}])

    _publish(db_session, admin, [{"title": "  ", "html": "<p>&nbsp;</p>"}])

    res = get_whats_new(db=db_session, current_user=linguist)
    assert res["should_show"] is False
    assert res["slides"] == []
    assert _image_ids(db_session) == set()


def test_empty_slide_among_others_is_rejected(db_session):
    admin = _user(db_session, "admin@x", "admin")
    with pytest.raises(HTTPException) as exc:
        _publish(db_session, admin, [{"title": "A"}, {"title": "", "html": "<p></p>"}])
    assert exc.value.status_code == 400
    assert "Slide 2" in exc.value.detail


def test_missing_image_is_rejected(db_session):
    admin = _user(db_session, "admin@x", "admin")
    with pytest.raises(HTTPException) as exc:
        _publish(db_session, admin, [{"title": "A", "image_id": 999}])
    assert exc.value.status_code == 400


def test_image_served_only_while_in_visible_message(db_session):
    admin = _user(db_session, "admin@x", "admin")
    linguist = _user(db_session, "user@x", "user")
    used = _image(db_session)
    _publish(db_session, admin, [{"title": "A", "image_id": used}])

    res = get_whats_new_image(image_id=used, db=db_session, current_user=linguist)
    assert res.body == PNG
    assert res.media_type == "image/png"

    _publish(db_session, admin, [{"title": "A", "image_id": used}], audience="admins")
    with pytest.raises(HTTPException) as exc:
        get_whats_new_image(image_id=used, db=db_session, current_user=linguist)
    assert exc.value.status_code == 404
    assert get_whats_new_image(image_id=used, db=db_session, current_user=admin).body == PNG


def test_unused_image_is_not_served(db_session):
    admin = _user(db_session, "admin@x", "admin")
    loose = _image(db_session)
    with pytest.raises(HTTPException) as exc:
        get_whats_new_image(image_id=loose, db=db_session, current_user=admin)
    assert exc.value.status_code == 404


def test_upload_checks_type_and_size(db_session):
    admin = _user(db_session, "admin@x", "admin")

    res = upload_whats_new_image(file=UploadFile(io.BytesIO(PNG), filename="a.png"), db=db_session, current_user=admin)
    stored = db_session.get(models.WhatsNewImage, res["id"])
    assert stored.mime_type == "image/png"

    with pytest.raises(HTTPException) as exc:
        upload_whats_new_image(file=UploadFile(io.BytesIO(b"<svg></svg>"), filename="a.png"), db=db_session, current_user=admin)
    assert exc.value.status_code == 400

    too_big = PNG + b"\x00" * MAX_IMAGE_BYTES
    with pytest.raises(HTTPException) as exc:
        upload_whats_new_image(file=UploadFile(io.BytesIO(too_big), filename="a.png"), db=db_session, current_user=admin)
    assert exc.value.status_code == 413


def test_cleanup_after_restore_keeps_only_current_images(db_session):
    admin = _user(db_session, "admin@x", "admin")
    used = _image(db_session)
    _publish(db_session, admin, [{"title": "A", "image_id": used}])
    leftover = _image(db_session)

    delete_images_not_in_current_message(db_session)
    db_session.commit()

    assert _image_ids(db_session) == {used}
    assert leftover not in _image_ids(db_session)


def test_admins_only_slides_are_skipped_for_other_users(db_session):
    admin = _user(db_session, "admin@x", "admin")
    linguist = _user(db_session, "user@x", "user")

    _publish(db_session, admin, [
        {"title": "For everyone"},
        {"title": "For admins", "admins_only": True},
    ])

    assert [s["title"] for s in get_whats_new(db=db_session, current_user=linguist)["slides"]] == ["For everyone"]
    admin_view = get_whats_new(db=db_session, current_user=admin)["slides"]
    assert [(s["title"], s["admins_only"]) for s in admin_view] == [("For everyone", False), ("For admins", True)]


def test_only_admins_only_slides_means_no_popup_for_other_users(db_session):
    admin = _user(db_session, "admin@x", "admin")
    linguist = _user(db_session, "user@x", "user")

    _publish(db_session, admin, [{"title": "For admins", "admins_only": True}])

    res = get_whats_new(db=db_session, current_user=linguist)
    assert res["slides"] == []
    assert res["should_show"] is False
    assert get_whats_new(db=db_session, current_user=admin)["should_show"] is True


def test_screenshot_of_an_admins_only_slide_is_hidden_from_other_users(db_session):
    admin = _user(db_session, "admin@x", "admin")
    linguist = _user(db_session, "user@x", "user")
    shared = _image(db_session)
    private = _image(db_session)

    _publish(db_session, admin, [
        {"title": "A", "image_id": shared},
        {"title": "B", "image_id": private, "admins_only": True},
    ])

    assert get_whats_new_image(image_id=shared, db=db_session, current_user=linguist).body == PNG
    with pytest.raises(HTTPException) as exc:
        get_whats_new_image(image_id=private, db=db_session, current_user=linguist)
    assert exc.value.status_code == 404
    assert get_whats_new_image(image_id=private, db=db_session, current_user=admin).body == PNG


def test_admins_only_must_be_exactly_true_in_stored_content(db_session):
    content = json.dumps({"slides": [
        {"title": "A", "admins_only": "yes"},
        {"title": "B", "admins_only": 1},
        {"title": "C", "admins_only": True},
    ]})

    assert [s["admins_only"] for s in parse_slides(content)] == [False, False, True]
