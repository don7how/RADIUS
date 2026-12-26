"""Metric geofences and persisted, ordered Traccar positions for a local worksite."""
import json
import math
import os
import secrets
import sqlite3
import time
from contextlib import closing
from pathlib import Path
from tempfile import NamedTemporaryFile

from shapely.geometry import LineString, Point, Polygon

ROOT = Path(__file__).resolve().parents[1]
GPS_DIR = Path(os.getenv('RADIUS_GPS_DIR') or ROOT / 'runtime/gps')
SITE_FILE = Path(os.getenv('RADIUS_GPS_SITE') or ROOT / 'config/gps-site.json')
LABELS = {'exit': '超出作业场界', 'closed': '进入封闭区', 'road': '偏离运输道路'}
MAX_ACCURACY = 60
OFFLINE = 120


def gateway_token(directory):
    override = os.getenv('RADIUS_GPS_TOKEN')
    if override:
        return override
    directory.mkdir(exist_ok=True, parents=True)
    target = directory / 'ingest.token'
    if not target.exists():
        # Publish the complete token atomically even if two processes start together.
        with NamedTemporaryFile(mode='w', encoding='ascii', dir=directory, delete=False) as fp:
            fp.write(secrets.token_urlsafe(32))
            tmp = Path(fp.name)
        try:
            try:
                os.link(tmp, target)
            except FileExistsError:
                pass
        finally:
            tmp.unlink(missing_ok=True)
    value = target.read_text(encoding='ascii').strip()
    if not value:
        raise ValueError('Empty GPS ingest token')
    return value


class Site:
    def __init__(self, path=SITE_FILE):
        self.config = json.loads(Path(path).read_text(encoding='utf-8'))
        data = self.config
        self.lat0, self.lon0 = data['center']
        self.m_lat = math.pi * 6371008.8 / 180
        self.m_lon = self.m_lat * math.cos(math.radians(self.lat0))
        self.road = LineString([self.xy(*p) for p in data['road']])
        self.fence = Polygon([self.xy(*p) for p in data['fence']])
        self.closed = Polygon([self.xy(*p) for p in data['closed']])
        self.pads = [Point(self.xy(*pad['at'])) for pad in data['pads']]
        self.pad_radius = data['padRadius']
        self.road_radius = data['roadRadius']
        self.allowed = self.road.buffer(self.road_radius)
        for pad in self.pads:
            self.allowed = self.allowed.union(pad.buffer(self.pad_radius))
        if not self.fence.is_valid or not self.closed.is_valid or not self.fence.covers(self.road):
            raise ValueError('Invalid GPS site geometry')

    def xy(self, lat, lon):
        return (lon-self.lon0)*self.m_lon, (lat-self.lat0)*self.m_lat

    def latlon(self, x, y):
        return [self.lat0 + y/self.m_lat, self.lon0 + x/self.m_lon]

    def flags(self, pt, previous, accuracy):
        # Signed distances provide a dead band on both sides of each boundary.
        def outside(shape):
            return shape.exterior.distance(pt) * (-1 if shape.covers(pt) else 1)
        margin = max(8, accuracy or 0)
        if outside(self.fence) > (-margin if previous == 'exit' else margin):
            return 'exit'
        if -outside(self.closed) > (-margin if previous == 'closed' else margin):
            return 'closed'
        gap = self.allowed.boundary.distance(pt) * (-1 if self.allowed.covers(pt) else 1)
        if gap > (-margin if previous == 'road' else margin):
            return 'road'
        return None

    def activity(self, point, kmh):
        for pad, meta in zip(self.pads, self.config['pads']):
            if point.distance(pad) <= self.pad_radius:
                return meta['name'] + ('停留' if kmh < 2 else '通行')
        return '场内停留' if kmh < 2 and self.fence.covers(point) else ('停留中' if kmh < 2 else '行驶中')


def update_track(site, old, fix):
    """Return a snapshot and edge events; require two independent fixes for a transition."""
    old = old or {}
    stamp = fix['time']
    if old and stamp <= old['time']:
        return None, []
    point = Point(site.xy(fix['lat'], fix['lon']))
    previous = old.get('alarm')
    gap = stamp - old['time'] if old else 0
    accuracy = fix.get('accuracy') or 0
    usable = accuracy <= MAX_ACCURACY
    candidate = site.flags(point, previous, accuracy) if usable else previous
    count = 0
    if usable and candidate != previous:
        count = old.get('_count', 0)+1 if gap <= OFFLINE and old.get('_pending') == candidate else 1
    active = candidate if count >= 2 else previous
    location = [fix['lat'], fix['lon']]
    trail = list(old.get('trail', [])) if gap <= OFFLINE else []
    if usable and (not trail or trail[-1] != location):
        trail.append(location)
    events = []
    if previous != active:
        for rule, phase in [(previous, 'changed' if active else 'resolved'), (active, 'open')]:
            if rule:
                events.append({'vehicle':fix['id'], 'name':fix['name'], 'rule':rule, 'phase':phase,
                               'to':active if phase=='changed' else None,
                               'time':stamp, 'lat':fix['lat'], 'lon':fix['lon']})
    return {
        **fix, 'alarm':active, 'quality':'ok' if usable else 'poor',
        'activity':(fix.get('activity') or site.activity(point, fix['kmh'])) if usable else '定位精度不足',
        'distanceToRoad':round(point.distance(site.road)), 'trail':trail[-80:],
        '_pending': candidate, '_count': count if previous == active else 0,
    }, events


def public_track(track):
    return {k:v for k,v in track.items() if not k.startswith('_')}


class LiveFleet:
    def __init__(self, path, site):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self.site = site
        with closing(sqlite3.connect(self.path)) as db:
            db.execute('PRAGMA journal_mode=WAL')
            db.executescript("""
                CREATE TABLE IF NOT EXISTS gps_devices (id TEXT PRIMARY KEY, state TEXT NOT NULL);
                CREATE TABLE IF NOT EXISTS gps_events (seq INTEGER PRIMARY KEY, event TEXT NOT NULL);
            """)

    def report(self, fix, bound_at=0):
        with closing(sqlite3.connect(self.path, timeout=8)) as db, db:
            db.execute('BEGIN IMMEDIATE')
            row = db.execute('SELECT state FROM gps_devices WHERE id=?', (fix['id'],)).fetchone()
            previous = json.loads(row[0]) if row else None
            if previous and previous['time'] < bound_at <= fix['time']:
                previous = None  # A reassigned terminal starts its new machine's trail and alarms here.
            track, events = update_track(self.site, previous, fix)
            if track is None:
                return False
            db.execute('INSERT OR REPLACE INTO gps_devices VALUES (?,?)', (fix['id'], json.dumps(track)))
            db.executemany('INSERT INTO gps_events(event) VALUES (?)', [(json.dumps(e),) for e in events])
        return True

    def snapshot(self):
        with closing(sqlite3.connect(self.path, timeout=8)) as db:
            db.execute('BEGIN')
            vehicles = [public_track(json.loads(row[0])) for row in db.execute('SELECT state FROM gps_devices ORDER BY id')]
            events = [dict(json.loads(v), seq=i) for i,v in db.execute(
                'SELECT seq,event FROM gps_events ORDER BY seq DESC LIMIT 60')]
        return {'source':'live', 'now':time.time(), 'rate':1, 'vehicles':vehicles, 'events':events,
                'offlineAfter':OFFLINE}
