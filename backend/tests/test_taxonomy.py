import pytest
from fastapi import HTTPException
from pydantic import ValidationError

import models
from routers import taxonomy as tx
from routers.languages import LanguageBase, update_admin_language


def _admin(db) -> models.User:
    u = models.User(id=1, email="a@b.it", hashed_password="x", name="Ad", surname="Min", role="admin")
    db.add(u)
    db.commit()
    return u


def _seed(db):
    t1 = models.TopFamily(name="T1", position=0)
    t2 = models.TopFamily(name="T2", position=1)
    db.add_all([t1, t2])
    db.flush()
    f1 = models.Family(name="F1", top_family_id=t1.id, position=0)
    f2 = models.Family(name="F2", top_family_id=t2.id, position=1)
    db.add_all([f1, f2])
    db.flush()
    g1 = models.Group(name="G1", family_id=f1.id, position=0)
    g2 = models.Group(name="G2", family_id=f2.id, position=1)
    db.add_all([g1, g2])
    db.flush()
    lang = models.Language(
        id="L1", name_full="Lang 1", position=1,
        top_level_family="T1", family="F1", grp="G1",
        top_family_id=t1.id, family_id=f1.id, group_id=g1.id,
    )
    db.add(lang)
    db.commit()
    return t1, t2, f1, f2, g1, g2, lang


def _labels(lang):
    return (lang.top_level_family, lang.family, lang.grp)


def _ids(lang):
    return (lang.top_family_id, lang.family_id, lang.group_id)


def _language_versions(db, lang_id="L1"):
    return db.query(models.EntityVersion).filter_by(entity_type="language", entity_id=lang_id).all()


def _form_payload(lang, top, fam, grp):
    def same(a, b):
        return (a or None) == (b or None)
    return LanguageBase(
        id=lang.id, name_full=lang.name_full, position=lang.position,
        top_level_family=lang.top_level_family if same(top, lang.top_family_id) else "",
        family=lang.family if same(fam, lang.family_id) else "",
        grp=lang.grp if same(grp, lang.group_id) else "",
        top_family_id=top, family_id=fam, group_id=grp,
    )


def test_form_change_family_moves_language(db_session):
    user = _admin(db_session)
    t1, t2, f1, f2, g1, g2, lang = _seed(db_session)
    out = update_admin_language("L1", _form_payload(lang, t2.id, f2.id, None), db=db_session, current_user=user)
    assert _labels(out) == ("T2", "F2", "")


def test_form_clear_group_and_everything(db_session):
    user = _admin(db_session)
    t1, t2, f1, f2, g1, g2, lang = _seed(db_session)
    out = update_admin_language("L1", _form_payload(lang, t1.id, f1.id, None), db=db_session, current_user=user)
    assert _labels(out) == ("T1", "F1", "")
    out = update_admin_language("L1", _form_payload(out, None, None, None), db=db_session, current_user=user)
    assert _labels(out) == ("", "", "")
    assert _ids(out) == (None, None, None)


def test_form_keeps_name_not_in_taxonomy(db_session):
    user = _admin(db_session)
    t1, t2, *_ = _seed(db_session)
    lang = models.Language(id="L2", name_full="L2", position=2, top_level_family="T1", family="New", top_family_id=t1.id)
    db_session.add(lang)
    db_session.commit()
    out = update_admin_language("L2", _form_payload(lang, t2.id, None, None), db=db_session, current_user=user)
    assert _labels(out) == ("T2", "New", "")


def test_move_family_updates_languages_and_history(db_session):
    user = _admin(db_session)
    t1, t2, f1, f2, g1, g2, lang = _seed(db_session)
    tx.update_family(f1.id, tx.FamilyUpdate(set_top_family=True, top_family_id=t2.id), db=db_session, current_user=user)
    db_session.refresh(lang)
    assert _labels(lang) == ("T2", "F1", "G1")
    assert lang.top_family_id == t2.id
    versions = _language_versions(db_session)
    assert len(versions) == 1
    assert versions[0].note == "Taxonomy: subfamily 'F1' moved under 'T2'"

    tree = tx.get_tree(db=db_session, current_user=user)
    counts = {t["name"]: (len(t["families"]), t["language_count"]) for t in tree["top_families"]}
    assert counts == {"T1": (0, 0), "T2": (2, 1)}
    tx.delete_top_family(t1.id, db=db_session, current_user=user)


def test_move_family_to_unassigned_clears_top(db_session):
    user = _admin(db_session)
    t1, t2, f1, f2, g1, g2, lang = _seed(db_session)
    tx.update_family(f1.id, tx.FamilyUpdate(set_top_family=True, top_family_id=None), db=db_session, current_user=user)
    db_session.refresh(lang)
    assert _labels(lang) == ("", "F1", "G1")
    assert lang.top_family_id is None
    assert _language_versions(db_session)[0].note == "Taxonomy: subfamily 'F1' moved to Unassigned"


def test_move_group_updates_family_and_top(db_session):
    user = _admin(db_session)
    t1, t2, f1, f2, g1, g2, lang = _seed(db_session)
    tx.update_group(g1.id, tx.GroupUpdate(set_family=True, family_id=f2.id), db=db_session, current_user=user)
    db_session.refresh(lang)
    assert _labels(lang) == ("T2", "F2", "G1")
    assert _ids(lang) == (t2.id, f2.id, g1.id)


def test_move_group_to_unassigned_clears_family_and_top(db_session):
    user = _admin(db_session)
    t1, t2, f1, f2, g1, g2, lang = _seed(db_session)
    tx.update_group(g1.id, tx.GroupUpdate(set_family=True, family_id=None), db=db_session, current_user=user)
    db_session.refresh(lang)
    assert _labels(lang) == ("", "", "G1")


def test_edit_with_same_parent_is_not_a_move(db_session):
    user = _admin(db_session)
    t1, t2, f1, f2, g1, g2, lang = _seed(db_session)
    tx.update_family(f1.id, tx.FamilyUpdate(name="F1", set_top_family=True, top_family_id=t1.id), db=db_session, current_user=user)
    db_session.refresh(lang)
    assert _labels(lang) == ("T1", "F1", "G1")
    assert _language_versions(db_session) == []


def test_rename_and_move_together(db_session):
    user = _admin(db_session)
    t1, t2, f1, f2, g1, g2, lang = _seed(db_session)
    tx.update_family(f1.id, tx.FamilyUpdate(name="F1b", set_top_family=True, top_family_id=t2.id), db=db_session, current_user=user)
    db_session.refresh(lang)
    assert _labels(lang) == ("T2", "F1b", "G1")
    assert _language_versions(db_session)[0].note == "Taxonomy: subfamily 'F1' renamed to 'F1b' and moved under 'T2'"


def test_rename_records_language_history(db_session):
    user = _admin(db_session)
    t1, *_rest, lang = _seed(db_session)
    tx.update_top_family(t1.id, tx.TopFamilyUpdate(name="T1-new"), db=db_session, current_user=user)
    db_session.refresh(lang)
    assert lang.top_level_family == "T1-new"
    assert _language_versions(db_session)[0].note == "Taxonomy: top-family 'T1' renamed to 'T1-new'"


def test_create_links_languages_with_that_name(db_session):
    user = _admin(db_session)
    t1 = models.TopFamily(name="T1", position=0)
    db_session.add(t1)
    db_session.flush()
    lang = models.Language(id="L9", name_full="L9", position=1, family="Romance")
    db_session.add(lang)
    db_session.commit()
    out = tx.create_family(tx.FamilyCreate(name="Romance", top_family_id=t1.id), db=db_session, current_user=user)
    db_session.refresh(lang)
    assert lang.family_id == out["id"]
    assert _labels(lang) == ("T1", "Romance", "")
    assert tx.get_tree(db=db_session, current_user=user)["unnormalized"]["families"] == []


def test_create_without_label_change_leaves_no_history(db_session):
    user = _admin(db_session)
    lang = models.Language(id="L9", name_full="L9", position=1, top_level_family="Uralic")
    db_session.add(lang)
    db_session.commit()
    out = tx.create_top_family(tx.TopFamilyCreate(name="Uralic"), db=db_session, current_user=user)
    db_session.refresh(lang)
    assert lang.top_family_id == out["id"]
    assert _language_versions(db_session, "L9") == []


@pytest.mark.parametrize("name", ["", "   "])
def test_blank_names_rejected(name):
    with pytest.raises(ValidationError):
        tx.GroupCreate(name=name)
    with pytest.raises(ValidationError):
        tx.TopFamilyUpdate(name=name)


def test_names_are_trimmed(db_session):
    user = _admin(db_session)
    out = tx.create_group(tx.GroupCreate(name="  Northern  "), db=db_session, current_user=user)
    assert out["name"] == "Northern"


def test_case_only_duplicate_rejected(db_session):
    user = _admin(db_session)
    tx.create_family(tx.FamilyCreate(name="Romance"), db=db_session, current_user=user)
    with pytest.raises(HTTPException) as exc:
        tx.create_family(tx.FamilyCreate(name="romance"), db=db_session, current_user=user)
    assert exc.value.detail == "Subfamily 'Romance' already exists."


def test_case_only_rename_of_same_entry_allowed(db_session):
    user = _admin(db_session)
    out = tx.create_family(tx.FamilyCreate(name="romance"), db=db_session, current_user=user)
    renamed = tx.update_family(out["id"], tx.FamilyUpdate(name="Romance"), db=db_session, current_user=user)
    assert renamed["name"] == "Romance"


def test_tree_lists_languages_at_every_level(db_session):
    user = _admin(db_session)
    _seed(db_session)
    tree = tx.get_tree(db=db_session, current_user=user)
    t1 = next(t for t in tree["top_families"] if t["name"] == "T1")
    f1 = next(f for f in t1["families"] if f["name"] == "F1")
    g1 = next(g for g in f1["groups"] if g["name"] == "G1")
    for node in (t1, f1, g1):
        assert [lang["id"] for lang in node["languages"]] == ["L1"]
        assert node["language_count"] == 1
