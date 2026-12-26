"""Independent material-load station; a visual check never advances a gate visit by itself."""
import asyncio
import json
import logging
import math
import secrets
import time
from collections import OrderedDict
from typing import Annotated, Literal

from fastapi import File, Form, HTTPException, Request, UploadFile
from pydantic import BaseModel

import fleet_api
from src.site_payload import PayloadReader

reader = PayloadReader()
tickets = OrderedDict()
lock = asyncio.Semaphore(1)
logger = logging.getLogger('uvicorn.error')


def crop_box(raw):
    if raw is None:
        return None
    try:
        box = json.loads(raw)
        if (isinstance(box,list) and len(box)==4 and all(type(v) in (int,float) and math.isfinite(v) and 0<=v<=1 for v in box)
                and box[0]<box[2] and box[1]<box[3]):
            return box
    except (ValueError, TypeError):
        pass
    raise HTTPException(422,'选区无效，请重新框选车斗。')


class Receipt(BaseModel):
    ticket: str


def install(app, decode, get_model, cis_lock):
    @app.post('/payload/media')
    @app.post('/payload/camera/frame')
    async def inspect(request: Request, image: Annotated[UploadFile,File(...)],
                      target: Annotated[Literal['truck','bucket'],Form()]='truck',
                      roi: Annotated[str | None,Form()]=None,
                      sample: Annotated[bool,Form()]=False,
                      visit_id: Annotated[int | None,Form(gt=0)]=None,
                      offset: Annotated[float | None,Form(ge=0,le=864000)]=None):
        if visit_id and not sample:
            fleet_api.check_origin(request)
            if fleet_api.store.detail(visit_id)['phase'] not in ('arrived','working','finished'):
                raise HTTPException(409,'关联车次已不在场')
        box=crop_box(roi)
        frame=await decode(image)
        start=time.perf_counter()
        async with lock:
            try:
                candidates=None
                if box is None:
                    async with cis_lock:
                        detector=await asyncio.to_thread(get_model)
                        candidates=await asyncio.to_thread(reader.proposals,frame,target,detector)
                result=await asyncio.to_thread(reader.inspect,frame,target,box,candidates)
            except (ImportError, OSError, RuntimeError) as exc:
                logger.warning('Payload inference unavailable: %s',exc)
                raise HTTPException(503,'装载模型未就绪，请检查权重、推理环境或显存。') from exc
        result['elapsed_ms']=round((time.perf_counter()-start)*1000)
        if visit_id and not sample and result['code']!='unknown':
            token=secrets.token_urlsafe(24)
            target_label='自卸车车厢' if target=='truck' else '机械铲斗'
            note=target_label+' / '+result['model']+(f' / 录像 {offset:.1f} 秒' if offset is not None else '')
            tickets[token]=(time.monotonic()+600,visit_id,result['label'],note)
            while len(tickets)>256:
                tickets.popitem(last=False)
            result['ticket']=token
        return result

    @app.post('/payload/visits/{key}/confirm')
    async def confirm(key: int, data: Receipt, request: Request):
        fleet_api.check_origin(request)
        item=tickets.get(data.ticket)
        if not item or item[0]<time.monotonic() or item[1]!=key:
            raise HTTPException(409,'本帧凭据已过期或不属于此车次，请重新识别')
        return fleet_api.store.record_load(key,data.ticket,item[2],item[3])
