The OCR network, decoding and double-row preparation modules here are from
[we0091234/yolo26-plate](https://github.com/we0091234/yolo26-plate/tree/72fdaaf8b6b16115fa697f4c7f1bb101a34ae0c5/plate_recognition),
revision `72fdaaf8b6b16115fa697f4c7f1bb101a34ae0c5`. See the accompanying upstream LICENSE (AGPL-3.0).
The network import in plate_rec.py uses a relative path for embedding in RADIUS.
The RADIUS source edition (2026-12-26) normalizes whitespace in plateNet.py and plate_rec.py and restricts OCR checkpoint loading to weights-only mode. Supply the detector and OCR checkpoints separately. See the project model guide.
