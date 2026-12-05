import asyncio
import logging
import os
import time

from starlette.requests import Request

import app_logging
from app_logging import CappedDailyFileHandler


def _record(message: str) -> logging.LogRecord:
    return logging.LogRecord("test", logging.INFO, __file__, 1, message, None, None)


def _next_day(monkeypatch, handler: CappedDailyFileHandler) -> None:
    after_midnight = handler.rolloverAt + 1
    monkeypatch.setattr(time, "time", lambda: after_midnight)


def _handler(tmp_path, max_bytes: int) -> CappedDailyFileHandler:
    handler = CappedDailyFileHandler(str(tmp_path / "app.log"), max_bytes=max_bytes)
    handler.setFormatter(logging.Formatter(app_logging.LOG_FORMAT))
    return handler


def _read(path) -> str:
    with open(path, encoding="utf-8") as f:
        return f.read()


def test_writes_lines_with_format(tmp_path):
    handler = _handler(tmp_path, max_bytes=10_000)
    handler.emit(_record("login ok user=1"))
    handler.close()

    content = _read(tmp_path / "app.log")
    assert "INFO test: login ok user=1" in content


def test_stops_writing_over_cap_with_one_notice(tmp_path):
    handler = _handler(tmp_path, max_bytes=200)
    for i in range(50):
        handler.emit(_record(f"line {i:03d} " + "x" * 40))
    handler.close()

    content = _read(tmp_path / "app.log")
    assert os.path.getsize(tmp_path / "app.log") < 400
    assert content.count("nothing more is written until midnight") == 1
    assert "line 049" not in content


def test_rollover_reopens_file_and_resets_cap(tmp_path, monkeypatch):
    handler = _handler(tmp_path, max_bytes=200)
    for i in range(20):
        handler.emit(_record(f"day one {i:02d} " + "x" * 40))
    assert handler.capped

    _next_day(monkeypatch, handler)
    handler.emit(_record("day two first line"))
    handler.close()

    assert not handler.capped
    assert "day two first line" in _read(tmp_path / "app.log")
    rotated = [name for name in os.listdir(tmp_path) if name.startswith("app.log.")]
    assert len(rotated) == 1
    assert "day one 00" in _read(tmp_path / rotated[0])


def test_keeps_only_seven_old_files(tmp_path, monkeypatch):
    handler = _handler(tmp_path, max_bytes=10_000)
    for _day in range(10):
        _next_day(monkeypatch, handler)
        handler.emit(_record("line"))
    handler.close()

    rotated = [name for name in os.listdir(tmp_path) if name.startswith("app.log.")]
    assert len(rotated) == app_logging.DAYS_KEPT


def test_unhandled_error_is_logged_with_path(caplog):
    import main

    scope = {"type": "http", "method": "POST", "path": "/api/boom", "headers": [], "query_string": b""}
    try:
        raise RuntimeError("kaboom")
    except RuntimeError as exc:
        error = exc

    with caplog.at_level(logging.ERROR, logger="main"):
        response = asyncio.run(main.log_unhandled_error(Request(scope), error))

    assert response.status_code == 500
    assert response.body == b"Internal Server Error"
    assert "unhandled error on POST /api/boom" in caplog.text
    assert "kaboom" in caplog.text
