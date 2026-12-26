"""Single-image pinhole calibration for a fixed camera over level ground."""
from math import degrees, isfinite
from pathlib import Path
from threading import Lock

import cv2
import numpy as np
import torch


WEIGHTS = Path(__file__).resolve().parents[1] / 'models/geocalib/geocalib-pinhole.tar'


class UncertainPerspective(ValueError):
    """The image does not support a usable metric ground projection."""


class SitePerspective:
    def __init__(self):
        self.model = None
        self.lock = Lock()

    def estimate(self, frame):
        h, w = frame.shape[:2]
        if min(w, h) < 96:
            raise UncertainPerspective('画面太小，请选用能看清地面和周围结构的画面。')
        scale = min(1.0, 960 / max(w, h))
        if scale < 1:
            frame = cv2.resize(frame, (round(w*scale), round(h*scale)), interpolation=cv2.INTER_AREA)
        gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
        if np.ptp(np.percentile(gray, (5, 95))) < 18 or np.count_nonzero(cv2.Canny(gray, 35, 110)) < gray.size * .001:
            raise UncertainPerspective('画面对比或结构不足，请更换清晰的作业全景或使用四点标定。')

        with self.lock, torch.no_grad():
            if self.model is None:
                from geocalib import GeoCalib
                if not WEIGHTS.is_file():
                    raise FileNotFoundError(WEIGHTS)
                self.device = 'cuda:0' if torch.cuda.is_available() else 'cpu'
                self.model = GeoCalib(weights=str(WEIGHTS)).to(self.device).eval()
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            tensor = torch.from_numpy(rgb).permute(2, 0, 1).to(self.device, torch.float32) / 255
            try:
                result = self.model.calibrate(tensor)
            except torch.linalg.LinAlgError as exc:
                raise UncertainPerspective('当前帧难以确定地平线，请更换作业全景或使用四点标定。') from exc
            camera = result['camera']
            fx, fy = (camera.f / camera.size)[0].tolist()
            cx, cy = (camera.c / camera.size)[0].tolist()
            up = result['gravity'].vec3d[0].tolist()
            angle_error = degrees(result['gravity_uncertainty'].item())
            fov_error = degrees(result['vfov_uncertainty'].item())
        values = [fx, fy, cx, cy, *up, angle_error, fov_error]
        if (not all(isfinite(v) for v in values) or min(fx, fy) <= 0 or
                not 0 < angle_error <= 4 or not 0 < fov_error <= 8):
            raise UncertainPerspective('透视估计不稳定，请选用更清晰的固定机位全景或使用四点标定。')
        # The upstream level camera has up=(0,-1,0) in OpenCV image coordinates.
        return {'method': 'geocalib-pinhole', 'fx': fx, 'fy': fy, 'cx': cx, 'cy': cy,
                'up': up, 'gravity_error_deg': angle_error, 'fov_error_deg': fov_error,
                'width': w, 'height': h}
