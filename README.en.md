# RADIUS Worksite Console

[简体中文](README.md) · [Models and GPS](docs/SETUP.en.md) · [Licensing and credits](NOTICE.md) · [Privacy and security](SECURITY.md)

RADIUS is a local Windows console for construction sites. The gate ledger tracks visits and loading jobs. Dispatchers can view vehicle tracks and geofence alerts. With local models installed, the console estimates distances between people and machinery, reads Chinese license plates and checks visible loads from cameras, photos or video.

**Start with the demo.** The source checkout includes a fictional site, eight simulated vehicles and a separate gate ledger. The demo runs without model files, a GPU, Java or online maps. Verify site configuration and asset permissions before using operational data.

## Quick start

Install Python 3.11 or 3.12, Git and a modern browser on Windows 10 or 11 x64. Run in PowerShell.

```powershell
git clone https://github.com/don7how/RADIUS.git
cd RADIUS
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe app/serve.py --demo --data "$env:LOCALAPPDATA\RADIUS\Demo"
```

Open the address printed on the `RADIUS_READY` line. The service uses port 4180 or another free port if necessary. Press Ctrl+C to stop.

- **Vehicle tracking** — Open `/tracking.html`, select simulation and start a geofence drill. The simulation keeps its visits separate from the gate ledger.
- **Gate** — Open `/fleet.html` and manually check in test equipment `EQ-TEST01`. The entry persists across restarts.
- **Safety radius** — Import a test image on the home page. Demo mode draws fixed mock detections for interface and calibration exercises. Never use these results for field decisions.
- **Load inspection** — Open `/payload.html`. Local files and cameras are supported with the vision models installed. Inference endpoints return HTTP 503 in demo mode.
- **Training results** — Open `/training_monitor.html` and supply a local `runs/cis_detection_full/results.csv` to display curves.

## Windows launcher

On Windows x64 with .NET Framework 4.x, compile the launcher and start the demo. The build creates `RADIUS.exe` in the repository root. Close the launcher to stop the service. Its default data directory is `%LOCALAPPDATA%\RADIUS\SourceConsole`. Set `RADIUS_DATA_DIR` to change it.

```powershell
.\.venv\Scripts\python.exe docs/desktop-source/build_windows.py
.\RADIUS.exe
```

See the [setup guide](docs/SETUP.en.md) for vision models and GPS. Use separate directories for demonstrations and operational records. The console binds to loopback only.

## Limitations

Distance estimates depend on camera placement, the ground plane and detection quality. Alerts can miss hazards or raise false alarms. Visible load estimates cannot establish mass, volume or legal overload. Require human review and independent site safety controls.

The project code is licensed under [AGPL-3.0](LICENSE). The repository includes the application, launcher, sample configuration and third-party source with its original notices. Manage datasets, weights, site geometry, imagery, logs and operational databases separately. See [licensing and credits](NOTICE.md).

[Contributing](CONTRIBUTING.md) · [Security reporting](SECURITY.md) · [Citation](CITATION.cff)
