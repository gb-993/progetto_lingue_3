
from __future__ import annotations
import logging
from typing import List
from datetime import datetime
from time_utils import utc_now
import io

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, UploadFile, File
from fastapi.responses import StreamingResponse
from pydantic import BaseModel
from sqlalchemy.orm import Session
from openpyxl import Workbook
from openpyxl.styles import Font

import models
from dependencies import get_db, require_super_admin
from services.excel_import import import_excel
from services.recompute import recompute_after_excel_import
from services.citation import apply_excel_citation


logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/admin/import", tags=["Import"])


XLSX_MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"


@router.post("/excel")
def post_import_excel(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    current_user: models.User = Depends(require_super_admin),
):
    fname = (file.filename or "").lower()
    if not fname.endswith((".xlsx", ".xlsm", ".xltx", ".xltm")):
        raise HTTPException(status_code=400,
                            detail="Unsupported file format. Upload a .xlsx file")

    try:
        contents = file.file.read()
    except Exception as e:
        raise HTTPException(status_code=400, detail=f"Could not read the file: {e}")

    if len(contents) == 0:
        raise HTTPException(status_code=400, detail="Empty file")
    if len(contents) > 50 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="File too large (max 50 MB)")

    logger.info("excel import started file=%r by=%s", file.filename, current_user.id)
    report = import_excel(db, contents, current_user.id)
    if report.answers_changed:
        models.back_to_draft_if_validated(db.get(models.Language, report.target_language_id))
        db.commit()
    recompute = recompute_after_excel_import(db, report, background_tasks)
    return {**report.to_dict(), "recompute": recompute}


class ImportErrorRow(BaseModel):
    sheet: str
    row: int
    column: str | None = None
    value: str | None = None
    reason: str = ""


class ImportErrorPayload(BaseModel):
    errors: List[ImportErrorRow]
    target_language_id: str | None = None
    target_language_name: str | None = None


@router.post("/error-report/xlsx")
def post_error_report_xlsx(
    payload: ImportErrorPayload,
    current_user: models.User = Depends(require_super_admin),
):
    wb = Workbook()
    ws = wb.active
    ws.title = "Errors"
    headers = ["Sheet", "Row", "Column", "Value", "Reason"]
    ws.append(headers)
    bold_white = Font(bold=True, color="FFFFFF")
    for cell in ws[1]:
        cell.font = bold_white

    for e in payload.errors:
        ws.append([
            e.sheet,
            e.row,
            e.column or "",
            (e.value or "")[:300],
            e.reason,
        ])

    widths = [22, 8, 22, 40, 60]
    from openpyxl.utils import get_column_letter
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
    if ws.max_row >= 2:
        ws.freeze_panes = "A2"

    if payload.target_language_name:
        ws_s = wb.create_sheet("Summary")
        ws_s.append(["Target language", payload.target_language_name, payload.target_language_id])
        ws_s.append(["Total errors", len(payload.errors)])
        ws_s.append(["Generated at", utc_now().isoformat()])
        for cell in ws_s["A"]:
            cell.font = Font(bold=True)
        ws_s.column_dimensions["A"].width = 22
        ws_s.column_dimensions["B"].width = 50

    apply_excel_citation(wb)
    buf = io.BytesIO()
    wb.save(buf); buf.seek(0)
    ts = utc_now().strftime("%Y%m%d_%H%M%S")
    return StreamingResponse(
        buf, media_type=XLSX_MIME,
        headers={"Content-Disposition": f'attachment; filename="PCM_import_errors_{ts}.xlsx"'},
    )
