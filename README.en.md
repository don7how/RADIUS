# RADIUS Worksite Console

[简体中文](README.md) · [Download Windows offline build](https://github.com/don7how/RADIUS/releases/latest) · [Models and GPS](docs/SETUP.en.md) · [Licensing and credits](NOTICE.md) · [Privacy and security](SECURITY.md) · [Contributing](CONTRIBUTING.md)

**A local-first Windows console for construction sites: one browser workspace for the gate ledger, vehicle tracking, geofence alerts, monocular person–machine safety distances, Chinese plate recognition and load inspection — with the data kept on the local machine.**

RADIUS is built for gate staff, dispatchers and safety duty personnel. A local Python service serves the browser on `127.0.0.1`; the gate ledger and positioning state are stored in local SQLite databases, and vision inference runs on the same machine with locally installed models. No cloud account is needed and no online map tiles are required.

The repository ships **source code, dependency declarations, a fictional site configuration and a complete runnable demo**. Model weights, real site geometry, camera footage and operational databases are not included and must be prepared for your own environment.

## Download the Windows x64 offline build

If you would rather not set up Python, CUDA or model files yourself, download the [Windows x64 offline build from GitHub Releases](https://github.com/don7how/RADIUS/releases/latest). The bundle already contains the launcher `RADIUS 工地值守台.exe`, Python 3.11.15, CUDA-enabled PyTorch, model weights, OpenJDK 21 JRE, Traccar 6.17.0, two demo videos, an offline satellite base image and the 65-epoch training history. Extract it and double-click the EXE; no separate Python, Java or Conda install and no internet connection are needed for normal use.

**The EXE is only a launcher and cannot run on its own.** The roughly 23 KB executable must stay together with the adjacent `app`, `engine`, `web` and `runs` folders. The unpacked bundle is about **7.94 GB across roughly 18,000 files**. GitHub requires each Release asset to be under 2 GiB, so the package is published as a multi-volume 7z archive (`RADIUS-Console-v1.0.0-Windows-x64.7z.001`, `.002`, …) with `SHA256SUMS.txt`.

1. Install [7-Zip](https://www.7-zip.org/) (23.01 or newer).
2. Download **every** `RADIUS-Console-v1.0.0-Windows-x64.7z.0xx` volume and `SHA256SUMS.txt` from the Releases page into one folder. Do not rename or skip any volume. Optionally compare `Get-ChildItem .\RADIUS-Console-v1.0.0-Windows-x64.7z.* | Get-FileHash -Algorithm SHA256` against `SHA256SUMS.txt`.
3. Right-click the first volume `.7z.001` and choose 7-Zip → Extract Here, or run `7z x .\RADIUS-Console-v1.0.0-Windows-x64.7z.001 -oD:\` in PowerShell. 7-Zip reads the remaining volumes automatically and reports an error if one is missing, producing `D:\RADIUS`.
4. Double-click `D:\RADIUS\RADIUS 工地值守台.exe`. The launcher starts the bundled components and opens the console. Operational data defaults to `%LOCALAPPDATA%\RADIUS\SiteConsole`, separate from the program folder; closing the launcher window stops the local service.

The bundle's `使用说明.txt`, `组件与来源.txt` and `组件版本与模型校验.json` list operating notes, component versions and file hashes. Third-party models, demo footage, map imagery and runtimes inside the offline bundle remain under their respective licences. The EXE is not commercially code-signed, so the first launch may raise a SmartScreen prompt; verify the volume hashes and the download source first. The source repository itself still excludes weights, samples and runtimes; see [licensing and credits](NOTICE.md).

## At a glance

| Station | Entry | What it does | Runtime dependencies | Main outputs |
| --- | --- | --- | --- | --- |
| Safety radius | `/` | Detects ten CIS person and equipment classes; estimates ground distance from a monocular frame; alerts when a person enters an equipment exclusion radius; flags people without helmets | Demo: none. Full mode: CIS detector; optional GeoCalib for automatic perspective | Overlay, person–machine pair distances, intruder count, exportable JSON |
| Vehicle gate | `/fleet.html` | Chinese plate detection and OCR, human verification, bookings and walk-ins, loading/unloading/transit handling, late and overstay statistics, asset records bound to GPS terminals | Demo: manual ledger works. Automatic plate reading needs plate weights | Persistent visits, phase history, plate-check records, plate crops |
| Vehicle tracking | `/tracking.html` | Simulated dispatch or live GPS; map tracks; geofences for site boundary, road corridor and restricted area; alert and recovery log | Simulation: none. Live GPS: Java 21, Traccar 6.17.0, `requirements-gps.txt` | Live positions, activity, trails, geofence events |
| Load inspection | `/payload.html` | Inspects the visible material level in an open dump-truck bed or an excavator/wheel-loader bucket from images, video frames or a camera; manual box selection; results can be attached to an on-site visit | `requirements-vision.txt`, a complete local Qwen3-VL-2B-Instruct snapshot | Per-frame appearance result, reason, target box, optional gate event |
| Training results | `/training_monitor.html` | Read-only view of exported Ultralytics training history: epochs, losses, precision/recall, mAP curves, weight availability | None beyond the base install | Metrics dashboard and curves (does not start training) |

The four operational pages are linked from the sidebar of each other. The training page opens from the desktop launcher's「训练结果」button or directly by URL.

## How the workflows fit together

- **The gate ledger owns each visit.** Bookings, arrivals, job assignment, work start/finish and departures all mutate one visit record. Stay duration, queue time, work time and overstay flags are derived from that ledger.
- **Tracking is an independent evidence source.** A live GPS geofence alert reflects position rules only and never changes a gate visit by itself. The asset registry binds a plate or `EQ-` equipment code to a GPS terminal so positions can be attributed to a specific vehicle or machine.
- **Load inspection is a visual annotation.** Only an on-site visit accepts a confirmed inspected frame; saving it appends an event and does not advance the job phase. It is not a weighing or volume-measurement system.
- **Safety radius is real-time assistance.** Results are evaluated per frame in the browser and the current frame can be exported as JSON. Nothing is written to the fleet or GPS databases.
- **Simulated dispatch is separate from the gate ledger.** Demo vehicles carry their own simulated visits for tracking and fence demonstrations and never appear in the real gate ledger. Manual gate entries, by contrast, are persisted for real.

## Quick start: run the demo first

Demo mode needs only Windows 10 or 11 x64, Python 3.11 or 3.12, Git and a modern browser. No GPU, model weights, Java or online map is required. In PowerShell:

```powershell
git clone https://github.com/don7how/RADIUS.git
cd RADIUS
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe app/serve.py --demo --data "$env:LOCALAPPDATA\RADIUS\Demo"
```

The base requirements are FastAPI, Uvicorn, Pydantic, Shapely and python-multipart. When ready, the process prints a line shaped like `RADIUS_READY|http://127.0.0.1:4180|0`; open that address. Port 4180 is preferred and any free port is used if it is occupied. Press `Ctrl+C` to stop. `--data` is required and must lie outside the repository's `web/` directory; it holds all runtime data.

What the demo lets you exercise:

- **Vehicle tracking `/tracking.html`** — opens in「模拟调度」. Eight simulated vehicles cycle around the fictional site's haul road while machines work at the pads. Click「安排随机越界」to schedule a boundary drill immediately; the page shows the map, vehicle status, trails and geofence alert log.
- **Vehicle gate `/fleet.html`** — the real SQLite ledger logic is fully active. Create bookings, check in walk-ins, assign jobs, start/finish work, depart and record plate inspections manually. For example, check in equipment `EQ-TEST01` and it is still there after a restart. Automatic plate-reading endpoints are unavailable in demo mode.
- **Safety radius `/`** — import a test image to explore the interface. Demo mode calls no detector and draws fixed mock boxes for checking calibration, radius and interaction flow; these results must not be used for field decisions.
- **Load inspection `/payload.html`** — the page opens, but demo mode has no payload model; inference endpoints return HTTP 503 with a notice that local models are required.
- **Training results `/training_monitor.html`** — place your own Ultralytics output at `runs/cis_detection_full/results.csv` in the repository and refresh to see epochs, losses, precision metrics and mAP curves; without the file an empty state is shown.

## Safety radius: monocular person–machine distance and exclusion alerts

The home page `web/index.html` evaluates **a fixed camera over flat ground**, one frame at a time.

### Detected classes

The CIS detector must emit exactly these ten classes in this order, matching `app/src/cis_classes.py`:

| ID | Model class | UI meaning | Role in safety radius |
| --- | --- | --- | --- |
| 0 | `PC` | Precast concrete component | Detected and listed; a static component, not paired for person–machine distance |
| 1 | `PC-truck` | Precast-component transport vehicle | Equipment side, paired for distance |
| 2 | `dozer` | Bulldozer | Equipment side, paired for distance |
| 3 | `dump-truck` | Dump truck | Equipment side, paired for distance |
| 4 | `excavator` | Excavator | Equipment side, paired for distance |
| 5 | `mixer` | Concrete mixer truck | Equipment side, paired for distance |
| 6 | `people-helmet` | Person wearing a helmet | Person side, paired for distance |
| 7 | `people-no-helmet` | Person without a helmet | Person side, paired for distance, flagged as a helmet violation |
| 8 | `roller` | Road roller | Equipment side, paired for distance |
| 9 | `wheel-loader` | Wheel loader | Equipment side, paired for distance |

### Inputs, inference and interaction

- **Files**: any image or video the browser can decode (JPG, PNG, WEBP, MP4 and similar), up to 200 MB per file, selected or drag-and-dropped.
- **Camera**: browser camera permission is requested only after you click start; you can choose a specific capture device.
- **Frame cadence**: a still image is analysed on each click. Playing video and live camera modes submit the current frame about every 500 ms; if the previous frame is still running, the tick is skipped rather than queued.
- **Detection settings**: the confidence filter defaults to 0.35 and is adjustable from 0.10 to 0.90; the model identifier defaults to `yolo26n`; the inference address defaults to the current local console.
- **Demo switch**: outside demo mode「使用真实 YOLO API」can be toggled. When it is off, or under demo mode, the front end draws fixed mock boxes. Service settings also accept another inference URL and an optional bearer token; the URL is operator-editable.
- **Results**: the overlay draws person, equipment and hazard-radius geometry with labels and confidence. The page lists the estimated ground distance and inside/outside state for every person–equipment pair, counts equipment, intruders and alerts, reports latency and per-object details, and exports the current frame as JSON containing calibration, radius, pairs and per-detection alert state.

### How ground distance is estimated

1. **Ground contact point.** The bottom-centre of each detection box is taken as its ground contact estimate. If a box touches the bottom or a side edge of the frame, the contact point is treated as cropped: the target is not measured and the UI reports that some contact points fall outside the measurable area.
2. **Map pixels onto the ground plane.**
   - **Automatic perspective.** Local GeoCalib (`geocalib-pinhole`) estimates pinhole intrinsics and the gravity direction from the worksite frame, returning `fx/fy/cx/cy/up` and gravity/FOV uncertainty. You must enter the **measured vertical height** of the camera centre above the ground; pixel rays are intersected with that ground plane to obtain metric coordinates. Frames that are too small, dark or featureless, have an unstable horizon, or exceed error limits are rejected with advice to use manual calibration.
   - **Manual four-point calibration.** Enter the measured lengths AB and BC of two adjacent sides of a ground rectangle, then click its corners in the order near-left A → near-right B → far-right C → far-left D along the rectangle edges to build a homography. Measurements are only valid inside that rectangle; crossed or nearly coincident corners are rejected.
3. **Distance and alert.** For every measurable person–equipment pair, the Euclidean distance between the two ground points is computed in metres. A person is reported inside the equipment exclusion zone when the distance is **≤ the configured radius**. The slider covers **3–20 m, default 8 m**.
4. **Handling change.** A clear scene change, switching source or clearing calibration resets automatic perspective and the entered camera height so they can be re-estimated. Use manual calibration when automatic estimation is unstable, and recalibrate whenever the camera moves. For a camera device the height is remembered in browser local storage.

### Model service and endpoints

- The detector backend is the local FastAPI service mounted by `app/frontend/cis-console/local_api.py`. At startup it loads `runs/cis_detection_full/weights/best.pt` and verifies the class names and order; a mismatch aborts startup. `/health` reports status, model filename and the class list.
- Safety detection is exposed at `POST /safety/media` (file frames), `POST /safety/camera/frame` (live frames) and `POST /safety/perspective` (perspective estimation). The legacy `POST /v2/detect` remains as a deprecated alias. Inference is gated by a semaphore so concurrent requests do not pile onto the same model.
- In demo mode every safety POST path returns 503 and the browser draws fixed mock boxes; `/health` returns `{"status":"ok","mode":"demo"}`.

> Monocular distance depends on camera placement, ground flatness, detection-box quality and visibility of the contact point. Alerts can miss real hazards or produce false alarms; on-site review and independent safety controls remain mandatory. See [Limitations and known boundaries](#limitations-and-known-boundaries).

## Vehicle gate: plate reading, bookings and the visit ledger

`web/fleet.html` combines a plate-reading station, the visit ledger and the equipment registry. It is the only station that persists the visit workflow.

### Plate recognition and human review

- **Input.** Gate images or videos, or a browser-authorised entrance camera. Live camera mode submits about every 500 ms, uploaded video is sampled as it plays, and single images are analysed once. File frames use `POST /fleet/plates/media`; live frames use `POST /fleet/plates/camera/frame`.
- **Model pipeline.** YOLO26-plate detects plate boxes and four corner keypoints; the crop is rectified by perspective transform and passed to the OCR network. Single-row and double-row layouts are supported, producing plate number, colour, layout, confidence and a crop thumbnail. The network source and licence live in `app/third_party/yolo26_plate/`; weights must be supplied locally.
- **Readability checks.** Each result is checked for corner completeness after rectification, pixel size, darkness or overexposure, contrast, blur, mainland plate format and minimum character score. Any failure marks the read `review` with listed reasons; otherwise it is `readable`.
- **Human confirmation.** Recognised text is never blindly booked. The UI shows the crop and any warnings, and gate staff confirm before registering; fully manual entry of a plate or an `EQ-` equipment code is also supported.
- **Identifier normalisation.** Input is NFKC-normalised and upper-cased; spaces, dots, middle dots and hyphens are stripped from plates. `EQ-` identifiers are `EQ-` followed by 2–17 upper-case letters, digits or hyphens. Unplated site machinery uses an `EQ-` code such as `EQ-EX05`.

### Optional automatic check-in from the entrance camera

With the entrance camera running and「入口摄像头自动签到」ticked, reads from the same browser gate session enter the backend `GateConsensus`:

- Only a number read clearly in **two consecutive frames** of the same session qualifies. The candidate must be `readable`, have mean confidence **≥ 0.95**, match the built-in mainland plate pattern, and arrive within the 5-second session window.
- Trailer plates ending in「挂」are excluded from automatic check-in. The UI notes that trailer plates need manual verification and that automatic check-in follows the tractor plate.
- If several clear plate numbers appear in one frame, automatic selection is abandoned and staff are asked to choose the arriving vehicle.
- A number already handled in that session does not trigger again. If the vehicle departed within the last 300 seconds, a camera read is ignored as a duplicate; a vehicle already on site is not given a second active visit.
- Automatically created visits are sourced as「门岗摄像头」and keep the recognition evidence: original text, readability, reasons and crop.

### Visit lifecycle

A visit stores plate or equipment identifier, vehicle kind, task, cargo, bay/work position, carrier, stay-reminder limit in minutes (default 90, range 1–1440) and timestamps for each phase. Allowed actions and their guards:

```text
planned ──arrival / walk-in──▶ arrived ──start loading / unloading / site work──▶ working ──finish──▶ finished ──depart──▶ departed
   │                             │                                                     │                          ▲
   └──cancel──▶ cancelled        ├── assign or change plan (planned or arrived)      │                          │
                                 ├── record plate check (arrived / working / finished)│                          │
                                 ├── record visual load check (active phases; phase unchanged)                    │
                                 └── transit task: depart directly from arrived ────────────────────────────────┘
```

- **Tasks**: unassigned, loading, unloading, transit, site work (`待分配/装货/卸货/通行/场内作业`). Only loading, unloading and site work need start and finish; a transit visit may depart immediately after arrival.
- **Vehicle kinds**: unclassified, passenger car, light truck, heavy truck, dump truck, mining dump truck, precast-component transport vehicle, mixer truck, bulldozer, excavator, road roller, wheel loader, other. Equipment kinds map to CIS classes (for example dump truck → `dump-truck`, excavator → `excavator`, wheel loader → `wheel-loader`) for asset records and tracking-map symbols.
- **Plate verification**: an on-site visit can be marked clean, soiled or obstructed, stored as an inspection event. `EQ-` records are labelled equipment-identifier checks; plate records are labelled manual plate verification.
- **Booking rules**: a booking must end after it starts, and one plate cannot hold overlapping `planned` bookings. Arrival returns "already on site" if an active visit exists; the system matches a unique booking for that plate that day, demands selection from the ledger when several candidates exist, and otherwise creates a walk-in visit with source「人工登记」. A default-unclassified vehicle inherits its kind from an existing asset record when available.
- **Timing metrics**: arrival against the booked window is classified as no booking, pending, overdue, early, on time or late. `stay_minutes` runs from arrival to departure or now and sets `overstayed` once it reaches the stay limit. For loading/unloading, `queue_minutes` measures arrival to work start and `work_minutes` measures start to finish.
- **Business day**: timestamps are stored as UTC epoch seconds; the ledger business day is always a **Shanghai time (UTC+8)** midnight-to-midnight day. A day's list includes visits still on site across midnight as well as visits booked for that day.
- **Dashboard and filters**: pending arrivals, currently on site, late/overdue and overstaying counts; business-date picker; filters for all, pending, on site, late/overdue, walk-in, overstay, plate review or abnormal, departed; search across plate, cargo, bay and carrier. The page refreshes every 10 seconds.
- **Persistence**: `<data>/fleet/visits.sqlite3` in WAL mode with tables `fleet_assets`, `visits`, `events` and `load_checks`. The event table keeps time, label and note for every action.

### Asset registry and GPS terminal binding

The `fleet.html#assets` section maps one plate or `EQ-` identifier to a vehicle kind and one GPS terminal. Terminal and asset are one-to-one; conflicting or concurrent rebinding returns a conflict. Each record shows the relevant active visit, today's booking or today's departure. Bind time cuts the positioning history: after a terminal is reassigned to a new machine, that machine starts a fresh trail and alarm state from fixes received at or after the binding. Records can be managed in the UI or through `POST /fleet/assets/bind` and `POST /fleet/assets/unbind`.

## Vehicle tracking: simulated dispatch and live GPS geofencing

`web/tracking.html` renders the site with locally vendored Leaflet 1.9.4 and no online tile requests. It refreshes positions, activity, alarms and the geofence log once per second.

### Two data sources

| Source | UI button | Data origin | Persisted |
| --- | --- | --- | --- |
| Simulated dispatch |「模拟调度」| In-process `DemoFleet`: eight fictional vehicles on an accelerated haul cycle, judged by the same `update_track` rules as live tracking | No; restarts with the process |
| Live GPS |「真实 GPS」| Terminal fixes forwarded by Traccar to `POST /gps/ingest/traccar`, stored in local SQLite | Yes: `<data>/gps/positions.sqlite3` |

Demo mode mounts only the simulated tracking endpoints and disables the live button. Full vision mode serves both simulation and live endpoints.

### Site geometry and the three fence rules

A site is a WGS84 JSON document with coordinates ordered latitude then longitude; the fictional template is `app/config/gps-site.json`. The service projects it into local metric coordinates around `center` and builds Shapely geometry:

- `fence`: site-boundary polygon. `road`: allowed haul-road polyline. `closed`: restricted-area polygon. `pads`: loading/unloading work points, each with a name and coordinates.
- `roadRadius`: corridor half-width allowed on both sides of the road. `padRadius`: circular work radius around each pad. **Allowed area = road buffer ∪ buffers of all pads.**
- `branches`: drill paths whose `kind` is `exit`, `road` or `closed`, used by random boundary drills.
- Optional `image`, `imageBounds` and `attribution`: an authorised local base image and credit drawn directly on the map. Without an image the vector geometry is still displayed. `--gateway` validates the selected site geometry before starting.

The bundled fictional site uses `center=[0,0]`, name「示范工地」, 55 m on each side of the road, 100 m pad radii, two pads (「采装区」excavation/loading area and「卸料区」unloading area) and three drill branches. **These are demo parameters; real geometry must be measured and validated independently.**

| Rule key | UI label | Meaning | Trigger after the accuracy dead band is crossed |
| --- | --- | --- | --- |
| `exit` | 超出作业场界 | Left the site boundary | Point lies outside the `fence` polygon |
| `closed` | 进入封闭区 | Entered a restricted area | Point lies inside the `closed` polygon |
| `road` | 偏离运输道路 | Left the transport corridor | Point is outside the allowed area (road buffer ∪ pad buffers) |

Rules are evaluated in the order `exit` → `closed` → `road`, taking the first match. Each boundary uses a dead band of `max(8 m, current reported accuracy)`: crossing into a rule and clearing back across its boundary both require moving beyond the margin, which suppresses alarm chatter from jitter around a line.

### Fix quality, confirmation and tracks

- **Accuracy gate.** Fixes with horizontal accuracy `> 60 m` are unusable: they do not change the fence state, are marked `poor`, display「定位精度不足」, and are not appended to the trail. Simulated vehicles report a fixed 4 m accuracy.
- **Two-fix confirmation.** A state change becomes active only after **two consecutive usable fixes** agree on the new state within 120 seconds of each other. A single excursion is only a pending candidate. This suppresses one-fix drift but means a real boundary crossing alerts at least one reporting interval later.
- **Alarm lifecycle.** Entering a rule from normal emits `open`. Moving from rule A to rule B emits `changed` for A followed by `open` for B. Returning to normal emits `resolved`. Events carry terminal ID, vehicle name, rule, phase, time, latitude and longitude; the latest 60 are shown newest first.
- **Trails.** Each terminal keeps its last 80 distinct usable positions. After 120 seconds without a new fix the UI marks it offline; the next usable fix starts a fresh trail. A terminal reassigned to a new asset clears the previous machine's trail and alarm on its first post-binding fix.
- **Activity labels.** Inside a pad radius, speed below 2 km/h shows the pad as a stay (`停留`) and above it as passing (`通行`); low speed inside the fence is「场内停留」, otherwise「停留中」or「行驶中」. For live traffic Traccar speed in knots is converted to km/h (×1.852); heading, accuracy and distance to the road are retained.
- **Ingest behaviour.** `valid=false` or `outdated=true` fixes are ignored with `accepted:false, reason:"invalid_fix"`. A `fixTime` more than 120 seconds ahead of server time returns 422. A fix that is not newer than the stored one returns `accepted:false, reason:"duplicate_or_older"`. The endpoint requires `Authorization: Bearer <locally generated token>` and compares it in constant time.

### Built-in fleet of eight simulated vehicles

| Terminal ID | Display name | Asset identifier | Kind and main activity |
| --- | --- | --- | --- |
| `DEMO-01` | 矿用自卸车 01 | `EQ-DEMO01` | Mining dump truck; loaded ore haul to and from the loading area |
| `DEMO-02` | 预制构件运输车 02 | `EQ-DEMO02` | Precast-component transport vehicle; carries components to the unloading area |
| `DEMO-03` | 搅拌车 03 | `EQ-DEMO03` | Mixer truck; carries concrete to the unloading area |
| `DEMO-04` | 自卸车 04 | `EQ-DEMO04` | Dump truck; carries sand and aggregate to the unloading area |
| `DEMO-05` | 挖掘机 05 | `EQ-EX05` | Excavator; stationary digging and loading at the excavation pad |
| `DEMO-06` | 装载机 06 | `EQ-LD06` | Wheel loader; scooping and transfer at the excavation pad |
| `DEMO-07` | 推土机 07 | `EQ-DZ07` | Bulldozer; grading the unloading area |
| `DEMO-08` | 压路机 08 | `EQ-RL08` | Road roller; compacting a section of the haul road |

Simulation advances at **16×**, in ticks of 3 simulated seconds. Real elapsed time is converted to simulated time, capped at 30 seconds of real time per catch-up after a long idle period. Haul trucks alternate loaded and empty legs, dwell while loading at one end and unloading at the other, and some work machines travel back and forth on short work paths. The page shows speed, heading, activity and, for haul trucks, completed trips. `DemoFleet` automatically sends one haul truck down a random drill branch every 350–520 simulated seconds;「安排随机越界」schedules one immediately. If any vehicle is already on a detour the drill request returns `scheduled:false`. Drill vehicles are judged by the same `update_track` used for live positions.

### Connecting live GPS (Traccar)

The live chain is **vehicle terminal → Traccar (loopback-only OsmAnd receiver) → JSON forwarding → RADIUS `/gps/ingest/traccar`**.

1. Prepare an authorised site JSON outside the repository using `app/config/gps-site.json` as the template, with real geometry, two pads and drill branches. Do not place secrets in it.
2. Install Java 21 and run `.\.venv\Scripts\python.exe -m pip install -r requirements-gps.txt`. Running `app/scripts/setup_traccar_gateway.py` downloads the official **Traccar 6.17.0** portable archive, verifies its SHA-256, and extracts it to `app/runtime/gps/traccar-6.17.0`. It registers no Windows service and leaves any existing Traccar installation untouched. An offline site can pass an already downloaded official ZIP with `--archive`.
3. Point `$env:RADIUS_GPS_SITE` at the site file and start full mode with `--gateway`: `.\.venv\Scripts\python.exe app/serve.py --gateway --data "$env:LOCALAPPDATA\RADIUS\Vision"`, or `.\RADIUS.exe --vision --gateway`. `--gateway` cannot be combined with `--demo` and requires the detector model to be installed.
4. At start-up the service launches Traccar on a free loopback port (preferring 15055) with only the OsmAnd protocol enabled, an in-memory database, and web console, geocoder, geolocation and speed-limit features disabled. `gps/traccar-local.xml` contains a randomly generated forwarding token, also stored in `gps/ingest.token`; it is used only for local forwarding authentication.
5. Read the local OsmAnd address from the tracking page's「场地说明、围栏规则与 GPS 接口」section and configure the field terminals or a controlled gateway. Traccar forwards with `forward.type=json` and `Authorization: Bearer <token>` to `http://127.0.0.1:<console port>/gps/ingest/traccar`. Remote field devices should connect through a controlled gateway; never expose the loopback receiver to the public network.
6. Bind the terminal `uniqueId` to the plate or `EQ-` asset in the gate registry, then select「真实 GPS」on the tracking page to see vehicles, trails, fence state and links to related visits.

See [local models and GPS](docs/SETUP.en.md) for the complete procedure and [privacy and security](SECURITY.md) for token and data-protection requirements.

## Load inspection: visible material in truck beds and buckets

`web/payload.html` is an independent station for inspecting the visible load in an open dump-truck bed or an excavator/loader bucket, with frame-by-frame review tied to video time.

### Inputs and targets

- **Target**: open cargo bed of a dump truck or open truck (`truck`, default), or the bucket of an excavator/wheel loader (`bucket`).
- **Source**: a local image or video up to 200 MB, or a browser-authorised camera at the loading area. Video is sampled at a selectable interval — **2 seconds by default**, optionally 1, 2 or 4 seconds. Camera mode waits about 0.7 seconds after each completed result before capturing and inferring the next frame.
- **Target selection**: automatic by default. When several machines of the same kind share the frame, click「手动框选车斗」and drag a box over the bed to restrict analysis to that area;「恢复自动定位」clears it. Per-frame results and tallies appear under「逐帧结果」, and clicking a video record seeks back to its frame.

### Local model pipeline

1. **CIS detector proposes candidates.** Truck beds use `dump-truck` (class 3) boxes; buckets use `excavator` or `wheel-loader` (classes 4 and 9). If the second-largest same-kind candidate exceeds 43% of the largest candidate's area, the frame is immediately returned as undetermined and a manual box is requested, avoiding analysis of a neighbouring machine. Candidate boxes are padded (15% for trucks, 30% for buckets) so bucket tips extending beyond the chassis are included.
2. **Qwen3-VL localises and judges.** Within the crop, Qwen3-VL-2B-Instruct first locates the interior of the open bed or bucket (skipped for a manual box), then checks visibility, classifies the fill level and generates a short description. Frames with too few pixels (outer crop under roughly 48×40 px or localised interior under roughly 55×32 px) or very low grey-level dynamic range are returned as undetermined.
3. **Cross-checking signals.** The model scores the candidate letters for visibility (A visible / B not visible) and fill state (full / partial / empty / undetermined) by softmax over the next-token logits, and the free-form description is checked for corroborating or contradicting phrases. A definite label is emitted only when both agree; otherwise `unknown` asks for human review. A described heap reaching above the rim triggers one additional rim classification, accepted as `full` only when that classification is ≥ 0.92 and the original full probability is ≥ 0.55. The model loads from a complete local snapshot in offline mode; CUDA is preferred (bf16 or fp16) and CPU falls back to float32.

| Code | UI label | Meaning |
| --- | --- | --- |
| `full` | 目测接近满载 | Visible material reaches or exceeds the rim across most of the bed/bucket; little capacity remains |
| `partial` | 有料、未满 | Material is visible but clear spare capacity remains |
| `not_full` | 目测未满 | Signals support "not full"; empty versus a small amount of material still needs review |
| `empty` | 空斗或仅有残留 | Bare floor or only traces of residue are visible |
| `unknown` | 无法判断 | Interior or rim not visible, too dark, target too small, multiple same-kind targets, description inconsistent with classification, etc.; manual review or a closer view is needed |

Each result includes the code, Chinese reason text, target type, normalised box, focus mode (full frame, manual box, CIS-proposed equipment, visual bed localisation and combinations), model name, review flag and elapsed inference milliseconds.

### Attaching a result to a gate visit

- Open the station from an on-site visit's detail with「检查本车次装载状态」(`payload.html?visit=<id>`). Only a non-sampled, fully inferred frame with a result other than `unknown` that is tied to such an on-site visit receives a random single-use `ticket`, valid for 600 seconds, bound to that visit, with at most 256 outstanding tickets held in memory.
- 「确认本帧并登记到车次」calls `POST /payload/visits/{id}/confirm`, appending a load-inspection event containing the label, target type, model name and optional video offset to the visit. Re-submitting the same ticket is idempotent; expired, mismatched or already-departed visits are rejected.
- **Saving records an appearance observation only. It never advances the visit phase or the arrival/work/departure workflow.** The station reports what is visibly in the container; it does not output tonnage, volume percentage or weight and cannot establish legal overload or compliance.

### Payload model location

Place the complete Qwen3-VL-2B-Instruct snapshot (including `model.safetensors`, configuration, processor and tokenizer) at `app/models/payload/Qwen3-VL-2B-Instruct/`. Dependencies are listed in `requirements-vision.txt`; see the [setup guide](docs/SETUP.en.md). The first load on a machine can be slow and memory-hungry; if weights are missing the station returns 503 ("payload model not ready").

## Training monitor: read-only Ultralytics history

`web/training_monitor.html` and the `/training/*` API are a read-only monitor; they do not launch, resume or modify training. They read `runs/cis_detection_full/` under the repository root:

- `results.csv`: per-epoch Ultralytics output (UTF-8 with optional BOM). The page shows completed epochs and the latest row's `train/box_loss`, `train/cls_loss`, `val/box_loss`, `val/cls_loss`, `metrics/precision(B)`, `metrics/recall(B)`, `metrics/mAP50(B)` and `metrics/mAP50-95(B)`, and plots mAP50 and mAP50-95 curves over epochs.
- `weights/best.pt` and `weights/last.pt`: only existence (plus the best weight's modification time from the API) is checked to indicate whether weights were produced; no model is loaded into memory.
- Optional plot files `results.png`, `labels.jpg`, `train_batch0.jpg` and `val_batch0_pred.jpg` are served at `/training/plot/<filename>`; only those whitelisted names are accepted, all others return 404.

Without `results.csv` the API returns an empty row list and the page shows an empty state. The page refreshes every 4 seconds. Endpoints: `GET /training/status`, `GET /training/series` and `GET /training/results.csv`.

## Run modes, model files and the Windows launcher

### Three launch combinations

`app/serve.py` always requires `--data <DIR>`; flags change what is enabled:

| Mode | Command essentials | Enabled capabilities | Extra prerequisites |
| --- | --- | --- | --- |
| Demo | `app/serve.py --demo --data <DIR>` | Full gate ledger with manual sources, simulated dispatch and drills, safety page with fixed mock boxes, training monitor | `requirements.txt` only |
| Full vision | `app/serve.py --data <DIR>` (optionally `--cpu`) | Real CIS detection, GeoCalib perspective, plate reading, load inspection, gate ledger, simulated and live tracking endpoints | `requirements-vision.txt`, GeoCalib, required and optional model files |
| Full vision + GPS gateway | `app/serve.py --gateway --data <DIR>` | Everything above plus a locally spawned Traccar receiver for live position ingest | `requirements-gps.txt`, Java 21, installed Traccar, `RADIUS_GPS_SITE` |

- An available CUDA device is selected by default, otherwise CPU. `--cpu` hides CUDA to force CPU. Vision mode is documented for Windows x64, preferably Python 3.11, with at least 16 GB of RAM; payload inference can be slow and memory-intensive on CPU. Install torch and torchvision from `requirements-vision.txt` in a build matching your driver, following the [PyTorch installation guide](https://pytorch.org/get-started/locally/).
- `--gateway` is valid only in vision mode. Running `serve.py` without `--demo` enters full vision mode, so missing detector weights fail at start-up instead of silently degrading.
- Start-up configures offline/local model loading (`HF_HUB_OFFLINE=1`, `YOLO_OFFLINE=1`, `YOLO_AUTOINSTALL=false`, `USE_TENSORRT=false`, `USE_SAHI=false`) and redirects caches and logs into the `--data` directory; models are not downloaded or packages installed at runtime.
- `--parent-stdin` is used by the desktop launcher: when standard input closes, the console exits and tears down its Traccar child.

### Local model checklist

Paths are relative to the **repository root**. No weights are bundled; supply trusted, authorised files and observe their licences:

| Feature | Location | Requirement and source |
| --- | --- | --- |
| Person and equipment detection (required for vision start-up) | `runs/cis_detection_full/weights/best.pt` | Your Ultralytics detector matching the CIS ten-class order; `/health` and startup reject wrong names or order |
| Automatic perspective (optional) | `app/models/geocalib/geocalib-pinhole.tar` | [GeoCalib](https://github.com/cvg/GeoCalib); also install its Python package pinned at commit `1dedb29f94fc11b896c5f572005978aeebccd67f`. Missing model makes `/safety/perspective` return 503; manual four-point calibration still works |
| Plate recognition (optional) | `app/models/plate-reader/upstream/weights/yolo26s-plate-detect.pt` and `plate_rec_color.pth` in the same directory | [YOLO26-plate](https://github.com/we0091234/yolo26-plate); missing files make plate endpoints return 503 |
| Load inspection (optional) | `app/models/payload/Qwen3-VL-2B-Instruct/` | Complete [Qwen3-VL-2B-Instruct](https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct/tree/89644892e4d85e24eaac8bacfd4f463576704203) snapshot with `model.safetensors`, config, processor and tokenizer; missing files return 503 |
| Training history (optional) | `runs/cis_detection_full/results.csv`, `weights/best.pt` | Your Ultralytics outputs, displayed read-only |

Only the detector is forced at vision-mode start-up; perspective, plate and payload models load lazily on first use. Loading a PyTorch checkpoint can execute code, so install only trusted files you are authorised to use.

### Windows desktop launcher

On Windows x64 with .NET Framework 4.x, the WinForms launcher `RADIUS.exe` can own the local console. It is compiled from `docs/desktop-source/Launcher.cs` with the system `csc.exe`:

```powershell
.\.venv\Scripts\python.exe docs/desktop-source/build_windows.py
.\RADIUS.exe
```

- The build writes a 64-bit `RADIUS.exe` to the repository root. If that file already exists the build stops with an error, so move or remove the old executable first. The launcher prefers a bundled interpreter at `engine/python/` (distribution layout) and otherwise uses the source environment's `.venv\Scripts\python.exe`.
- **It starts demo mode by default.** `RADIUS.exe --vision` starts full vision mode; `--vision --cpu` forces CPU; `--vision --gateway` also starts the GPS receiver; holding Shift at launch is equivalent to `--cpu`; `--background` starts hidden; `--stop` asks a running instance for the same data directory to exit. Only one instance may own a data directory; launching again activates the existing window and opens the console page.
- The workbench runs as a child process owned through a Windows Job object and a standard-input pipe. Closing the launcher notifies and stops the workbench and its Traccar child. Pages open in a Microsoft Edge app window when Edge is installed, otherwise in the default browser. The launcher window offers「打开工作台」「训练结果」「数据与日志」.
- The default data directory is `%LOCALAPPDATA%\RADIUS\SourceConsole`, overridden by `RADIUS_DATA_DIR`. `logs\desktop.log` captures console output and rotates to `desktop.log.previous` when it exceeds 2 MB.

## Data directory, configuration and backups

### Local storage layout

Under `--data` (or the launcher's data directory) the program creates and maintains:

| Path | Contents |
| --- | --- |
| `fleet/visits.sqlite3` | Visits, asset records and bindings, action events and load-confirmation receipts; may contain plates, OCR crops, carriers and site records |
| `gps/positions.sqlite3` | Current state of each live GPS terminal (including recent trail and alarm state) and recent geofence events |
| `gps/ingest.token` | Randomly generated bearer token for live GPS forwarding (sensitive) |
| `gps/traccar-local.xml`, `gps/traccar.log` | Local Traccar receiver configuration (contains the token) and log |
| `logs/gateway-start.log`, `logs/desktop.log` | Gateway start-up output and desktop launcher log |
| `cache/huggingface`, `cache/yolo`, `cache/torch`, `cache/mpl` | Model and plotting cache directories |
| `session.json` | Current origin, GPS port and worker PID while running; removed on exit |

In addition, training results always come from `runs/cis_detection_full/` inside the repository; browser local storage remembers the safety-radius camera height per capture device; exported safety-radius JSON is downloaded directly by the browser and not persisted by the server; the demo fleet exists only in process memory. Keep demo and operational data in separate `--data` directories so test records never mix with a real ledger. Stop the console before backing up or migrating, then copy the entire data directory rather than a single SQLite file that may be mid-write. If a token leaks, stop the receiver, delete or rotate the token and update the Traccar forwarding configuration.

### Flags and environment variables

| Name | Effect |
| --- | --- |
| `--data <DIR>` (`serve.py`, required) | Root of runtime data; after resolving it must not be inside `web/` |
| `--demo`, `--cpu`, `--gateway`, `--parent-stdin` | Demo mode, force CPU, start the GPS gateway, exit when parent stdin closes |
| `RADIUS_DATA_DIR` | Read by the desktop launcher only; overrides its default data directory |
| `RADIUS_GPS_SITE` | Required with `--gateway`; path to the authorised site JSON (the bundled sample is fictional) |

The service always binds its socket to `127.0.0.1` (preferring port 4180, otherwise an ephemeral free port) and applies `TrustedHostMiddleware` allowing only `127.0.0.1` and `localhost`. In full mode CORS allows only the current desktop origin; when run directly without that variable the development default allows `http://127.0.0.1:4173` and `http://localhost:4173`.

## HTTP API summary

All endpoints are served by the local console. Static pages live at `/`; JSON endpoints are grouped as follows. Side-effecting gate, load-confirmation and drill requests verify that `Origin` is the local console.

| Method and path | Purpose |
| --- | --- |
| `GET /health` | Health check. Demo reports the mode; vision reports status, detector filename and class list (and triggers the required detector validation) |
| `POST /safety/media`, `POST /safety/camera/frame` | Upload an image frame (multipart field `image`) for CIS ten-class detection; returns `detections` and timings. The `model` form field is echoed as an identifier only |
| `POST /safety/perspective` | Upload a frame for pinhole perspective estimation; returns `fx/fy/cx/cy/up`, errors and size. Unreliable frames return 422; missing model returns 503 |
| `POST /v2/detect` | Deprecated alias behaving like `/safety/media` |
| `POST /fleet/plates/media`, `POST /fleet/plates/camera/frame` | Upload a frame for Chinese plate recognition; returns `plate_status` and `plates[]`. The camera entry accepts an optional gate-session UUID to participate in consecutive-frame auto check-in |
| `GET /fleet/assets` | Returns selectable `kinds` and asset records including each asset's current relevant visit |
| `POST /fleet/assets/bind`, `POST /fleet/assets/unbind` | Bind or unbind `plate` (plate or `EQ-` code), `vehicle_kind` and `terminal` (plus `previous` when rebinding) |
| `GET /fleet/visits?day=YYYY-MM-DD`, `GET /fleet/visits/{id}` | List visits for a Shanghai business day, or read one visit with events, OCR evidence and linked asset |
| `POST /fleet/book`, `POST /fleet/arrivals` | Create a booking (`planned_from`, `planned_to`); register an arrival or walk-in, optionally with OCR `evidence` |
| `POST /fleet/visits/{id}/actions` | Apply a visit action: `arrive` (booked check-in), `assign`, `inspect`, `start`, `finish`, `depart` or `cancel` |
| `GET /gps/site`, `GET /gps/demo`, `POST /gps/demo/drill` | Site geometry and rules, simulated fleet snapshot, schedule an immediate random boundary drill (also available in full mode) |
| `GET /gps/live` | Latest live GPS state and last 60 events, enriched with the terminal's bound asset and a before-binding flag (full mode only) |
| `POST /gps/ingest/traccar` | Traccar JSON position forwarding, requiring the bearer token (full mode only) |
| `POST /payload/media`, `POST /payload/camera/frame` | Load inspection frame upload: multipart `image`, `target` (`truck` or `bucket`), optional normalised `roi` JSON array, `visit_id`, `offset`, etc. Returns the appearance result with a `ticket` when eligible |
| `POST /payload/visits/{id}/confirm` | JSON body `{"ticket":"…"}`; records the corresponding frame result as a visit event |
| `GET /training/status`, `GET /training/series`, `GET /training/results.csv`, `GET /training/plot/{filename}` | Training status, per-epoch metrics, raw CSV and whitelisted plot images |

## Repository layout

```text
RADIUS/
├── app/
│   ├── serve.py                    # Local service entry: ports, data dir, mode, static site, Traccar child
│   ├── config/gps-site.json        # Fictional geometry: fence, road, restricted area, pads, drill branches
│   ├── frontend/cis-console/       # Local APIs: local_api, fleet_api, gps_api, payload_api, training_monitor_api
│   ├── src/
│   │   ├── cis_classes.py          # Ten CIS names/IDs and person, machinery and vehicle sets
│   │   ├── fleet_store.py          # SQLite gate ledger and state machine
│   │   ├── fleet_assets.py         # Plate/equipment identifier normalisation and kind mapping
│   │   ├── gps_tracking.py         # Site projection, fence rules, LiveFleet persistence, Traccar token
│   │   ├── gps_demo.py             # Eight simulated vehicles, haul cycles, random boundary drills
│   │   ├── site_plates.py          # Plate detection, corner rectification, OCR, readability checks
│   │   ├── site_perspective.py     # GeoCalib automatic perspective
│   │   └── site_payload.py         # Qwen3-VL bed localisation, visibility/fill classification, description cross-check
│   ├── examples/YOLO_server_api/   # YOLO adapter: decoding, device selection, result normalisation
│   ├── third_party/yolo26_plate/   # Upstream plate OCR/decoder/double-row source with original notices
│   ├── scripts/                    # Traccar verified download, config writer and start-up script
│   └── runtime/                    # Traccar runtime directory created by the install script
├── web/                            # Static front end: index/fleet/tracking/payload/training_monitor plus scripts and styles
│   └── vendor/leaflet/             # Locally vendored Leaflet 1.9.4
├── docs/
│   ├── SETUP.md / SETUP.en.md      # Detailed model, vision and GPS setup
│   ├── desktop-source/             # Launcher.cs and build_windows.py
│   └── licenses/, CIS-Dataset-LICENSE.txt
├── requirements.txt                # Demo and base service dependencies
├── requirements-vision.txt         # Vision dependencies
├── requirements-gps.txt            # Live GPS dependencies
├── NOTICE.md / SECURITY.md / CONTRIBUTING.md / CITATION.cff
└── README.md / README.en.md
```

## Architecture and design choices

- **Local first, loopback bound.** Static pages are served by the same FastAPI process, so no front-end build step is required by default. The console listens only on `127.0.0.1` and uses no cloud database, account system or telemetry service. Ordinary read endpoints have no per-user authentication and assume a trusted local account.
- **Thin adapters, domain logic in one place.** `app/src/` holds business rules (ledger state machine, fence geometry, model post-processing); `app/frontend/cis-console/` adapts them for the local API. Heavy inference runs off the event loop in threads, guarded by locks/semaphores so concurrent requests cannot overload a model; SQLite uses WAL and explicit transactions.
- **Data separated from source.** Source code, fictional geometry and demo logic live in the repository; weights, real sites, footage, logs, tokens and ledgers are managed separately in the runtime environment according to their own licence and confidentiality requirements.
- **Demo and real paths share rules.** Simulated vehicles call the real `update_track` fence logic and the demo gate ledger is the real SQLite implementation. Only model inference is replaced in demo mode, by mock boxes or HTTP 503.
- **Media is decoded and sampled in the browser.** Video analysis starts only on user action. Face identity recognition, cross-frame person re-identification and cloud upload are not part of the current implementation.

## Limitations and known boundaries

- **The safety radius is an estimate, not a protection system.** Monocular pixel-to-metre conversion depends on a fixed camera, flat ground, correct camera-centre height and visible ground contact. Occlusion, bending or sitting posture, boxes touching frame edges, camera movement, slopes and calibration error all skew the estimate. Only measurable pairs inside the frame are counted as intrusion; undetected targets are never counted. The no-helmet reminder also comes from per-frame detection and can miss or misfire. Alerts require on-site review and must be backed by independent safety management and controls.
- **Load inspection describes visible appearance only.** Full/partial/empty labels are a visible-surface judgement from one viewpoint. They cannot be converted to tonnage, volume, density or weight, nor establish legal loading or overload. Covered beds, tarpaulins, night scenes, backlight, rain, fog, dust, distant or tiny targets lead to undetermined results or require manual box selection. Attaching a result records an observation; it does not replace weighbridges, surveying or formal inspection.
- **Positioning alerts are dispatch clues.** Geofence results depend on reported coordinates, accuracy and correct site geometry. Indoor areas, canyons, occlusion, drift, terminal clock errors or gateway faults can hide or invent crossings. Demo parameters are fictional; validate real thresholds against the site and never treat simulated data as actual vehicle position.
- **Plate recognition needs human verification.** Dirty, covered, tilted, reflective, nocturnal or special plates may be misread or partially read. Trailer plates are never auto-booked, and every automatic or manual recognition should be checked against its crop and text by gate staff before registration.
- **Not a certification or compliance conclusion.** RADIUS is an engineering aid. Its outputs do not replace qualified safety personnel, weighing and metering equipment, statutory inspection or site procedures. Deployers remain responsible for privacy, labour and data-protection obligations in their jurisdiction.

## Privacy, licensing and credits

- **Privacy and security.** The gate ledger may store plates, visits, device bindings, plate crops and carrier information; the GPS directory holds location tracks, alerts and forwarding tokens; logs and browser calibration can also reveal site details. Confirm legal basis and notice obligations, minimise collection, restrict access to data directories and backups, set retention periods and delete expired records. Report vulnerabilities through the private GitHub flow described in [SECURITY.md](SECURITY.md), using only synthetic data in reproductions; never post real plates, locations, credentials, databases, screenshots or raw logs publicly.
- **Licence.** Project source is released under the [GNU Affero General Public License v3.0 only](LICENSE) (AGPL-3.0-only). When a modified program is offered to remote users over a network, AGPL Section 13 requires a prominent offer of the complete corresponding source for that version; distributing binaries is governed by Section 6. The UI source link currently points to this repository and should be updated to the exact deployed version in modified deployments.
- **Third-party and separate assets.** Third-party components retain their own notices and licences; the full list is in [NOTICE.md](NOTICE.md): Ultralytics (AGPL-3.0 or a separate enterprise licence), YOLO26-plate (AGPL-3.0, changes noted in its NOTICE), GeoCalib (Apache-2.0 code, CC BY 4.0 weights), Traccar 6.17.0 (Apache-2.0), Qwen3-VL-2B-Instruct (Apache-2.0) and Leaflet 1.9.4 (BSD-2-Clause). The repository contains no model weights, training data, real site geometry, footage or operational databases. [CIS-Dataset](https://github.com/XZ-YAN/CIS-Dataset) is marked CC BY-NC 4.0; the right to use and distribute any trained checkpoint must be verified against its actual data sources, training conditions and permissions.

## Contributing and citation

- Reproduce with [demo mode](#quick-start-run-the-demo-first) first. Include Windows and Python versions, the affected station, steps, expected behaviour and observed behaviour. Update both language documents when interfaces, APIs or paths change. Details are in [CONTRIBUTING.md](CONTRIBUTING.md).
- If you use RADIUS, cite the repository and the commit you used; BibTeX metadata is in [CITATION.cff](CITATION.cff).
- Further reading: [local models and GPS](docs/SETUP.en.md) · [简体中文 README](README.md) · [licensing and credits](NOTICE.md) · [privacy and security](SECURITY.md).
