"""Backup full → ripristino: tornano anche disattivati, esempi su più righe, testi con "=", tassonomia e stati."""
import io
import json
from datetime import datetime

import pytest
from openpyxl import Workbook, load_workbook
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

import models
from services import excel_safety
from services.backup_restore import restore_backup_bundle
from services.excel_export import (
    ANSWER_STATE_HEADERS,
    LANGUAGE_STATE_HEADERS,
    MODIFIED_QUESTION_MARKS_HEADERS,
    PARAMETER_STATE_HEADERS,
    _wb_to_bytes,
    build_backup_zip_bytes,
    build_full_backup_zip_bytes,
    build_language_workbook,
    build_state_workbook,
    build_taxonomy_workbook,
)
from services.excel_import import import_excel

excel_safety.install()

FIXED = datetime(2026, 1, 2, 3, 4, 5)
SUBMITTED = datetime(2026, 2, 3, 4, 5, 6)
MARKED = datetime(2026, 3, 4, 5, 6, 7)


@pytest.fixture
def target_session():
    engine = create_engine("sqlite:///:memory:")
    models.Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine, autoflush=False, autocommit=False)()
    session.add(models.User(id=1, email="alice@test.it", hashed_password="x", role="admin"))
    session.commit()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def _seed(db):
    db.add(models.User(id=1, email="alice@test.it", hashed_password="x", name="Alice", role="admin"))

    top = models.TopFamily(name="Indo-European", position=2)
    db.add(top)
    db.flush()
    family = models.Family(name="Romance", position=3, top_family_id=top.id)
    db.add(family)
    db.flush()
    group = models.Group(name="Italo-Romance", position=4, family_id=family.id)
    db.add(group)
    db.flush()
    db.add_all([
        models.ParamSchema(label="Spread"),
        models.ParamType(label="Subsetting"),
        models.ParamLevelOfComparison(label="Crisma et al (2025)"),
    ])

    db.add(models.Language(
        id="ITA", name_full="Italiano", position=2,
        top_level_family="Indo-European", family="Romance", grp="Italo-Romance",
        top_family_id=top.id, family_id=family.id, group_id=group.id,
        status="submitted", completion_override="complete", rejection_note="please fix",
        submitted_at=SUBMITTED, reviewed_at=SUBMITTED, updated_at=FIXED,
    ))
    db.add(models.Language(
        id="FRA", name_full="Français", position=1, top_level_family="Indo-European",
        updated_at=FIXED,
    ))

    db.add(models.ParameterDef(id="FGM", position=1, name="Active", is_active=True))
    db.add(models.ParameterDef(
        id="OLD", position=2, name="Retired", is_active=False,
        admin_remarks="remark kept only in DB", needs_work=["questions"],
    ))
    db.add_all([
        models.Question(id="FGM_01", parameter_id="FGM", text="Q1?", is_active=True),
        models.Question(id="FGM_02", parameter_id="FGM", text="Q2?", is_active=True),
        models.Question(id="FGM_03", parameter_id="FGM", text="Q3?", is_active=False),
        models.Question(id="OLD_01", parameter_id="OLD", text="Old?", is_active=True),
    ])
    db.add(models.Motivation(code="MOT_X", label="Not applicable"))
    db.flush()

    multiline = models.Answer(
        language_id="ITA", question_id="FGM_01", response_text="yes",
        comments="=see the note", status="approved", updated_at=FIXED,
    )
    comment_only = models.Answer(
        language_id="ITA", question_id="FGM_02", response_text=None,
        comments="only a comment", updated_at=FIXED,
    )
    inactive_question = models.Answer(
        language_id="ITA", question_id="FGM_03", response_text="no",
        comments="inactive question", updated_at=FIXED,
    )
    inactive_parameter = models.Answer(
        language_id="ITA", question_id="OLD_01", response_text="yes",
        comments="inactive parameter", updated_at=FIXED,
    )
    db.add_all([multiline, comment_only, inactive_question, inactive_parameter])
    db.flush()
    db.add_all([
        models.Example(answer_id=multiline.id, number="3", textarea="first line\nsecond line",
                       gloss="g-one\ng-two", translation="t1"),
        models.Example(answer_id=multiline.id, number="5", textarea="  padded  ",
                       gloss="=3SG clitic", translation="t2", is_test=True),
        models.Example(answer_id=inactive_parameter.id, number="1", textarea="old example"),
    ])
    db.add_all([
        models.LanguageParameterStatus(language_id="ITA", parameter_id="FGM", admin_note="note fgm"),
        models.LanguageParameterStatus(language_id="ITA", parameter_id="OLD", admin_note="note old",
                                       needs_review=True),
        models.LanguageParameterStatus(language_id="FRA", parameter_id="FGM", admin_note="note without answers"),
        models.ModifiedQuestionMark(language_id="ITA", question_id="FGM_01", created_at=MARKED),
    ])
    db.commit()
    return db.get(models.User, 1)


def _fingerprint(db):
    names = {
        model: {entity.id: entity.name for entity in db.query(model).all()}
        for model in (models.TopFamily, models.Family, models.Group)
    }
    answers = {}
    for answer in db.query(models.Answer).all():
        answers[(answer.language_id, answer.question_id)] = {
            "response": answer.response_text,
            "comments": answer.comments,
            "status": answer.status,
            "updated_at": answer.updated_at,
            "examples": sorted(
                (e.number, e.textarea, e.transliteration, e.gloss, e.translation, e.reference, e.is_test)
                for e in answer.examples
            ),
        }
    return {
        "languages": {
            lang.id: (
                lang.position,
                names[models.TopFamily].get(lang.top_family_id),
                names[models.Family].get(lang.family_id),
                names[models.Group].get(lang.group_id),
                lang.completion_override, lang.rejection_note,
                lang.submitted_at, lang.reviewed_at, lang.updated_at,
            )
            for lang in db.query(models.Language).all()
        },
        "taxonomy": sorted(
            [(t.name, t.position, None) for t in db.query(models.TopFamily).all()]
            + [(f.name, f.position, names[models.TopFamily].get(f.top_family_id)) for f in db.query(models.Family).all()]
            + [(g.name, g.position, names[models.Family].get(g.family_id)) for g in db.query(models.Group).all()]
        ),
        "lists": sorted(
            [("schema", i.label) for i in db.query(models.ParamSchema).all()]
            + [("type", i.label) for i in db.query(models.ParamType).all()]
            + [("level", i.label) for i in db.query(models.ParamLevelOfComparison).all()]
        ),
        "parameters": {
            p.id: (p.is_active, p.admin_remarks or "", p.needs_work or [])
            for p in db.query(models.ParameterDef).all()
        },
        "answers": answers,
        "statuses": {
            (s.language_id, s.parameter_id): (s.admin_note, s.needs_review)
            for s in db.query(models.LanguageParameterStatus).all()
        },
        "marks": {
            (m.language_id, m.question_id): m.created_at
            for m in db.query(models.ModifiedQuestionMark).all()
        },
    }


def _full_bundle(db):
    return build_full_backup_zip_bytes(db, db.query(models.Language).all())


def _blocking_errors(report):
    return [e for e in report.errors if not str(e.get("_file", "")).startswith("recompute/")]


def test_full_backup_restores_everything_into_new_database(db_session, target_session):
    _seed(db_session)
    expected = _fingerprint(db_session)

    report = restore_backup_bundle(target_session, _full_bundle(db_session), 1, wipe=True)

    assert _blocking_errors(report) == []
    assert _fingerprint(target_session) == expected


def test_full_backup_wipe_restore_on_same_database(db_session):
    user = _seed(db_session)
    expected = _fingerprint(db_session)

    report = restore_backup_bundle(db_session, _full_bundle(db_session), user.id, wipe=True)

    assert _blocking_errors(report) == []
    assert _fingerprint(db_session) == expected


def test_full_backup_restore_without_wipe_twice_changes_nothing(db_session):
    user = _seed(db_session)
    expected = _fingerprint(db_session)
    bundle = _full_bundle(db_session)

    for _ in range(2):
        report = restore_backup_bundle(db_session, bundle, user.id, wipe=False)
        assert _blocking_errors(report) == []
        assert _fingerprint(db_session) == expected
    assert db_session.query(models.ModifiedQuestionMark).count() == 1


def test_examples_with_line_breaks_keep_alignment_and_numbers(db_session, target_session):
    _seed(db_session)

    restore_backup_bundle(target_session, _full_bundle(db_session), 1, wipe=True)

    answer = target_session.query(models.Answer).filter_by(language_id="ITA", question_id="FGM_01").one()
    examples = sorted(answer.examples, key=lambda e: e.number)
    assert [(e.number, e.textarea, e.gloss, e.translation) for e in examples] == [
        ("3", "first line\nsecond line", "g-one\ng-two", "t1"),
        ("5", "  padded  ", "=3SG clitic", "t2"),
    ]
    assert [e.is_test for e in examples] == [False, True]


def test_inactive_and_comment_only_answers_survive_restore(db_session, target_session):
    _seed(db_session)

    restore_backup_bundle(target_session, _full_bundle(db_session), 1, wipe=True)

    by_question = {
        a.question_id: a for a in target_session.query(models.Answer).filter_by(language_id="ITA").all()
    }
    assert by_question["FGM_02"].response_text is None
    assert by_question["FGM_02"].comments == "only a comment"
    assert by_question["FGM_03"].comments == "inactive question"
    assert by_question["OLD_01"].comments == "inactive parameter"
    assert [e.textarea for e in by_question["OLD_01"].examples] == ["old example"]
    notes = {
        (s.language_id, s.parameter_id): s.admin_note
        for s in target_session.query(models.LanguageParameterStatus).all()
    }
    assert notes[("ITA", "OLD")] == "note old"
    assert notes[("FRA", "FGM")] == "note without answers"


def test_base_bundle_restore_keeps_answers_of_inactive_questions(db_session):
    user = _seed(db_session)
    base_bundle = build_backup_zip_bytes(db_session, db_session.query(models.Language).all())

    restore_backup_bundle(db_session, base_bundle, user.id, wipe=False)

    questions = {a.question_id for a in db_session.query(models.Answer).filter_by(language_id="ITA").all()}
    assert {"FGM_03", "OLD_01"} <= questions
    note = db_session.query(models.LanguageParameterStatus).filter_by(language_id="ITA", parameter_id="OLD").one()
    assert note.admin_note == "note old"


def test_single_language_export_still_lists_only_active_questions(db_session):
    _seed(db_session)
    lang = db_session.get(models.Language, "ITA")

    wb = load_workbook(io.BytesIO(_wb_to_bytes(build_language_workbook(db_session, lang, is_admin=True))))

    question_ids = {row[2] for row in wb["Database_model"].iter_rows(min_row=2, values_only=True)}
    assert question_ids == {"FGM_01", "FGM_02"}


def test_emergency_import_ignores_examples_sheet(db_session):
    _seed(db_session)
    lang = db_session.get(models.Language, "ITA")
    wb = build_language_workbook(db_session, lang, is_admin=True)
    wb["Examples"].append(["ITA", "FGM_02", "9", "stale row", "", "", "", "", ""])

    report = import_excel(db_session, _wb_to_bytes(wb), 1)
    db_session.commit()

    assert report.errors == []
    assert db_session.query(models.Example).filter_by(textarea="stale row").count() == 0


def test_text_starting_with_equals_is_written_as_text():
    normal = Workbook()
    normal.active.append(["=see the note", "=3SG"])
    streamed = Workbook(write_only=True)
    sheet = streamed.create_sheet("S")
    sheet.append(["=see the note", "=3SG"])

    for wb in (normal, streamed):
        reloaded = load_workbook(io.BytesIO(_wb_to_bytes(wb)), data_only=True)
        values = list(reloaded.worksheets[0].iter_rows(values_only=True))[0]
        assert values == ("=see the note", "=3SG")


def test_state_and_taxonomy_workbooks_layout(db_session):
    _seed(db_session)

    taxonomy = load_workbook(io.BytesIO(_wb_to_bytes(build_taxonomy_workbook(db_session))))
    state = load_workbook(io.BytesIO(_wb_to_bytes(build_state_workbook(db_session))))

    assert taxonomy.sheetnames == [
        "TopFamilies", "Families", "Groups", "ParameterSchemas", "ParameterTypes", "ParameterLevels",
    ]
    assert list(taxonomy["Groups"].iter_rows(values_only=True))[1] == ("Italo-Romance", 4, "Romance")
    assert state.sheetnames == ["LanguageState", "ParameterState", "ModifiedQuestionMarks", "AnswerState"]
    assert [c.value for c in state["LanguageState"][1]] == LANGUAGE_STATE_HEADERS
    assert [c.value for c in state["ParameterState"][1]] == PARAMETER_STATE_HEADERS
    assert [c.value for c in state["ModifiedQuestionMarks"][1]] == MODIFIED_QUESTION_MARKS_HEADERS
    assert [c.value for c in state["AnswerState"][1]] == ANSWER_STATE_HEADERS
    old_row = [r for r in state["ParameterState"].iter_rows(min_row=2, values_only=True) if r[0] == "OLD"][0]
    assert json.loads(old_row[2]) == ["questions"]
    assert state["AnswerState"].max_row == 1 + db_session.query(models.Answer).count()


def test_restore_reports_taxonomy_and_state_files(db_session, target_session):
    _seed(db_session)

    report = restore_backup_bundle(target_session, _full_bundle(db_session), 1, wipe=True)

    assert "extras/taxonomy.xlsx" in report.files_processed
    assert "extras/state.xlsx" in report.files_processed
    assert report.by_file["extras/state.xlsx"]["AnswerState"] == {"applied": 4, "skipped_rows": 0}
    assert report.by_file["extras/state.xlsx"]["ModifiedQuestionMarks"]["inserted"] == 1
