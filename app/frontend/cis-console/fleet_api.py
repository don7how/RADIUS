# RADIUS source edition, modified 2026-12-26. SPDX-License-Identifier: AGPL-3.0-only
"""Gate ledger routes for the local RADIUS console."""
import base64
import os
import threading
import time
from datetime import date
from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, FastAPI, HTTPException, Request
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

from src.fleet_assets import GATE_PLATE, KINDS, normalize_identifier
from src.fleet_store import Conflict, FleetStore, Missing

ROOT = Path(__file__).resolve().parents[2]
store = FleetStore(os.getenv('RADIUS_FLEET_DB') or ROOT / 'runtime/fleet/visits.sqlite3')
router = APIRouter(prefix='/fleet')
Text = Annotated[str, Field(max_length=80)]


class Assignment(BaseModel):
    vehicle_kind: str = '未分类'

    @field_validator('vehicle_kind')
    @classmethod
    def known_kind(cls, value):
        if value not in KINDS:
            raise ValueError('请选择档案中的设备类型')
        return value

    task: Literal['待分配', '装货', '卸货', '通行', '场内作业'] = '待分配'
    cargo: Text = ''
    bay: Text = ''
    carrier: Text = ''
    stay_limit: int = Field(default=90, ge=1, le=1440)


class Visit(Assignment):
    plate: str = Field(min_length=5, max_length=20)

    @field_validator('plate', mode='before')
    @classmethod
    def normalize_plate(cls, value):
        return normalize_identifier(value)


class AssetBinding(Visit):
    terminal: str = Field(min_length=1, max_length=128, pattern=r'^\S+$')
    previous: str | None = Field(default=None, max_length=128)


class Booking(Visit):
    planned_from: int = Field(ge=0, le=4102444800)
    planned_to: int = Field(ge=0, le=4102444800)


class Evidence(BaseModel):
    number: str = Field(max_length=20)
    readability: Literal['readable', 'review']
    reasons: list[Text] = Field(default_factory=list, max_length=8)
    crop_jpeg: str | None = Field(default=None, max_length=64000)

    @field_validator('crop_jpeg')
    @classmethod
    def check_crop(cls, value):
        if value is not None and not base64.b64decode(value, validate=True).startswith(b'\xff\xd8\xff'):
            raise ValueError('无效的车牌裁图')
        return value


class Arrival(Visit):
    evidence: Evidence | None = None


class Action(BaseModel):
    action: Literal['arrive', 'assign', 'inspect', 'start', 'finish', 'depart', 'cancel']
    note: str = Field(default='', max_length=240)
    cleanliness: Literal['清洁', '污损', '遮挡'] | None = None
    assignment: Assignment | None = None


def check_origin(request: Request):
    origin = request.headers.get('origin')
    desktop = os.getenv('RADIUS_DESKTOP_ORIGIN')
    allowed = {desktop} if desktop else {'http://localhost:4173', 'http://127.0.0.1:4173',
                                          'http://localhost:8000', 'http://127.0.0.1:8000'}
    if origin and origin not in allowed:
        raise HTTPException(403, '仅允许本机控制台登记车次')


def install(app: FastAPI):
    app.include_router(router)

    @app.exception_handler(Conflict)
    async def conflict(_, exc):
        return JSONResponse({'detail':str(exc)}, status_code=409)

    @app.exception_handler(Missing)
    async def missing(_, exc):
        return JSONResponse({'detail':str(exc)}, status_code=404)


@router.get('/assets')
def assets():
    return {'kinds': KINDS, 'assets': store.assets()}


@router.post('/assets/bind')
def bind(binding: AssetBinding, request: Request):
    check_origin(request)
    return store.bind_asset(binding.plate, binding.vehicle_kind, binding.terminal, binding.previous)


@router.post('/assets/unbind')
def unbind(binding: AssetBinding, request: Request):
    check_origin(request)
    return store.unbind_asset(binding.plate,binding.terminal)


@router.get('/visits')
def visits(day: date):
    return store.listing(day)


@router.get('/visits/{key}')
def detail(key: int):
    return store.detail(key)


@router.post('/book', status_code=201)
def book(booking: Booking, request: Request):
    check_origin(request)
    return store.book(booking.model_dump(), booking.planned_from, booking.planned_to)


@router.post('/arrivals')
def arrive(visit: Arrival, request: Request):
    check_origin(request)
    evidence = visit.evidence.model_dump() if visit.evidence else None
    return store.arrive(visit.model_dump(), '人工核对读牌' if evidence else '人工登记', evidence)


@router.post('/visits/{key}/actions')
def action(key: int, change: Action, request: Request):
    check_origin(request)
    if change.action == 'arrive':
        store.arrive(store.detail(key), '预约人工签到', key=key)
        return store.detail(key)
    return store.action(key, change.action, change.note, change.cleanliness,
                        change.assignment.model_dump() if change.assignment else None)


class GateConsensus:
    """Only consecutive, confident reads from the same opted-in ingress session qualify."""
    def __init__(self, ledger, clock=time.monotonic):
        self.ledger = ledger
        self.clock = clock
        self.sessions = {}
        self.lock = threading.Lock()

    def observe(self, session, plates):
        with self.lock:
            now = self.clock()
            self.sessions = {k:v for k,v in self.sessions.items() if now-v[0] <= 5}
            _, previous, handled = self.sessions.get(session, (0, set(), set()))
            clear = {p['number']:p for p in plates if p['readability'] == 'readable'
                     and p['confidence'] >= .95 and GATE_PLATE.fullmatch(p['number'])}
            note = ''
            trailers = [n for n in clear if n.endswith('挂')]
            for number in trailers:
                del clear[number]
            if trailers:
                note = '挂车牌请人工核对，自动签到以牵引车车号为准。'
            if len(clear) > 1:
                clear = {}
                note = '同框有多个清晰车号，请人工选择实际到场车辆。'
            numbers = set(clear)
            handled = handled & numbers
            events = []
            for number in sorted((numbers & previous) - handled):
                try:
                    result = self.ledger.arrive(Visit(plate=number).model_dump(), '门岗摄像头', clear[number])
                except Conflict as exc:
                    result = {'id':None, 'outcome':str(exc)}
                events.append({'plate':number, **result})
                handled.add(number)
            self.sessions[session] = (now, numbers, handled)
            return {'gate_events': events, 'gate_note': note}


gate = GateConsensus(store)
