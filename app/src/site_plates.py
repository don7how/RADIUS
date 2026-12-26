# RADIUS source edition, modified 2026-12-26. SPDX-License-Identifier: AGPL-3.0-only
"""Local Chinese plate reader, independent of the CIS object classes."""
import base64
import re
import threading
from pathlib import Path

import cv2
import numpy as np
import torch
from ultralytics import YOLO

from src.fleet_assets import GATE_PLATE
from third_party.yolo26_plate.double_plate_split_merge import get_split_merge
from third_party.yolo26_plate.plate_rec import get_plate_result, init_model

WEIGHTS = Path(__file__).resolve().parents[1] / 'models/plate-reader/upstream/weights'
def rectify(frame, corners, box):
    x1, y1, x2, y2 = box
    crop = frame[y1:y2, x1:x2]
    if not np.isfinite(corners).all() or not cv2.isContourConvex(corners):
        return crop, False
    tl, tr, br, bl = corners
    width = round(max(np.linalg.norm(tr-tl), np.linalg.norm(br-bl)))
    height = round(max(np.linalg.norm(bl-tl), np.linalg.norm(br-tr)))
    if not (8 <= width <= 2*crop.shape[1] and 4 <= height <= 2*crop.shape[0]):
        return crop, False
    target = np.float32([[0, 0], [width-1, 0], [width-1, height-1], [0, height-1]])
    return cv2.warpPerspective(frame, cv2.getPerspectiveTransform(corners, target), (width, height)), True


def readability(crop, number, char_scores, aligned):
    gray = cv2.cvtColor(crop, cv2.COLOR_BGR2GRAY)
    reasons = []
    if not aligned:
        reasons.append('角点不完整')
    if gray.shape[1] < 55 or gray.shape[0] < 14:
        reasons.append('车牌像素不足')
    if (gray < 35).mean() > .75 or (gray > 240).mean() > .75:
        reasons.append('过暗或反光')
    if np.percentile(gray, 90) - np.percentile(gray, 10) < 32:
        reasons.append('对比度低')
    if cv2.Laplacian(gray, cv2.CV_64F).var() < 55:
        reasons.append('细节模糊')
    if not GATE_PLATE.fullmatch(number) or not len(char_scores) or min(char_scores) < .80:
        reasons.append('字符需核对')
    return reasons


def thumbnail(crop):
    scale = min(1, 208/crop.shape[1], 96/crop.shape[0])
    small = cv2.resize(crop, (max(1, round(crop.shape[1]*scale)), max(1, round(crop.shape[0]*scale))))
    ok, jpeg = cv2.imencode('.jpg', small, [cv2.IMWRITE_JPEG_QUALITY, 85])
    return base64.b64encode(jpeg).decode('ascii') if ok else None


class SitePlateReader:
    def __init__(self):
        self.lock = threading.Lock()
        self.detector = None
        self.ocr = None

    @torch.inference_mode()
    def read(self, frame):
        with self.lock:
            if self.detector is None:
                detector_path = WEIGHTS / 'yolo26s-plate-detect.pt'
                ocr_path = WEIGHTS / 'plate_rec_color.pth'
                if not detector_path.is_file() or not ocr_path.is_file():
                    raise FileNotFoundError('请在 app/models/plate-reader/upstream/weights 放置车牌权重')
                self.device = torch.device('cuda:0' if torch.cuda.is_available() else 'cpu')
                detector = YOLO(str(detector_path))
                self.ocr = init_model(self.device, str(ocr_path), is_color=True)
                self.detector = detector
            result = self.detector.predict(frame, imgsz=640, conf=.30, iou=.5, max_det=30,
                                           device=str(self.device), verbose=False)[0]
            if result.keypoints is None:
                return []
            height, width = frame.shape[:2]
            plates = []
            for box, corners in zip(result.boxes.data.cpu().numpy(), result.keypoints.xy.cpu().numpy()):
                x1, y1 = np.maximum(0, np.floor(box[:2])).astype(int)
                x2, y2 = np.minimum([width, height], np.ceil(box[2:4])).astype(int)
                if x2-x1 < 8 or y2-y1 < 4:
                    continue
                bounds = [int(n) for n in (x1,y1,x2,y2)]
                crop, aligned = rectify(frame, corners.astype(np.float32), bounds)
                double = int(box[-1]) == 1
                roi = get_split_merge(crop) if double else crop
                number, scores, color, _ = get_plate_result(roi, self.device, self.ocr, is_color=True)
                reasons = readability(crop, number, scores, aligned)
                plates.append({
                    'number': number, 'color': color, 'layout': '双层' if double else '单层',
                    'bbox': bounds, 'confidence': round(float(scores.mean()), 4) if len(scores) else 0,
                    'readability': 'review' if reasons else 'readable', 'reasons': reasons,
                    'crop_jpeg': thumbnail(crop),
                })
            return plates
