# RADIUS source edition, modified 2026-12-26. SPDX-License-Identifier: AGPL-3.0-only
"""Local development API for testing the RADIUS console with real YOLO inference.

This helper intentionally bypasses the production OIDC and model-catalog layer.
It is for a local workstation only and loads the synchronized CIS model file.
"""

from __future__ import annotations

import asyncio
import logging
import os
from functools import lru_cache
from pathlib import Path
from typing import Annotated
from uuid import UUID

import cv2

from fastapi import FastAPI
from fastapi import File, HTTPException, Request
from fastapi import Form
from fastapi import UploadFile
from fastapi.middleware.cors import CORSMiddleware
from ultralytics import YOLO

from examples.YOLO_server_api.detection import convert_to_image, run_detection_on_frame
from src.site_plates import SitePlateReader
from src.site_perspective import SitePerspective, UncertainPerspective
import fleet_api
import gps_api
import payload_api
from src.cis_classes import CIS_CLASS_NAMES


PROJECT_ROOT = Path(__file__).resolve().parents[2]
FULL_MODEL_PATH = PROJECT_ROOT.parent / 'runs' / 'cis_detection_full' / 'weights' / 'best.pt'
SMOKE_MODEL_PATH = PROJECT_ROOT / 'models' / 'pt' / 'best_yolo26n.pt'
MODEL_PATH = Path(
    os.getenv(
        'RADIUS_MODEL_PATH',
        str(FULL_MODEL_PATH if FULL_MODEL_PATH.is_file() else SMOKE_MODEL_PATH),
    ),
)

app = FastAPI(title='RADIUS Local YOLO API', version='cis-10-local')
app.add_middleware(
    CORSMiddleware,
    allow_origins=[os.environ['RADIUS_DESKTOP_ORIGIN']] if os.getenv('RADIUS_DESKTOP_ORIGIN')
                  else ['http://127.0.0.1:4173', 'http://localhost:4173'],
    allow_credentials=False,
    allow_methods=['POST', 'GET'],
    allow_headers=['*'],
)

fleet_api.install(app)
app.include_router(gps_api.router)
plate_reader = SitePlateReader()
perspective = SitePerspective()
logger = logging.getLogger('uvicorn.error')
inference_lock = asyncio.Semaphore(1)


@lru_cache(maxsize=1)
def safety_model():
    if not MODEL_PATH.is_file():
        raise HTTPException(503, "缺少本地 CIS 权重，请查看模型安装说明。")
    model = YOLO(str(MODEL_PATH))
    names = tuple(model.names[index] for index in sorted(model.names))
    if names != CIS_CLASS_NAMES:
        raise RuntimeError(f'Unexpected CIS model class order: {names!r}')
    return model


@app.get('/health')
def health() -> dict[str, str | list[str]]:
    return {'status': 'ok', 'model': MODEL_PATH.name, 'classes': list(safety_model().names.values())}


async def decode_upload(image: UploadFile):
    payload = await image.read()
    try:
        return await asyncio.to_thread(convert_to_image, payload)
    except cv2.error as exc:
        raise HTTPException(422, '无法读取图像') from exc


payload_api.install(app, decode_upload, safety_model, inference_lock)


# File frames and live frames have distinct entry points on each workstation.
@app.post('/safety/media')
@app.post('/safety/camera/frame')
@app.post('/v2/detect', deprecated=True)
async def safety_detect(
    image: Annotated[UploadFile, File(...)],
    model_id: Annotated[str, Form(alias='model')] = 'yolo26n',
):
    frame = await decode_upload(image)
    async with inference_lock:
        model = await asyncio.to_thread(safety_model)
        detections, timing = await run_detection_on_frame(frame, model)
    return {'model_id': model_id, 'model_version': 'local-best-yolo26n',
            'view': 'objects', 'detections': detections, 'timing': timing}


@app.post('/safety/perspective')
async def calibrate_perspective(image: Annotated[UploadFile, File(...)]):
    frame = await decode_upload(image)
    try:
        return await asyncio.to_thread(perspective.estimate, frame)
    except UncertainPerspective as exc:
        raise HTTPException(422, str(exc)) from exc
    except (ImportError, OSError, RuntimeError) as exc:
        logger.warning('Perspective model unavailable: %s', exc)
        raise HTTPException(503, '自动透视模型暂时不可用，可使用四点标定。') from exc


async def read_plate_frame(image: UploadFile):
    frame = await decode_upload(image)
    try:
        plates = await asyncio.to_thread(plate_reader.read, frame)
    except (OSError, RuntimeError, ValueError, cv2.error) as exc:
        logger.warning('Plate reader unavailable: %s', exc)
        raise HTTPException(503, '门岗车牌模型暂时不可用') from exc
    return {'plate_status': 'ok', 'plates': plates}


@app.post('/fleet/plates/media')
async def gate_media(image: Annotated[UploadFile, File(...)]):
    return await read_plate_frame(image)


@app.post('/fleet/plates/camera/frame')
async def gate_camera(request: Request, image: Annotated[UploadFile, File(...)],
                      gate_session: Annotated[UUID | None, Form()] = None):
    if gate_session:
        fleet_api.check_origin(request)
    result = await read_plate_frame(image)
    if gate_session:
        result.update(await asyncio.to_thread(fleet_api.gate.observe, gate_session, result['plates']))
    return result
