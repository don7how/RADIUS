# RADIUS source edition, modified 2026-12-26. SPDX-License-Identifier: AGPL-3.0-only
"""Local desktop worker. The native launcher owns its lifetime through standard input."""
import argparse
import asyncio
import ctypes
import json
import os
from pathlib import Path
import socket
import subprocess
import sys
import threading
import time

APP = Path(__file__).resolve().parent
BUNDLE = APP.parent
PYTHON = BUNDLE / 'engine/python'
DLL_DIRS = []


def listener(preferred):
    sock = socket.socket(socket.AF_INET,socket.SOCK_STREAM)
    sock.setsockopt(socket.SOL_SOCKET,socket.SO_EXCLUSIVEADDRUSE,1)
    try:
        sock.bind(('127.0.0.1', preferred))
    except OSError:
        sock.bind(('127.0.0.1', 0))
    return sock


def configure(data, origin, cpu):
    if os.name == 'nt':
        ctypes.windll.kernel32.SetErrorMode(0x8003)  # Report native-library errors to the launcher instead of a hidden dialog.
    data.mkdir(parents=True, exist_ok=True)
    (data/'cache/yolo').mkdir(parents=True, exist_ok=True)
    for folder in (PYTHON, PYTHON/'Library/bin'):
        if os.name == 'nt' and folder.is_dir():
            DLL_DIRS.append(os.add_dll_directory(str(folder)))
    sys.path[:0] = [str(APP), str(APP/'frontend/cis-console'), str(APP/'scripts')]
    os.environ.update({
        'RADIUS_FLEET_DB':str(data/'fleet/visits.sqlite3'), 'RADIUS_GPS_DIR':str(data/'gps'),
        'RADIUS_GPS_SITE': os.getenv('RADIUS_GPS_SITE') or str(APP/'config/gps-site.json'),
        'RADIUS_DESKTOP_ORIGIN': origin,
        'RADIUS_MODEL_PATH': str(BUNDLE/'runs/cis_detection_full/weights/best.pt'),
        'HF_HOME':str(data/'cache/huggingface'),'HF_HUB_OFFLINE':'1','HF_HUB_DISABLE_TELEMETRY':'1',
        'YOLO_CONFIG_DIR':str(data/'cache/yolo'),'YOLO_OFFLINE':'1','YOLO_AUTOINSTALL':'false',
        'TORCH_HOME':str(data/'cache/torch'),'MPLCONFIGDIR':str(data/'cache/mpl'),'MPLBACKEND':'Agg',
        'USE_TENSORRT':'false','USE_SAHI':'false','YOLO_INFERENCE_DEVICE':'auto',
        'TOKENIZERS_PARALLELISM':'false','NO_COLOR':'1',
    })
    os.environ.pop('RADIUS_GPS_TOKEN',None)
    os.environ['OPENBLAS_NUM_THREADS']='1'
    os.environ.setdefault('OMP_NUM_THREADS',str(min(8,max(1,(os.cpu_count() or 4)//2))))
    if cpu:
        os.environ['CUDA_VISIBLE_DEVICES']='-1'


def start_gateway(data, origin):
    import psutil
    from start_traccar_gateway import TARGET, write_config
    # Prefer the documented local receiver; use another free loopback port if it is occupied.
    with listener(15055) as probe:
        port=probe.getsockname()[1]
    import shutil
    java = BUNDLE/'engine/java/bin/java.exe'
    if not java.is_file():
        java = shutil.which('java')
    if not java or not (TARGET/'tracker-server.jar').is_file():
        raise FileNotFoundError('Install Traccar and Java 21 before using --gateway')
    cfg=write_config(data/'gps',port,origin+'/gps/ingest/traccar')
    with (data/'logs/gateway-start.log').open('wb') as log:
        child=subprocess.Popen([str(java),'-Xms32m','-Xmx192m','-jar','tracker-server.jar',str(cfg)],
                               cwd=TARGET,stdin=subprocess.DEVNULL,stdout=log,stderr=log,creationflags=subprocess.CREATE_NO_WINDOW)
    try:
        owner=psutil.Process(child.pid)
        for _ in range(80):
            if child.poll() is not None:
                break
            if any(p.status=='LISTEN' and p.laddr.port==port for p in owner.net_connections(kind='tcp')):
                return child, port
            time.sleep(.15)
    except (OSError,psutil.Error) as exc:
        print('GPS receiver inspection:',exc,file=sys.stderr)
    if child.poll() is None:
        child.terminate()
        child.wait(timeout=8)
    return None,0


async def run(data, cpu, demo=False, use_gateway=False, parent_stdin=False):
    state=data/'session.json'
    gateway=None
    with listener(4180) as sock:
        origin='http://127.0.0.1:'+str(sock.getsockname()[1])
        configure(data,origin,cpu)
        (data/'logs').mkdir(parents=True, exist_ok=True)
        import uvicorn
        from fastapi import FastAPI, HTTPException
        import training_monitor_api
        from fastapi.responses import Response
        from fastapi.staticfiles import StaticFiles
        from starlette.middleware.trustedhost import TrustedHostMiddleware

        if demo:
            import fleet_api
            import gps_api
            app = FastAPI(title='RADIUS Demo')
            fleet_api.install(app)
            app.include_router(gps_api.demo_router)
            @app.get('/health')
            def health():
                return {'status': 'ok', 'mode': 'demo'}

            @app.post('/safety/{path:path}')
            @app.post('/fleet/plates/{path:path}')
            @app.post('/payload/{path:path}')
            def unavailable(path: str):
                raise HTTPException(503, '演示模式仅提供门岗与定位。视觉识别需要本地模型。')
        else:
            # Initialise the native BLAS loader before inference worker threads.
            import scipy.linalg
            import local_api
            app = local_api.app
        app.add_middleware(TrustedHostMiddleware,allowed_hosts=['127.0.0.1','localhost'])
        app.mount('/training',training_monitor_api.app)
        info={'origin':origin,'gps_port':0,'worker':os.getpid()}
        @app.get('/desktop-settings.js',include_in_schema=False)
        def desktop_settings():
            script = 'window.radiusDemo = ' + json.dumps(demo) + ';'
            script += """for(const key of ['apiBase','gateBase','gpsEndpoint','loadBase']){
                const field=document.getElementById(key);if(field)field.value=location.origin;
            }
            if (window.radiusDemo) {
                const real = document.getElementById('realInference');
                if (real) {
                    real.checked = false;
                    real.disabled = true;
                    document.getElementById('modeBadge').textContent = '演示模式';
                }
                const live = document.getElementById('liveMode');
                if (live) live.disabled = true;
            }
            const receiver=document.getElementById('desktopGps');
            if(receiver)receiver.textContent="""+json.dumps('http://127.0.0.1:%d/' % info['gps_port'] if info['gps_port'] else 'GPS 接收器未启动')+';'
            return Response(script,media_type='text/javascript',headers={'Cache-Control':'no-store'})
        app.mount('/', StaticFiles(directory=BUNDLE/'web',html=True),name='desktop-web')
        server=uvicorn.Server(uvicorn.Config(app,log_level='warning',access_log=False,loop='asyncio'))
        def watch_parent():
            # EOF also occurs when Windows or the user closes the controlling EXE.
            try:
                sys.stdin.readline()
            finally:
                server.should_exit=True
        if parent_stdin:
            threading.Thread(target=watch_parent, name='desktop-control', daemon=True).start()
        try:
            if not demo:
                local_api.safety_model()
            if use_gateway:
                import gps_api
                gps_api.site()  # Validate the selected geometry before the receiver starts.
                gateway, info['gps_port'] = await asyncio.to_thread(start_gateway, data, origin)
                if not gateway:
                    raise RuntimeError('Traccar did not start. See logs/gateway-start.log')
            task=asyncio.create_task(server.serve(sockets=[sock]))
            while not server.started:
                if task.done():
                    await task
                    raise RuntimeError('Could not start the local web service')
                await asyncio.sleep(.05)
            pending=state.with_suffix('.tmp')
            pending.write_text(json.dumps(info),encoding='utf8')
            pending.replace(state)
            print('RADIUS_READY|'+origin+'|'+str(info['gps_port']),flush=True)
            await task
        finally:
            if state.is_file():
                state.unlink(missing_ok=True)
            if gateway is not None and gateway.poll() is None:
                gateway.terminate()
                try:
                    gateway.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    gateway.kill()
                    gateway.wait()


if __name__=='__main__':
    args=argparse.ArgumentParser()
    args.add_argument('--data',type=Path,required=True)
    args.add_argument('--cpu', action='store_true')
    args.add_argument('--demo', action='store_true', help='Run manual gate and simulated GPS without vision models')
    args.add_argument('--gateway', action='store_true', help='Start the local Traccar OsmAnd receiver')
    args.add_argument('--parent-stdin', action='store_true', help='Exit when the desktop launcher closes its pipe')
    opts = args.parse_args()
    if opts.demo and opts.gateway:
        args.error('--gateway requires vision mode')
    if opts.gateway and not os.getenv('RADIUS_GPS_SITE'):
        args.error('Set RADIUS_GPS_SITE to an authorized local site configuration')
    if opts.data.resolve().is_relative_to(BUNDLE / 'web'):
        args.error('Use a data directory outside the web root')
    asyncio.run(run(opts.data.resolve(), opts.cpu, opts.demo, opts.gateway, opts.parent_stdin))
