# RADIUS source edition, modified 2026-12-26. SPDX-License-Identifier: AGPL-3.0-only
"""Isolated site-GPS station and Traccar's JSON position-forwarding interface."""
import secrets
import time
from functools import lru_cache
from typing import Annotated

from fastapi import APIRouter, Header, HTTPException, Request
from pydantic import AwareDatetime, BaseModel, Field

import fleet_api
from src.gps_demo import DemoFleet
from src.gps_tracking import GPS_DIR, LABELS, LiveFleet, Site, gateway_token

demo_router = APIRouter(prefix='/gps', tags=['site GPS'])


@lru_cache(maxsize=1)
def site():
    return Site()


@lru_cache(maxsize=1)
def demo():
    return DemoFleet(site())


@lru_cache(maxsize=1)
def live():
    return LiveFleet(GPS_DIR / 'positions.sqlite3', site())


class Device(BaseModel):
    uniqueId: str = Field(min_length=1, max_length=128)
    name: str = Field(default='', max_length=160)


class Position(BaseModel):
    valid: bool
    fixTime: AwareDatetime
    latitude: float = Field(ge=-90, le=90, allow_inf_nan=False)
    longitude: float = Field(ge=-180, le=180, allow_inf_nan=False)
    speed: float = Field(default=0, ge=0, le=1000, allow_inf_nan=False)
    course: float = Field(default=0, ge=0, le=360, allow_inf_nan=False)
    accuracy: float = Field(default=0, ge=0, le=100000, allow_inf_nan=False)
    outdated: bool = False


class TraccarReport(BaseModel):
    device: Device
    position: Position


@demo_router.get('/site')
def geometry():
    geo = site()
    public_keys = ('name', 'region', 'image', 'imageBounds', 'attribution',
                   'fence', 'road', 'closed', 'pads', 'roadRadius', 'padRadius')
    data = {k: geo.config[k] for k in public_keys if k in geo.config}
    road_edges = geo.road.buffer(geo.road_radius).simplify(2).exterior.coords
    return {**data, 'roadEnvelope':[geo.latlon(x,y) for x,y in road_edges], 'roadLength':geo.road.length, 'rules':LABELS}


@demo_router.get('/demo')
def demonstration():
    return demo().snapshot()


@demo_router.post('/demo/drill')
def run_drill(request: Request):
    fleet_api.check_origin(request)
    return {'scheduled':demo().drill()}


# demo_router already carries the /gps prefix. Keeping this parent router
# unprefixed lets the same demo endpoints resolve at /gps/* both when mounted
# directly (demo mode) and through this combined router (vision mode).
router = APIRouter(tags=['site GPS'])
router.include_router(demo_router)


@router.get('/gps/live')
def latest_positions():
    state = live().snapshot()
    bindings = {a['terminal']: a for a in fleet_api.store.assets()}
    for vehicle in state['vehicles']:
        vehicle['asset'] = bindings.get(vehicle['id'])
        vehicle['before_binding'] = bool(vehicle['asset'] and vehicle['time'] < vehicle['asset']['bound_at'])
    return state


@router.post('/gps/ingest/traccar')
def ingest(report: TraccarReport, authorization: Annotated[str | None, Header()] = None):
    expected = 'Bearer ' + gateway_token(GPS_DIR)
    if not secrets.compare_digest((authorization or '').encode(), expected.encode()):
        raise HTTPException(401, '需要有效的 GPS 转发令牌')
    position = report.position
    stamp = position.fixTime.timestamp()
    if not position.valid or position.outdated:
        return {'accepted':False, 'reason':'invalid_fix'}
    if stamp > time.time()+120:
        raise HTTPException(422, '定位时间超前，请核对终端时钟')
    fix = {'id':report.device.uniqueId, 'name':report.device.name or report.device.uniqueId,
           'lat':position.latitude, 'lon':position.longitude, 'time':stamp,
           'kmh':round(position.speed*1.852, 1), 'heading':position.course,
           'accuracy':position.accuracy, 'received':time.time()}
    accepted = live().report(fix, fleet_api.store.terminal_bound_at(fix['id']))
    return {'accepted':accepted, 'reason':'stored' if accepted else 'duplicate_or_older'}
