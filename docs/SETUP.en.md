# Local models and GPS

[简体中文](SETUP.md) · [Home](../README.en.md) · [Licensing and credits](../NOTICE.md)

## Vision mode

Complete demo setup first. Use Windows x64, preferably Python 3.11 and at least 16 GB of RAM. The console selects CUDA when available and otherwise uses the CPU. Load inspection can be slow and memory-intensive on a CPU. Follow [PyTorch installation instructions](https://pytorch.org/get-started/locally/) to match torch and torchvision to your driver.

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-vision.txt
.\.venv\Scripts\python.exe -m pip install "geocalib @ git+https://github.com/cvg/GeoCalib.git@1dedb29f94fc11b896c5f572005978aeebccd67f"
```

Use trusted, authorized local files. Loading a PyTorch checkpoint can execute code. Paths below are relative to the repository root.

| Feature | Local files | Source |
| --- | --- | --- |
| People and equipment detection, required for vision startup | `runs/cis_detection_full/weights/best.pt` | Supply an Ultralytics detector matching the [10-class order](../app/src/cis_classes.py) |
| Automatic perspective | `app/models/geocalib/geocalib-pinhole.tar` | [GeoCalib](https://github.com/cvg/GeoCalib) |
| Plate recognition | `app/models/plate-reader/upstream/weights/yolo26s-plate-detect.pt` and `plate_rec_color.pth` in the same directory | [YOLO26-plate](https://github.com/we0091234/yolo26-plate) |
| Load inspection | `app/models/payload/Qwen3-VL-2B-Instruct/` | Full [Qwen3-VL-2B-Instruct snapshot](https://huggingface.co/Qwen/Qwen3-VL-2B-Instruct/tree/89644892e4d85e24eaac8bacfd4f463576704203) with `model.safetensors`, configuration, processor and tokenizer files |
| Training curves | `runs/cis_detection_full/results.csv` | Your Ultralytics training log |

```powershell
.\.venv\Scripts\python.exe app/serve.py --data "$env:LOCALAPPDATA\RADIUS\Vision" --cpu
```

Omit `--cpu` for automatic device selection. The launcher equivalent is `.\RADIUS.exe --vision --cpu`. Check `/health` for the detector and class order. Optional models load on first use. Check [licensing](../NOTICE.md) before installing them.

## Workflows

- **Safety radius** — Fix the camera and enter the measured vertical height of its center above level ground. For manual calibration, enter two measured adjacent sides of a ground rectangle and select near left, near right, far right and far left. Verify against an independent measurement. Recalibrate after moving the camera.
- **Gate** — Enter a plate or an equipment ID beginning with `EQ-`. Review recognized text before registration. Bookings, arrivals, work, completion and departures are recorded by visit. Business days follow Shanghai time.
- **Load inspection** — Select truck bed or bucket and open a local file or camera. Video sampling defaults to two seconds. Draw a box to select a target in a crowded scene. Confirm a frame to attach it to an active visit. Saving a result leaves the job phase unchanged.
- **Tracking** — The demo uses a 55 m corridor on each side of the road and a 100 m radius around each pad. Two valid fixes confirm a transition. Accuracy worse than 60 m suspends evaluation. A device is offline after 120 seconds without an update. Validate parameters independently for each site.

## Live GPS

Prepare an authorized site JSON outside the repository using the [example](../app/config/gps-site.json). Coordinates use latitude then longitude in WGS84. Supply a valid fence, road, restricted polygon, two pads and drill branches. An optional local map uses `image`, `imageBounds` and `attribution`. The console displays this geometry. Keep secrets out of the site configuration.

Install Java 21 and the dependencies below. The installer checks the SHA-256 of the official Traccar 6.17.0 portable archive. Use `--archive` to supply an existing ZIP.

```powershell
.\.venv\Scripts\python.exe -m pip install -r requirements-gps.txt
.\.venv\Scripts\python.exe app/scripts/setup_traccar_gateway.py
$env:RADIUS_GPS_SITE = "$env:LOCALAPPDATA\RADIUS\site.json"
.\.venv\Scripts\python.exe app/serve.py --gateway --data "$env:LOCALAPPDATA\RADIUS\Vision"
```

Read the local OsmAnd address on the tracking page. The receiver uses port 15055 or another free port. Traccar forwards JSON to `POST /gps/ingest/traccar` using a locally generated bearer token. Use a controlled gateway for remote devices. Bind each terminal ID to the corresponding equipment in the gate ledger. See [Traccar forwarding](https://www.traccar.org/forward/) and [data protection](../SECURITY.md).
