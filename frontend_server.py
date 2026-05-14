from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles


ROOT = Path(__file__).resolve().parent
FRONTEND_DIR = ROOT / "auto-payroll"

app = FastAPI(title="Auto Payroll Frontend")

@app.get("/{full_path:path}")
def serve_frontend(full_path: str):
    if full_path in ("", "/"):
        return FileResponse(str(FRONTEND_DIR / "index.html"))

    target = FRONTEND_DIR / full_path
    if target.exists() and target.is_file():
        return FileResponse(str(target))

    return FileResponse(str(FRONTEND_DIR / "index.html"))
