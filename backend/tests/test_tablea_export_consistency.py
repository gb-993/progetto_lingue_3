"""Tabella A: con gli stessi filtri, tabella a schermo e download contengono le stesse lingue e righe."""
import asyncio
import csv
import io
import zipfile

import pytest
from openpyxl import load_workbook

import models
from routers import tablea
from routers.tablea import TableAFilterRequest, MantelRequest


def _read_body(resp) -> bytes:
    if hasattr(resp, "body_iterator"):
        async def _drain():
            return b"".join([chunk async for chunk in resp.body_iterator])
        return asyncio.run(_drain())
    return bytes(resp.body)


LANGS = [
    ("AAA", "Rom", "Ita", 45.0, 9.0),
    ("BBB", "Rom", "Ita", 44.0, 11.0),
    ("CCC", "Rom", "Ibe", 40.0, -3.0),
    ("DDD", "Ger", "Wes", 52.0, 13.0),
    ("EEE", "Ger", "Wes", 51.0, 4.0),
]
PARAMS = [("P1", "S1"), ("P2", "S1"), ("P3", "S2"), ("P4", "S1"), ("P5", "S2")]
VALUES = {
    "AAA": "++-+-", "BBB": "+--+0", "CCC": "-+-++",
    "DDD": "--++-", "EEE": "-+++-",
}
ANSWERS = {"AAA": "yes", "BBB": "no", "CCC": "yes", "DDD": "unsure", "EEE": "no"}


@pytest.fixture
def seeded(db_session):
    for position, (lid, top, fam, lat, lon) in enumerate(LANGS):
        db_session.add(models.Language(id=lid, name_full=f"Lang {lid}", position=position,
                                       top_level_family=top, family=fam, latitude=lat, longitude=lon))
    for position, (pid, schema) in enumerate(PARAMS):
        db_session.add(models.ParameterDef(id=pid, position=position, name=f"Param {pid}",
                                           is_active=True, schema=schema))
    db_session.flush()
    for pid, _ in PARAMS:
        db_session.add(models.Question(id=f"{pid}_Q1", parameter_id=pid, text=f"{pid}?", is_active=True))
    db_session.flush()
    for lid, values in VALUES.items():
        for (pid, _), value in zip(PARAMS, values):
            lp = models.LanguageParameter(language_id=lid, parameter_id=pid, value_orig=value)
            db_session.add(lp)
            db_session.flush()
            db_session.add(models.LanguageParameterEval(language_parameter_id=lp.id, value_eval=value))
            db_session.add(models.Answer(language_id=lid, question_id=f"{pid}_Q1", response_text=ANSWERS[lid]))
    db_session.commit()
    return db_session


SCENARIOS = [
    dict(view="params"),
    dict(view="params", f_lang_specific=["AAA", "CCC", "EEE"]),
    dict(view="params", f_p_schema=["S1"]),
    dict(view="params", f_lang_specific=["BBB", "CCC", "DDD"], f_p_schema=["S1"], selected_ids=["P1", "P4"]),
    dict(view="questions", f_lang_specific=["AAA", "BBB", "EEE"], selected_ids=["P2_Q1", "P3_Q1", "P5_Q1"]),
]


def _screen(db, payload):
    data = tablea.get_tablea_matrix(TableAFilterRequest(**payload), db=db, current_user=None)
    lang_ids = [lang["id"] for lang in data["languages"]]
    rows = {row["item"]["id"]: [cell["val"] for cell in row["cells"]] for row in data["rows"]}
    return lang_ids, rows


def _expected_langs(payload):
    wanted = payload.get("f_lang_specific") or [lid for lid, *_ in LANGS]
    return sorted(wanted)


@pytest.mark.parametrize("payload", SCENARIOS)
def test_screen_matches_filters(seeded, payload):
    lang_ids, rows = _screen(seeded, payload)
    assert lang_ids == _expected_langs(payload)
    if payload.get("selected_ids"):
        assert sorted(rows) == sorted(payload["selected_ids"])
    if payload.get("f_p_schema"):
        schema_of = dict(PARAMS)
        assert all(schema_of[pid] in payload["f_p_schema"] for pid in rows)


@pytest.mark.parametrize("payload", SCENARIOS)
def test_xlsx_matches_screen(seeded, payload):
    lang_ids, rows = _screen(seeded, payload)
    resp = tablea.export_tablea_xlsx(TableAFilterRequest(**payload), db=seeded, current_user=None)
    sheet = load_workbook(io.BytesIO(_read_body(resp))).active
    fixed = 2 if payload["view"] == "questions" else 3
    header = [cell.value for cell in sheet[1]]
    assert header[fixed:] == lang_ids
    file_rows = {}
    for row in sheet.iter_rows(min_row=2, values_only=True):
        if row[0] in rows:
            file_rows[row[0]] = [value or "" for value in row[fixed:fixed + len(lang_ids)]]
    assert file_rows == rows


@pytest.mark.parametrize("payload", SCENARIOS)
def test_csv_matches_screen(seeded, payload):
    lang_ids, rows = _screen(seeded, payload)
    resp = tablea.export_tablea_csv(TableAFilterRequest(**payload), db=seeded, current_user=None)
    text = _read_body(resp).decode()
    lines = [line for line in text.splitlines() if line and not line.startswith("#")]
    table = list(csv.reader(lines))
    assert table[0][1:] == list(rows)
    assert [line[0] for line in table[1:]] == lang_ids
    for lang_index, line in enumerate(table[1:]):
        assert line[1:] == [rows[rid][lang_index] for rid in rows]


def _tsv_ids(text):
    lines = [line for line in text.splitlines() if line and not line.startswith("#")]
    return lines[0].split("\t")[1:]


@pytest.mark.parametrize("payload", SCENARIOS)
def test_distances_use_screen_languages_and_rows(seeded, payload, monkeypatch):
    lang_ids, rows = _screen(seeded, payload)
    seen = {}
    original = tablea._get_symbol_data

    def spy(db, filters):
        langs, symbol_rows = original(db, filters)
        seen["langs"] = [lang.id for lang in langs]
        seen["rows"] = [row["id"] for row in symbol_rows]
        return langs, symbol_rows

    monkeypatch.setattr(tablea, "_get_symbol_data", spy)
    resp = tablea.export_distances_txt(TableAFilterRequest(**payload), db=seeded, current_user=None)
    with zipfile.ZipFile(io.BytesIO(_read_body(resp))) as archive:
        for name in ("hamming.txt", "jaccard[+].txt"):
            assert _tsv_ids(archive.read(name).decode()) == lang_ids
    assert seen == {"langs": lang_ids, "rows": list(rows)}


@pytest.mark.parametrize("payload", SCENARIOS)
def test_geo_and_mantel_use_screen_languages(seeded, payload):
    lang_ids, _ = _screen(seeded, payload)
    resp = tablea.export_geo_distances_zip(TableAFilterRequest(**payload), db=seeded, current_user=None)
    with zipfile.ZipFile(io.BytesIO(_read_body(resp))) as archive:
        assert _tsv_ids(archive.read("gcd_km.txt").decode()) == lang_ids
    resp = tablea.export_mantel_zip(MantelRequest(**payload), db=seeded, current_user=None, _slot=None)
    with zipfile.ZipFile(io.BytesIO(_read_body(resp))) as archive:
        for name in ("gcd.txt", "hamming.txt", "jaccard[+].txt"):
            assert _tsv_ids(archive.read(name).decode()) == lang_ids


@pytest.mark.parametrize("payload", SCENARIOS)
def test_dendrogram_pca_cluster_map_read_screen_data(seeded, payload, monkeypatch):
    lang_ids, rows = _screen(seeded, payload)
    calls = []
    original = tablea._get_symbol_data

    def spy(db, filters):
        langs, symbol_rows = original(db, filters)
        calls.append(([lang.id for lang in langs], [row["id"] for row in symbol_rows]))
        return langs, symbol_rows

    monkeypatch.setattr(tablea, "_get_symbol_data", spy)
    tablea.export_dendrograms_png(TableAFilterRequest(**payload), db=seeded, current_user=None, _slot=None)
    tablea.export_cluster_map_html(tablea.ClusterMapRequest(**payload, threshold_coeff=0.5), db=seeded, current_user=None, _slot=None)
    try:
        tablea.export_pca_png(TableAFilterRequest(**payload), db=seeded, current_user=None, _slot=None)
    except Exception as exc:
        assert getattr(exc, "status_code", None) == 400
    assert calls and all(call == (lang_ids, list(rows)) for call in calls)
