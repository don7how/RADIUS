# RADIUS source edition, modified 2026-12-26. SPDX-License-Identifier: AGPL-3.0-only
"""Accelerated haul-cycle simulation. Simulated coordinates go through the same fence rules."""
from collections import deque
from datetime import datetime, timezone, timedelta
import math
import random
from threading import Lock
import time

from shapely.geometry import LineString, Point
from shapely.ops import substring

from src.fleet_assets import asset_record
from src.gps_tracking import OFFLINE, public_track, update_track


# Terminal ID, plate/equipment code and machine category are separate identifiers.
DEMO_ROSTER = (
    ('矿用自卸车','EQ-DEMO01','矿石','采装区',0,1),
    ('预制构件运输车','EQ-DEMO02','预制构件','卸料区',.27,1),
    ('搅拌车','EQ-DEMO03','混凝土','卸料区',.49,-1),
    ('自卸车','EQ-DEMO04','砂石','卸料区',1,-1),
    ('挖掘机','EQ-EX05','土方开挖','采装区',0,1),
    ('装载机','EQ-LD06','铲装转运','采装区',0,1),
    ('推土机','EQ-DZ07','卸料面整平','卸料区',0,1),
    ('压路机','EQ-RL08','道路碾压','运输道路',0,1),
)


class DemoVehicle:
    def __init__(self, index, site, shift):
        kind, identifier, cargo, bay, fraction, direction = DEMO_ROSTER[index-1]
        road = site.road
        self.id = f'DEMO-{index:02d}'
        self.name = f'{kind} {index:02d}'
        self.asset = asset_record(identifier,kind,self.id)
        self.gate = {'visit_id':self.id, 'phase':'working', 'task':'场内作业', 'cargo':cargo, 'bay':bay,
                     'arrived_at':int(shift-1200-index*75), 'planned_from':int(shift-2700), 'planned_to':int(shift),
                     'source':'模拟门岗', 'events':[]}
        self.work_path = None
        self.work_s = 0.0
        self.work_label = {'挖掘机':'定点挖装','装载机':'铲装转运','推土机':'场地整平','压路机':'道路碾压'}.get(kind)
        if self.work_label:
            if kind=='压路机':
                self.work_path = substring(road,road.length*.68,road.length*.75)
            else:
                pad = site.pads[0 if bay=='采装区' else 1]
                offsets = {'挖掘机':[(26,-23),(33,-18)],'装载机':[(-65,25),(-5,55),(55,22)],
                           '推土机':[(-50,-20),(15,48)]}[kind]
                self.work_path=LineString([(pad.x+x,pad.y+y) for x,y in offsets])
        self.progress = road.length * fraction
        self.direction = direction
        self.velocity = 6.1 + index*.55   # metres per simulated second
        self.dwell = 75 if fraction in (0, 1) else 0
        self.detour = None
        self.hold = 0
        self.track = None
        self.trips = 0
        self.last_activity = None

    def divert(self, site, branch):
        spur = [site.xy(*p) for p in branch['path']]
        anchor = site.road.project(Point(spur[0]))
        approach = substring(site.road, self.progress, anchor)
        outward = LineString([*approach.coords, *spur[1:]])
        self.detour = {'out':outward, 'back':LineString(spur[::-1]), 'anchor':anchor, 's':0.0,
                       'returning':False, 'kind':branch['kind']}
        self.dwell = 0

    def move(self, site, seconds):
        speed = self.velocity
        if self.work_path is not None:
            speed = {'挖掘机':.16,'装载机':1.7,'推土机':.9,'压路机':1.1}[self.asset['vehicle_kind']]
            if self.dwell > 0:
                self.dwell = max(0,self.dwell-seconds)
                speed = 0
            self.work_s = min(self.work_path.length,max(0,self.work_s+self.direction*speed*seconds))
            pt = self.work_path.interpolate(self.work_s)
            if speed and self.work_s in (0,self.work_path.length):
                self.direction *= -1
                self.dwell = 12
            activity = self.work_label
        elif self.detour:
            route = self.detour
            path = route['back' if route['returning'] else 'out']
            if self.hold > 0:
                self.hold -= seconds
                speed = 0
            else:
                route['s'] = min(path.length, route['s'] + speed*seconds)
            pt = path.interpolate(route['s'])
            if route['s'] >= path.length:
                if route['returning']:
                    self.progress = route['anchor']
                    self.detour = None
                else:
                    route.update(returning=True, s=0.0)
                    self.hold = 18
            activity = '重载运输' if self.direction == 1 else '空车返程'
        elif self.dwell > 0:
            self.dwell = max(0, self.dwell-seconds)
            speed = 0
            pt = site.road.interpolate(self.progress)
            activity = '装载中' if self.progress == 0 else '卸料中'
        else:
            self.progress = min(site.road.length, max(0, self.progress+self.direction*speed*seconds))
            pt = site.road.interpolate(self.progress)
            activity = '重载运输' if self.direction == 1 else '空车返程'
            if self.progress in (0, site.road.length):
                self.direction *= -1
                self.dwell = 70 if self.progress == 0 else 52
                self.trips += int(self.progress > 0)
        lat, lon = site.latlon(pt.x, pt.y)
        heading = self.track['heading'] if self.track else 0
        if self.track:
            x,y = site.xy(self.track['lat'], self.track['lon'])
            if math.hypot(pt.x-x, pt.y-y)>.01:
                heading = math.degrees(math.atan2(pt.x-x, pt.y-y)) % 360
        fix = {'id':self.id, 'name':self.name, 'lat':lat, 'lon':lon, 'kmh':round(speed*3.6,1),
               'heading':round(heading),'accuracy':4,'activity':activity}
        if self.work_path is None:
            fix['trips'] = self.trips
        return fix


class DemoFleet:
    rate = 16
    tick = 3

    def __init__(self, site, rng=None, clock=time.monotonic):
        self.site, self.clock, self.rng = site, clock, rng or random.Random()
        self.last = self.clock()
        self.remaining = 0.0
        self.now = datetime.now(timezone(timedelta(hours=8))).replace(hour=8, minute=0, second=0, microsecond=0).timestamp()
        self.trucks = [DemoVehicle(i,site,self.now) for i in range(1,len(DEMO_ROSTER)+1)]
        self.events = deque(maxlen=60)
        self.sequence = 0
        self.next_drill = self.now + 30
        self.kinds = []
        self.lock = Lock()
        self._tick(0)

    def _divert(self):
        if any(t.detour for t in self.trucks):
            return False
        if not self.kinds:
            self.kinds = list(self.site.config['branches'])
            self.rng.shuffle(self.kinds)
        branch = self.kinds.pop()
        anchor = self.site.road.project(Point(self.site.xy(*branch['path'][0])))
        transport = [t for t in self.trucks if t.work_path is None]
        candidates = [t for t in transport if t.dwell == 0] or transport
        gap = min(abs(t.progress-anchor) for t in candidates)
        truck = self.rng.choice([t for t in candidates if abs(t.progress-anchor) <= gap+150])
        truck.divert(self.site, branch)
        self.next_drill = self.now + self.rng.uniform(350, 520)
        return True

    def _tick(self, seconds):
        self.now += seconds
        if self.now >= self.next_drill:
            self._divert()
        for truck in self.trucks:
            fix = truck.move(self.site, seconds)
            fix['time'] = self.now
            if fix['activity'] != truck.last_activity:
                truck.gate['events'].append({'at':self.now,'label':fix['activity']})
                truck.gate['events'] = truck.gate['events'][-12:]
                truck.last_activity = fix['activity']
            truck.track, edges = update_track(self.site, truck.track, fix)
            for event in edges:
                self.sequence += 1
                self.events.appendleft(dict(event, seq=self.sequence))

    def _update(self):
        current = self.clock()
        # A dormant demo resumes without replaying hours of unattended simulation.
        self.remaining += min(max(current-self.last,0),30)*self.rate
        self.last = current
        while self.remaining >= self.tick:
            self._tick(self.tick)
            self.remaining -= self.tick

    def snapshot(self):
        with self.lock:
            self._update()
            return {'source':'demo', 'now':self.now, 'rate':self.rate, 'offlineAfter':OFFLINE,
                    'vehicles':[{**public_track(t.track),'asset':{**t.asset,'visit':dict(t.gate, events=list(t.gate['events']))}} for t in self.trucks],
                    'events':list(self.events)}

    def drill(self):
        with self.lock:
            self._update()
            return self._divert()
