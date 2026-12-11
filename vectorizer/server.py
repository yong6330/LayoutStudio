#!/usr/bin/env python3
"""
LayoutStudio Floorplan Vectorizer Sidecar.

Exposes:
  - GET  /health    -> {"ok": true, "mode": "sidecar-ai" | "sidecar-cv"}
  - POST /vectorize -> {"engine": ..., "imageWidth": int, "imageHeight": int, "walls": [...], "doors": [...], "windows": [...]}

Uses Chunling1/OpenBIM-FloorPlan-AI (MIT) UNet+ResNet34 weights when OPENBIM_MODEL_PATH
is configured and loadable; otherwise falls back automatically to OpenCV HSV annotation
filtering + morphological wall/opening extraction.
"""

from __future__ import annotations

import base64
from email.parser import BytesParser
from email.policy import default as email_default_policy
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
import json
import math
import os
import sys
from typing import Any

import cv2
import numpy as np

MAX_BODY_BYTES = 16 * 1024 * 1024
DEFAULT_HOST = os.environ.get("VECTORIZER_HOST", "127.0.0.1")
DEFAULT_PORT = int(os.environ.get("VECTORIZER_PORT", "3001"))

_AI_MODEL: Any = None
_AI_TORCH: Any = None
_AI_DEVICE: str = "cpu"
_ACTIVE_MODE: str = "sidecar-cv"


def _load_openbim_model() -> None:
    global _AI_MODEL, _AI_TORCH, _AI_DEVICE, _ACTIVE_MODE
    model_path = os.environ.get("OPENBIM_MODEL_PATH", "").strip()
    if not model_path or not os.path.isfile(model_path):
        _ACTIVE_MODE = "sidecar-cv"
        return

    try:
        import segmentation_models_pytorch as smp  # type: ignore[import-not-found]
        import torch  # type: ignore[import-not-found]

        device = "cuda" if torch.cuda.is_available() else "cpu"
        model = smp.Unet(
            encoder_name="resnet34",
            encoder_weights=None,
            in_channels=3,
            classes=4,
        )

        try:
            checkpoint = torch.load(model_path, map_location=device, weights_only=True)
        except Exception:
            checkpoint = torch.load(model_path, map_location=device, weights_only=False)

        if isinstance(checkpoint, dict):
            state_dict = (
                checkpoint.get("model_state_dict")
                or checkpoint.get("state_dict")
                or checkpoint
            )
        else:
            state_dict = checkpoint

        cleaned_state = {
            (k[7:] if isinstance(k, str) and k.startswith("module.") else k): v
            for k, v in state_dict.items()
        }
        model.load_state_dict(cleaned_state, strict=False)
        model.to(device)
        model.eval()

        _AI_MODEL = model
        _AI_TORCH = torch
        _AI_DEVICE = device
        _ACTIVE_MODE = "sidecar-ai"
        print(f"[vectorizer] Loaded OpenBIM-FloorPlan-AI weights ({model_path}) on {device}", flush=True)
    except Exception as exc:
        _AI_MODEL = None
        _AI_TORCH = None
        _ACTIVE_MODE = "sidecar-cv"
        print(
            f"[vectorizer] Could not load OpenBIM weights ({exc}); using OpenCV sidecar-cv fallback",
            file=sys.stderr,
            flush=True,
        )


def _extract_image_bytes(content_type: str, body: bytes) -> bytes:
    ct_lower = content_type.lower()

    if "multipart/form-data" in ct_lower:
        header = f"Content-Type: {content_type}\r\nMIME-Version: 1.0\r\n\r\n".encode("latin-1")
        msg = BytesParser(policy=email_default_policy).parsebytes(header + body)
        for part in msg.iter_parts():
            field_name = part.get_param("name", header="content-disposition")
            if field_name == "file" or part.get_filename():
                payload = part.get_payload(decode=True)
                if payload:
                    return bytes(payload)
        raise ValueError("Missing 'file' field in multipart payload")

    if "application/json" in ct_lower:
        parsed = json.loads(body.decode("utf-8"))
        b64 = parsed.get("imageBase64") or parsed.get("image") or ""
        if not isinstance(b64, str) or not b64.strip():
            raise ValueError("Missing base64 image string")
        if "," in b64 and b64.lstrip().startswith("data:"):
            b64 = b64.split(",", 1)[1]
        return base64.b64decode(b64)

    return body


def _merge_collinear_segments(
    segments: list[dict[str, float]],
    orientation: str,
    perp_tol: float,
    gap_tol: float,
    min_opening_gap: float = 10.0,
) -> tuple[list[dict[str, float]], list[dict[str, float]]]:
    if not segments:
        return [], []

    items = []
    for seg in segments:
        if orientation == "h":
            coord = (seg["y1"] + seg["y2"]) / 2.0
            s0 = min(seg["x1"], seg["x2"])
            s1 = max(seg["x1"], seg["x2"])
        else:
            coord = (seg["x1"] + seg["x2"]) / 2.0
            s0 = min(seg["y1"], seg["y2"])
            s1 = max(seg["y1"], seg["y2"])
        items.append(
            {
                "coord": coord,
                "start": s0,
                "end": s1,
                "thicknessPx": float(seg.get("thicknessPx", 6.0)),
                "gaps": [],
                "gap_widths": [],
            }
        )

    items.sort(key=lambda it: (it["coord"], it["start"]))
    groups: list[list[dict[str, Any]]] = []
    for it in items:
        placed = False
        for g in groups:
            tol = max(perp_tol, max(g[0]["thicknessPx"], it["thicknessPx"]) * 0.85)
            if abs(g[0]["coord"] - it["coord"]) <= tol:
                g.append(it)
                placed = True
                break
        if not placed:
            groups.append([it])

    merged: list[dict[str, Any]] = []
    for g in groups:
        g.sort(key=lambda it: it["start"])
        cur = dict(g[0])
        cur["gaps"] = []
        cur["gap_widths"] = []
        weight = max(1.0, cur["end"] - cur["start"])
        for nxt in g[1:]:
            gap = nxt["start"] - cur["end"]
            if gap <= gap_tol:
                if gap >= min_opening_gap:
                    cur["gaps"].append((cur["end"] + nxt["start"]) / 2.0)
                    cur["gap_widths"].append(gap)
                nxt_w = max(1.0, nxt["end"] - nxt["start"])
                cur["coord"] = (cur["coord"] * weight + nxt["coord"] * nxt_w) / (weight + nxt_w)
                weight += nxt_w
                cur["end"] = max(cur["end"], nxt["end"])
                cur["thicknessPx"] = max(cur["thicknessPx"], nxt["thicknessPx"])
            else:
                merged.append(cur)
                cur = dict(nxt)
                cur["gaps"] = []
                cur["gap_widths"] = []
                weight = max(1.0, cur["end"] - cur["start"])
        merged.append(cur)

    result: list[dict[str, float]] = []
    openings: list[dict[str, float]] = []
    for idx, m in enumerate(merged):
        span = max(1.0, m["end"] - m["start"])
        if orientation == "h":
            result.append(
                {
                    "x1": round(m["start"], 2),
                    "y1": round(m["coord"], 2),
                    "x2": round(m["end"], 2),
                    "y2": round(m["coord"], 2),
                    "thicknessPx": round(m["thicknessPx"], 2),
                }
            )
        else:
            result.append(
                {
                    "x1": round(m["coord"], 2),
                    "y1": round(m["start"], 2),
                    "x2": round(m["coord"], 2),
                    "y2": round(m["end"], 2),
                    "thicknessPx": round(m["thicknessPx"], 2),
                }
            )
        for g_center, g_width in zip(m.get("gaps", []), m.get("gap_widths", [])):
            pos = max(0.08, min(0.92, (g_center - m["start"]) / span))
            openings.append(
                {
                    "wallIndex": idx,
                    "position": round(pos, 4),
                    "widthPx": round(g_width, 2),
                }
            )
    return result, openings


def _extract_orthogonal_walls_from_mask(
    wall_mask: np.ndarray,
    scale_back: float,
    detect_gap_openings: bool = False,
) -> tuple[list[dict[str, float]], list[dict[str, Any]]]:
    h, w = wall_mask.shape[:2]
    min_dim = min(h, w)
    min_len = max(12, int(round(min_dim * 0.07)))
    max_thick = max(16, int(round(min_dim * 0.14)))
    gap_tol = max(14.0, float(min_dim) * 0.095) if detect_gap_openings else max(6.0, float(max(h, w)) * 0.04)

    k_h = cv2.getStructuringElement(cv2.MORPH_RECT, (min_len, 2))
    k_v = cv2.getStructuringElement(cv2.MORPH_RECT, (2, min_len))

    h_mask = cv2.morphologyEx(wall_mask, cv2.MORPH_OPEN, k_h)
    v_mask = cv2.morphologyEx(wall_mask, cv2.MORPH_OPEN, k_v)

    # Retry with 1px structural kernel only if thick extraction found almost nothing
    if cv2.countNonZero(h_mask) + cv2.countNonZero(v_mask) < min_len * 2:
        k_h1 = cv2.getStructuringElement(cv2.MORPH_RECT, (max(16, min_len), 1))
        k_v1 = cv2.getStructuringElement(cv2.MORPH_RECT, (1, max(16, min_len)))
        h_mask = cv2.morphologyEx(wall_mask, cv2.MORPH_OPEN, k_h1)
        v_mask = cv2.morphologyEx(wall_mask, cv2.MORPH_OPEN, k_v1)

    h_segs: list[dict[str, float]] = []
    n_h, _, stats_h, _ = cv2.connectedComponentsWithStats(h_mask, connectivity=8)
    for i in range(1, n_h):
        x, y, bw, bh, _ = stats_h[i]
        if bw < min_len or bh > max_thick or bw < bh * 1.6:
            continue
        cy = y + (bh - 1) / 2.0
        h_segs.append(
            {
                "x1": float(x),
                "y1": cy,
                "x2": float(x + bw - 1),
                "y2": cy,
                "thicknessPx": float(max(2, bh)),
            }
        )

    v_segs: list[dict[str, float]] = []
    n_v, _, stats_v, _ = cv2.connectedComponentsWithStats(v_mask, connectivity=8)
    for i in range(1, n_v):
        x, y, bw, bh, _ = stats_v[i]
        if bh < min_len or bw > max_thick or bh < bw * 1.6:
            continue
        cx = x + (bw - 1) / 2.0
        v_segs.append(
            {
                "x1": cx,
                "y1": float(y),
                "x2": cx,
                "y2": float(y + bh - 1),
                "thicknessPx": float(max(2, bw)),
            }
        )

    merged_h, gaps_h = _merge_collinear_segments(h_segs, "h", 4.0, gap_tol)
    merged_v, gaps_v = _merge_collinear_segments(v_segs, "v", 4.0, gap_tol)

    walls: list[dict[str, float]] = []
    for seg in merged_h + merged_v:
        walls.append(
            {
                "x1": round(seg["x1"] * scale_back, 2),
                "y1": round(seg["y1"] * scale_back, 2),
                "x2": round(seg["x2"] * scale_back, 2),
                "y2": round(seg["y2"] * scale_back, 2),
                "thicknessPx": round(seg["thicknessPx"] * scale_back, 2),
            }
        )

    gap_doors: list[dict[str, Any]] = []
    if detect_gap_openings:
        for op in gaps_h:
            gap_doors.append(
                {
                    "wallIndex": int(op["wallIndex"]),
                    "position": op["position"],
                    "widthPx": round(op["widthPx"] * scale_back, 2),
                }
            )
        offset = len(merged_h)
        for op in gaps_v:
            gap_doors.append(
                {
                    "wallIndex": offset + int(op["wallIndex"]),
                    "position": op["position"],
                    "widthPx": round(op["widthPx"] * scale_back, 2),
                }
            )
    return walls, gap_doors


def _snap_openings_to_walls(
    mask: np.ndarray,
    walls: list[dict[str, float]],
    scale_back: float,
    max_dist_px: float = 28.0,
) -> list[dict[str, Any]]:
    if not walls or cv2.countNonZero(mask) == 0:
        return []

    openings: list[dict[str, Any]] = []
    n_labels, _, stats, _ = cv2.connectedComponentsWithStats(mask, connectivity=8)
    for i in range(1, n_labels):
        x, y, bw, bh, area = stats[i]
        if area < 12 or max(bw, bh) < 4:
            continue
        cx = (x + bw / 2.0) * scale_back
        cy = (y + bh / 2.0) * scale_back
        width_px = max(bw, bh) * scale_back

        best_idx = -1
        best_t = 0.5
        best_dist = max_dist_px * scale_back
        for idx, wall in enumerate(walls):
            dx = wall["x2"] - wall["x1"]
            dy = wall["y2"] - wall["y1"]
            len_sq = dx * dx + dy * dy
            if len_sq < 16.0:
                continue
            t = max(0.05, min(0.95, ((cx - wall["x1"]) * dx + (cy - wall["y1"]) * dy) / len_sq))
            px = wall["x1"] + t * dx
            py = wall["y1"] + t * dy
            dist = math.hypot(cx - px, cy - py)
            if dist <= best_dist:
                best_dist = dist
                best_idx = idx
                best_t = t

        if best_idx >= 0:
            openings.append(
                {
                    "wallIndex": best_idx,
                    "position": round(best_t, 4),
                    "widthPx": round(width_px, 2),
                }
            )
    return openings


def _vectorize_opencv(bgr: np.ndarray) -> dict[str, Any]:
    orig_h, orig_w = bgr.shape[:2]
    long_edge = max(orig_h, orig_w)
    scale = 480.0 / long_edge if long_edge > 480 else 1.0
    work_w = max(16, int(round(orig_w * scale)))
    work_h = max(16, int(round(orig_h * scale)))
    resized = cv2.resize(bgr, (work_w, work_h), interpolation=cv2.INTER_AREA) if scale < 1.0 else bgr

    hsv = cv2.cvtColor(resized, cv2.COLOR_BGR2HSV)
    _, sat, val = cv2.split(hsv)

    # HSV annotation removal: reject colored lines/furniture (high saturation) and bright backgrounds
    low_sat = (sat <= 72) | ((val <= 45) & (sat <= 110))
    dark_val = val <= 145
    wall_mask = np.where(low_sat & dark_val, 255, 0).astype(np.uint8)

    scale_back = 1.0 / scale if scale > 0 else 1.0
    walls, gap_doors = _extract_orthogonal_walls_from_mask(
        wall_mask, scale_back, detect_gap_openings=True
    )

    return {
        "engine": "sidecar-cv",
        "imageWidth": int(orig_w),
        "imageHeight": int(orig_h),
        "walls": walls,
        "doors": gap_doors,
        "windows": [],
    }


def _vectorize_openbim_ai(bgr: np.ndarray) -> dict[str, Any]:
    orig_h, orig_w = bgr.shape[:2]
    rgb = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB)

    target = 512
    scale = min(target / orig_w, target / orig_h)
    new_w = max(1, int(round(orig_w * scale)))
    new_h = max(1, int(round(orig_h * scale)))
    resized = cv2.resize(rgb, (new_w, new_h), interpolation=cv2.INTER_AREA)

    canvas = np.full((target, target, 3), 255, dtype=np.uint8)
    pad_x = (target - new_w) // 2
    pad_y = (target - new_h) // 2
    canvas[pad_y : pad_y + new_h, pad_x : pad_x + new_w] = resized

    img_f = canvas.astype(np.float32) / 255.0
    mean = np.array([0.485, 0.456, 0.406], dtype=np.float32)
    std = np.array([0.229, 0.224, 0.225], dtype=np.float32)
    norm = (img_f - mean) / std
    tensor = _AI_TORCH.from_numpy(np.transpose(norm, (2, 0, 1))).unsqueeze(0).to(_AI_DEVICE)

    with _AI_TORCH.no_grad():
        logits = _AI_MODEL(tensor)
        pred_512 = _AI_TORCH.argmax(logits, dim=1).squeeze(0).cpu().numpy().astype(np.uint8)

    pred_crop = pred_512[pad_y : pad_y + new_h, pad_x : pad_x + new_w]
    scale_back = 1.0 / scale if scale > 0 else 1.0

    wall_mask = np.where(pred_crop == 1, 255, 0).astype(np.uint8)
    window_mask = np.where(pred_crop == 2, 255, 0).astype(np.uint8)
    door_mask = np.where(pred_crop == 3, 255, 0).astype(np.uint8)

    walls, _ = _extract_orthogonal_walls_from_mask(wall_mask, scale_back)
    if len(walls) < 3:
        return _vectorize_opencv(bgr)

    doors = _snap_openings_to_walls(door_mask, walls, scale_back)
    windows = _snap_openings_to_walls(window_mask, walls, scale_back)

    return {
        "engine": "sidecar-ai",
        "imageWidth": int(orig_w),
        "imageHeight": int(orig_h),
        "walls": walls,
        "doors": doors,
        "windows": windows,
    }


def vectorize_bytes(content_type: str, body: bytes) -> dict[str, Any]:
    raw_image = _extract_image_bytes(content_type, body)
    if not raw_image:
        raise ValueError("Empty image payload")
    arr = np.frombuffer(raw_image, dtype=np.uint8)
    bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
    if bgr is None or bgr.size == 0:
        raise ValueError("Unable to decode floorplan image")

    if _AI_MODEL is not None and _AI_TORCH is not None:
        return _vectorize_openbim_ai(bgr)
    return _vectorize_opencv(bgr)


class VectorizerHandler(BaseHTTPRequestHandler):
    server_version = "LayoutStudioVectorizer/1.0"

    def _send_json(self, status: int, payload: dict[str, Any]) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self) -> None:  # noqa: N802
        if self.path.split("?", 1)[0] == "/health":
            self._send_json(200, {"ok": True, "mode": _ACTIVE_MODE})
            return
        self._send_json(404, {"error": "Not found"})

    def do_POST(self) -> None:  # noqa: N802
        if self.path.split("?", 1)[0] != "/vectorize":
            self._send_json(404, {"error": "Not found"})
            return

        try:
            content_len = int(self.headers.get("Content-Length", "0") or "0")
        except ValueError:
            self._send_json(400, {"error": "Invalid Content-Length header"})
            return
        if content_len <= 0:
            self._send_json(400, {"error": "Empty request body"})
            return
        if content_len > MAX_BODY_BYTES:
            self._send_json(413, {"error": "Payload exceeds 16MB limit"})
            return

        body = self.rfile.read(content_len)
        content_type = self.headers.get("Content-Type", "application/octet-stream")
        try:
            result = vectorize_bytes(content_type, body)
        except ValueError as exc:
            self._send_json(400, {"error": str(exc)})
            return
        except Exception as exc:
            self._send_json(500, {"error": f"Vectorization failed: {exc}"})
            return

        self._send_json(200, result)

    def log_message(self, format: str, *args: Any) -> None:
        return


def main() -> None:
    _load_openbim_model()
    server = ThreadingHTTPServer((DEFAULT_HOST, DEFAULT_PORT), VectorizerHandler)
    print(
        f"[vectorizer] Listening on http://{DEFAULT_HOST}:{DEFAULT_PORT} (mode={_ACTIVE_MODE})",
        flush=True,
    )
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
