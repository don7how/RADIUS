"""Local gate ledger. All timestamps are UTC epoch seconds, business days are Shanghai days."""
import json
import sqlite3
import time
from contextlib import closing, contextmanager
from datetime import date, datetime, time as daytime, timedelta, timezone
from pathlib import Path

from src.fleet_assets import asset_record

SITE_TZ = timezone(timedelta(hours=8))
ACTIVE = "('arrived','working','finished')"
COLUMNS = """id, plate, vehicle_kind, task, cargo, bay, carrier, stay_limit, phase,
    planned_from, planned_to, arrived_at, started_at, finished_at, departed_at, cleanliness,
    source, ocr_number, quality, reasons"""
SCHEMA = """
CREATE TABLE IF NOT EXISTS fleet_assets (
 identifier TEXT PRIMARY KEY, vehicle_kind TEXT NOT NULL, terminal TEXT NOT NULL UNIQUE, bound_at REAL NOT NULL DEFAULT 0
);
CREATE TABLE IF NOT EXISTS visits (
 id INTEGER PRIMARY KEY, plate TEXT NOT NULL, vehicle_kind TEXT NOT NULL,
 task TEXT NOT NULL, cargo TEXT NOT NULL, bay TEXT NOT NULL, carrier TEXT NOT NULL,
 stay_limit INTEGER NOT NULL, phase TEXT NOT NULL, planned_from INTEGER, planned_to INTEGER,
 arrived_at INTEGER, started_at INTEGER, finished_at INTEGER, departed_at INTEGER,
 cleanliness TEXT NOT NULL DEFAULT '未检查', source TEXT, ocr_number TEXT, quality TEXT,
 reasons TEXT NOT NULL DEFAULT '[]', crop_jpeg TEXT
);
CREATE UNIQUE INDEX IF NOT EXISTS active_plate ON visits(plate)
 WHERE phase IN ('arrived','working','finished');
CREATE INDEX IF NOT EXISTS schedule ON visits(plate, planned_from);
CREATE TABLE IF NOT EXISTS events (
 id INTEGER PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES visits(id),
 at INTEGER NOT NULL, label TEXT NOT NULL, note TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS visit_events ON events(visit_id, id);
CREATE TABLE IF NOT EXISTS load_checks (
 token TEXT PRIMARY KEY, visit_id INTEGER NOT NULL REFERENCES visits(id)
);
"""


class Conflict(Exception):
    pass


class Missing(Exception):
    pass


def day_bounds(day: date):
    start = datetime.combine(day, daytime.min, SITE_TZ)
    return int(start.timestamp()), int((start + timedelta(days=1)).timestamp())


def describe(row, now):
    visit = dict(row)
    visit['reasons'] = json.loads(visit['reasons'])
    arrival = visit['arrived_at']
    start, end = visit['planned_from'], visit['planned_to']
    if visit['phase'] == 'cancelled':
        timing = '已取消'
    elif start is None:
        timing = '无预约'
    elif arrival is None:
        timing = '逾期未到' if now > end else '待到场'
    elif arrival < start:
        timing = '提前到达'
    elif arrival > end:
        timing = '迟到'
    else:
        timing = '按时到达'
    duration = max(0, ((visit['departed_at'] or now)-arrival)//60) if arrival is not None else None
    started, finished = visit['started_at'], visit['finished_at']
    queue_minutes = None
    if arrival is not None and visit['task'] in ('装货', '卸货'):
        queue_minutes = max(0, ((started or now) - arrival) // 60)
    work_minutes = max(0, ((finished or now) - started) // 60) if started is not None else None
    visit.update(timing=timing, stay_minutes=duration, queue_minutes=queue_minutes,
                 work_minutes=work_minutes, overstayed=duration is not None and duration >= visit['stay_limit'])
    return visit


class FleetStore:
    def __init__(self, path, clock=time.time):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.clock = clock
        with closing(sqlite3.connect(self.path)) as db:
            db.execute('PRAGMA journal_mode=WAL')
            db.executescript(SCHEMA)
            with db:
                db.execute('BEGIN IMMEDIATE')
                if 'bound_at' not in {r[1] for r in db.execute('PRAGMA table_info(fleet_assets)')}:
                    db.execute('ALTER TABLE fleet_assets ADD COLUMN bound_at REAL NOT NULL DEFAULT 0')

    @contextmanager
    def connection(self, write=False):
        with closing(sqlite3.connect(self.path, timeout=8)) as db:
            db.row_factory = sqlite3.Row
            db.execute('PRAGMA foreign_keys=ON')
            with db:
                if write:
                    db.execute('BEGIN IMMEDIATE')
                yield db

    @staticmethod
    def event(db, key, now, label, note=''):
        db.execute('INSERT INTO events(visit_id,at,label,note) VALUES(?,?,?,?)',
                   (key, now, label, note))

    def listing(self, day):
        lo, hi = day_bounds(day)
        with self.connection() as db:
            # Include on-site visits carried across midnight, plus visits booked for this day.
            rows = db.execute(f"""SELECT {COLUMNS} FROM visits WHERE
                (planned_from < ? AND planned_to >= ?) OR
                (arrived_at < ? AND COALESCE(departed_at, ?) >= ?)
                ORDER BY COALESCE(arrived_at,planned_from) DESC, id DESC""",
                (hi,lo,hi,int(self.clock()),lo)).fetchall()
        return [describe(row, int(self.clock())) for row in rows]

    def detail(self, key):
        with self.connection() as db:
            row = db.execute(f'SELECT {COLUMNS}, crop_jpeg FROM visits WHERE id=?', (key,)).fetchone()
            if row is None:
                raise Missing('未找到该车次')
            events = db.execute('SELECT at,label,note FROM events WHERE visit_id=? ORDER BY id', (key,))
            asset = db.execute('SELECT * FROM fleet_assets WHERE identifier=?', (row['plate'],)).fetchone()
            return {**describe(row,int(self.clock())), 'asset': asset_record(**dict(asset)) if asset else None,
                    'events':[dict(event) for event in events]}

    def bind_asset(self, identifier, vehicle_kind, terminal, previous=None):
        with self.connection(write=True) as db:
            current = db.execute('SELECT terminal,bound_at FROM fleet_assets WHERE identifier=?', (identifier,)).fetchone()
            if current and current['terminal'] != terminal and current['terminal'] != previous:
                raise Conflict('该设备已有终端，请从已有档案编辑绑定')
            owner = db.execute('SELECT identifier FROM fleet_assets WHERE terminal=?', (terminal,)).fetchone()
            if owner and owner['identifier'] != identifier:
                raise Conflict('此 GPS 终端已经绑定其他车辆或设备')
            since = current['bound_at'] if current and current['terminal']==terminal else self.clock()
            db.execute('''INSERT INTO fleet_assets(identifier,vehicle_kind,terminal,bound_at) VALUES(?,?,?,?)
                ON CONFLICT(identifier) DO UPDATE SET vehicle_kind=excluded.vehicle_kind,
                terminal=excluded.terminal,bound_at=excluded.bound_at''',(identifier,vehicle_kind,terminal,since))
        return asset_record(identifier, vehicle_kind, terminal,since)

    def terminal_bound_at(self, terminal):
        with self.connection() as db:
            row = db.execute('SELECT bound_at FROM fleet_assets WHERE terminal=?', (terminal,)).fetchone()
        return row['bound_at'] if row else 0

    def unbind_asset(self, identifier, terminal):
        with self.connection(write=True) as db:
            changed=db.execute('DELETE FROM fleet_assets WHERE identifier=? AND terminal=?',(identifier,terminal))
            if changed.rowcount!=1:
                raise Conflict('绑定已改变，请刷新档案后重试')
        return {'unbound':True}

    def assets(self):
        # One relevant visit per asset: on site first, then a booking, then a departure today.
        lo, hi = day_bounds(datetime.fromtimestamp(self.clock(), SITE_TZ).date())
        with self.connection() as db:
            rows = db.execute(f'''SELECT a.*,v.id visit_id,v.phase,v.task,v.cargo,v.bay,v.arrived_at
                FROM fleet_assets a LEFT JOIN visits v ON v.id=(
                    SELECT w.id FROM visits w WHERE w.plate=a.identifier AND
                      (w.phase IN {ACTIVE} OR (w.phase='planned' AND w.planned_from<? AND w.planned_to>=?)
                       OR (w.phase='departed' AND w.departed_at>=? AND w.departed_at<?))
                    ORDER BY CASE WHEN w.phase IN {ACTIVE} THEN 0 WHEN w.phase='planned' THEN 1 ELSE 2 END,
                      ABS(COALESCE(w.planned_from,w.arrived_at)-?), w.id DESC LIMIT 1)
                ORDER BY a.identifier''',(hi,lo,lo,hi,int(self.clock()))).fetchall()
        return [{**asset_record(r['identifier'],r['vehicle_kind'],r['terminal'],r['bound_at']),
                 'visit':{k:r[k] for k in ('visit_id','phase','task','cargo','bay','arrived_at')} if r['visit_id'] else None}
                for r in rows]

    @staticmethod
    def insert(db, data, phase, start=None, end=None):
        return db.execute("""INSERT INTO visits(plate,vehicle_kind,task,cargo,bay,carrier,
            stay_limit,phase,planned_from,planned_to) VALUES(?,?,?,?,?,?,?,?,?,?)""",
            (data['plate'], data['vehicle_kind'], data['task'], data['cargo'], data['bay'],
             data['carrier'], data['stay_limit'], phase, start, end)).lastrowid

    def book(self, data, start, end):
        if end <= start:
            raise Conflict('预约结束时间须晚于开始时间')
        with self.connection(write=True) as db:
            overlap = db.execute("""SELECT 1 FROM visits WHERE plate=? AND phase='planned'
                AND planned_from<=? AND planned_to>=?""", (data['plate'],end,start)).fetchone()
            if overlap:
                raise Conflict('该车已有重叠的预约时段')
            key = self.insert(db,data,'planned',start,end)
            self.event(db,key,int(self.clock()),'建立预约')
        return self.detail(key)

    def arrive(self, data, source, evidence=None, key=None):
        """Match exactly one plan, or create a walk-in. No arbitrary choice between trips."""
        now = int(self.clock())
        plate = data['plate']
        lo, hi = day_bounds(datetime.fromtimestamp(now, SITE_TZ).date())
        with self.connection(write=True) as db:
            active = db.execute(f'SELECT id FROM visits WHERE phase IN {ACTIVE} AND plate=?',
                                (plate,)).fetchone()
            if active:
                if key and key != active['id']:
                    raise Conflict('该车另有一笔尚未离场的车次')
                return {'id':active['id'], 'outcome':'已在场'}
            if source == '门岗摄像头':
                if db.execute('SELECT 1 FROM visits WHERE plate=? AND departed_at>=?',
                              (plate, now-300)).fetchone():
                    return {'id':None,'outcome':'刚离场，忽略重复读牌'}
            if key is not None:
                pending = db.execute("SELECT id FROM visits WHERE id=? AND plate=? AND phase='planned'",
                                     (key,plate)).fetchone()
                if not pending:
                    raise Conflict('当前车次已不在待到场状态')
            else:
                candidates = db.execute("""SELECT id,planned_from,planned_to FROM visits
                    WHERE phase='planned' AND plate=? AND planned_from<? AND planned_to>=?""",
                    (plate,hi,lo)).fetchall()
                within = [v for v in candidates if v['planned_from'] <= now <= v['planned_to']]
                matches = within or candidates
                if len(matches)>1:
                    raise Conflict('今天有多笔待到预约，请在台账中选择具体车次签到')
                if matches:
                    key = matches[0]['id']
            if key is None:
                if data['vehicle_kind']=='未分类':
                    profile = db.execute('SELECT vehicle_kind FROM fleet_assets WHERE identifier=?',(plate,)).fetchone()
                    if profile:
                        data = {**data,'vehicle_kind':profile['vehicle_kind']}
                key = self.insert(db,data,'arrived')
            evidence = evidence or {}
            db.execute("""UPDATE visits SET phase='arrived',arrived_at=?,source=?,ocr_number=?,
                quality=?,reasons=?,crop_jpeg=? WHERE id=?""", (now,source,evidence.get('number'),
                evidence.get('readability'),json.dumps(evidence.get('reasons',[]),ensure_ascii=False),
                evidence.get('crop_jpeg'),key))
            self.event(db,key,now,'到场签到',source)
        return {'id':key,'outcome':'已签到'}

    def record_load(self, key, token, label, note):
        with self.connection(write=True) as db:
            row = db.execute('SELECT phase FROM visits WHERE id=?',(key,)).fetchone()
            if not row:
                raise Missing('未找到该车次')
            if db.execute('SELECT 1 FROM load_checks WHERE token=? AND visit_id=?',(token,key)).fetchone():
                return {'saved':True}
            if row['phase'] not in ('arrived','working','finished'):
                raise Conflict('仅能给在场车次登记本次目测结果')
            db.execute('INSERT INTO load_checks(token,visit_id) VALUES(?,?)',(token,key))
            self.event(db,key,int(self.clock()),'装载目测 · '+label,note)
        return {'saved':True}

    def action(self,key,action,note='',cleanliness=None,assignment=None):
        now = int(self.clock())
        with self.connection(write=True) as db:
            row = db.execute('SELECT * FROM visits WHERE id=?',(key,)).fetchone()
            if not row:
                raise Missing('未找到该车次')
            phase,task = row['phase'],row['task']
            if action=='inspect':
                if phase not in ('arrived','working','finished') or cleanliness not in ('清洁','污损','遮挡'):
                    raise Conflict('请对在场车牌选择复核结果')
                db.execute('UPDATE visits SET cleanliness=? WHERE id=?',(cleanliness,key))
                label = ('检查设备标识 · ' if row['plate'].startswith('EQ-') else '人工验牌 · ')+cleanliness
            elif action=='assign':
                if phase not in ('planned','arrived') or not assignment:
                    raise Conflict('仅待到或待作业车次可变更作业安排')
                db.execute('UPDATE visits SET task=?,cargo=?,bay=?,vehicle_kind=?,carrier=?,stay_limit=? WHERE id=?',
                           tuple(assignment[k] for k in ('task','cargo','bay','vehicle_kind','carrier','stay_limit'))+(key,))
                label = '变更安排 · '+assignment['task']
                note = ' / '.join(v for v in (assignment['cargo'], assignment['bay'], note) if v)
            elif action=='cancel' and phase=='planned':
                db.execute("UPDATE visits SET phase='cancelled' WHERE id=?",(key,))
                label = '取消预约'
            elif action=='start' and phase=='arrived' and task in ('装货','卸货','场内作业'):
                db.execute("UPDATE visits SET phase='working',started_at=? WHERE id=?",(now,key))
                label = '开始'+task
            elif action=='finish' and phase=='working':
                db.execute("UPDATE visits SET phase='finished',finished_at=? WHERE id=?",(now,key))
                label = task+'完成'
            elif action=='depart' and (phase=='finished' or (phase=='arrived' and task=='通行')):
                db.execute("UPDATE visits SET phase='departed',departed_at=? WHERE id=?",(now,key))
                label = '离场'
            else:
                raise Conflict('操作与当前状态不符，请核对作业安排及办理顺序')
            self.event(db,key,now,label,note)
        return self.detail(key)
