# RADIUS source edition, modified 2026-12-26. SPDX-License-Identifier: AGPL-3.0-only
"""Small local-only API for viewing an Ultralytics training run."""

from __future__ import annotations

import csv
import json
from pathlib import Path
from typing import Any

from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.responses import JSONResponse
from fastapi.middleware.cors import CORSMiddleware


PROJECT_ROOT = Path(__file__).resolve().parents[3]
RUN_DIR = PROJECT_ROOT / 'runs' / 'cis_detection_full'
app = FastAPI(title='RADIUS Training Monitor')
app.add_middleware(
    CORSMiddleware,
    allow_origins=['http://127.0.0.1:4173', 'http://localhost:4173'],
    allow_methods=['GET'],
    allow_headers=['*'],
)


def _read_results() -> list[dict[str, Any]]:
    path = RUN_DIR / 'results.csv'
    if not path.is_file():
        return []
    with path.open(newline='', encoding='utf-8-sig') as source:
        return [dict(row) for row in csv.DictReader(source)]


def _number(value: str | None) -> float | None:
    try:
        return float(value) if value is not None else None
    except ValueError:
        return None


@app.get('/status')
def status() -> JSONResponse:
    rows = _read_results()
    last = rows[-1] if rows else {}
    weights = RUN_DIR / 'weights'
    payload = {
        'run_dir': 'runs/cis_detection_full',
        'epochs_completed': len(rows),
        'latest': last,
        'metrics': {
            key: _number(last.get(key))
            for key in (
                'train/box_loss', 'train/cls_loss', 'metrics/precision(B)',
                'metrics/recall(B)', 'metrics/mAP50(B)',
                'metrics/mAP50-95(B)', 'val/box_loss', 'val/cls_loss',
            )
        },
        'best_exists': (weights / 'best.pt').is_file(),
        'last_exists': (weights / 'last.pt').is_file(),
        'best_mtime': (weights / 'best.pt').stat().st_mtime if (weights / 'best.pt').is_file() else None,
    }
    return JSONResponse(payload)


@app.get('/plot/{filename}')
def plot(filename: str) -> FileResponse:
    allowed = {'results.png', 'labels.jpg', 'train_batch0.jpg', 'val_batch0_pred.jpg'}
    if filename not in allowed:
        raise HTTPException(404, "训练图表不可用")
    path = RUN_DIR / filename
    if not path.is_file():
        raise HTTPException(404, "训练图表不可用")
    return FileResponse(path)


@app.get('/results.csv')
def results_csv() -> FileResponse:
    path = RUN_DIR / 'results.csv'
    if not path.is_file():
        return JSONResponse({'rows': []})
    return FileResponse(path, media_type='text/csv')


@app.get('/series')
def series() -> dict[str, list[dict[str, Any]]]:
    return {'rows': _read_results()}
