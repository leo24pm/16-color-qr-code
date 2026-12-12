"""
16-Color QR Code — Local Web Server
===================================
Serves the interactive 16-Color QR Code generator & reader UI.
Run with: python app.py (or double-click launch.bat)
"""

from __future__ import annotations

import argparse
import base64
import io
import json
import os
import signal
import threading
import webbrowser
from http import HTTPStatus
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

from PIL import Image

from color_qr import (
    PALETTE_2,
    PALETTE_2_NAMES,
    PALETTE_4,
    PALETTE_4_NAMES,
    PALETTE_8,
    PALETTE_8_NAMES,
    PALETTE_16,
    PALETTE_16_NAMES,
    decode_color_qr,
    encode_color_qr,
    pil_to_data_url,
)

BASE_DIR = Path(__file__).resolve().parent
STATIC_DIR = BASE_DIR / "static"


def _palette_info(palette, names, bits_width: int):
    items = []
    for idx in range(len(palette)):
        rgb = palette[idx].tolist()
        bits = format(idx, f"0{bits_width}b")
        items.append(
            {
                "index": idx,
                "bits": bits,
                "rgb": rgb,
                "hex": "#{:02x}{:02x}{:02x}".format(*rgb),
                "name": names[idx],
            }
        )
    return items


class ColorQRHandler(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:
        pass

    def _send_json(self, payload: dict, status: int = HTTPStatus.OK) -> None:
        body = json.dumps(payload).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(body)

    def _send_file(self, path: Path, content_type: str) -> None:
        if not path.is_file():
            self.send_error(HTTPStatus.NOT_FOUND, "File not found")
            return
        data = path.read_bytes()
        self.send_response(HTTPStatus.OK)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(data)))
        self.send_header("Cache-Control", "no-store")
        self.end_headers()
        self.wfile.write(data)

    def _read_json_body(self) -> dict:
        length = int(self.headers.get("Content-Length", "0"))
        if length <= 0 or length > 25 * 1024 * 1024:
            raise ValueError("Invalid or too-large request body.")
        raw = self.rfile.read(length)
        return json.loads(raw.decode("utf-8"))

    def do_GET(self) -> None:
        if self.path in ("/", "/index.html"):
            self._send_file(STATIC_DIR / "index.html", "text/html; charset=utf-8")
        elif self.path == "/api/palette":
            self._send_json(
                {
                    "palette_2": _palette_info(PALETTE_2, PALETTE_2_NAMES, 1),
                    "palette_4": _palette_info(PALETTE_4, PALETTE_4_NAMES, 2),
                    "palette_8": _palette_info(PALETTE_8, PALETTE_8_NAMES, 3),
                    "palette_16": _palette_info(PALETTE_16, PALETTE_16_NAMES, 4),
                }
            )
        elif self.path == "/api/health":
            self._send_json({"status": "ok", "app": "16-Color QR Code"})
        else:
            self.send_error(HTTPStatus.NOT_FOUND, "Not found")

    def do_POST(self) -> None:
        if self.path == "/api/encode":
            try:
                body = self._read_json_body()
                raw_mode = body.get("color_mode", None)
                color_mode = int(raw_mode) if raw_mode in (2, 4, 8, 16, "2", "4", "8", "16") else None

                if "urls" in body and isinstance(body["urls"], list):
                    urls = [str(u) for u in body["urls"]]
                else:
                    urls = [
                        str(body.get("red", "")),
                        str(body.get("green", "")),
                        str(body.get("blue", "")),
                    ]
                    if body.get("black"):
                        urls.append(str(body.get("black", "")))

                ec = str(body.get("error_correction", "H"))
                box_size = int(body.get("box_size", 16))
                box_size = max(4, min(box_size, 24))

                res = encode_color_qr(
                    urls=urls,
                    color_mode=color_mode,
                    error_correction=ec,
                    box_size=box_size,
                    border=4,
                )
                self._send_json(
                    {
                        "ok": True,
                        "combined": pil_to_data_url(res.combined_image),
                        "layers_bw": {
                            k: pil_to_data_url(img) for k, img in res.layer_bw_images.items()
                        },
                        "layers_tinted": {
                            k: pil_to_data_url(img) for k, img in res.layer_tinted_images.items()
                        },
                        "layer_order": res.layer_order,
                        "color_slices": [
                            {
                                "index": s.index,
                                "name": s.name,
                                "hex": s.hex_color,
                                "pixel_count": s.pixel_count,
                                "image": pil_to_data_url(s.image),
                            }
                            for s in res.color_slices
                        ],
                        "qr_version": res.qr_version,
                        "grid_size": res.grid_size,
                        "error_correction": res.error_correction,
                        "color_mode": res.color_mode,
                        "url_count": res.url_count,
                    }
                )
            except Exception as exc:
                self._send_json({"ok": False, "error": str(exc)}, status=HTTPStatus.BAD_REQUEST)
            return

        if self.path == "/api/decode":
            try:
                body = self._read_json_body()
                img_data = str(body.get("image", ""))
                if not img_data:
                    raise ValueError("Missing 'image' data URL or base64 string.")
                if "," in img_data:
                    img_data = img_data.split(",", 1)[1]
                raw_bytes = base64.b64decode(img_data)
                pil_img = Image.open(io.BytesIO(raw_bytes))

                mode_raw = body.get("color_mode", "auto")
                forced_mode = int(mode_raw) if str(mode_raw) in ("2", "4", "8", "16") else None

                res = decode_color_qr(pil_img, color_mode=forced_mode)
                self._send_json(
                    {
                        "ok": True,
                        "qr_version": res.qr_version,
                        "grid_size": res.grid_size,
                        "color_mode": res.color_mode,
                        "method": res.method,
                        "items": [
                            {
                                "index": item.index,
                                "label": item.label,
                                "hex_color": item.hex_color,
                                "text": item.text,
                                "decoded_ok": item.decoded_ok,
                                "scannable_bw": pil_to_data_url(item.scannable_bw_image),
                                "tinted": pil_to_data_url(item.tinted_image),
                                "pixel_map": pil_to_data_url(item.pixel_map_image)
                                if item.pixel_map_image is not None
                                else pil_to_data_url(item.tinted_image),
                            }
                            for item in res.items
                        ],
                        "layers": [
                            {
                                "key": layer.key,
                                "name": layer.name,
                                "hex_color": layer.hex_color,
                                "text": layer.text,
                                "decoded_ok": layer.decoded_ok,
                                "scannable_bw": pil_to_data_url(layer.scannable_bw_image),
                                "tinted": pil_to_data_url(layer.tinted_image),
                            }
                            for layer in res.layers
                        ],
                    }
                )
            except Exception as exc:
                self._send_json({"ok": False, "error": str(exc)}, status=HTTPStatus.BAD_REQUEST)
            return

        self.send_error(HTTPStatus.NOT_FOUND, "Not found")


def main() -> None:
    parser = argparse.ArgumentParser(description="16-Color QR Code — Generator & Reader")
    parser.add_argument("--host", default="127.0.0.1", help="Bind host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8765, help="Bind port (default: 8765)")
    parser.add_argument("--no-browser", action="store_true", help="Do not auto-open the web browser")
    args = parser.parse_args()

    server = ThreadingHTTPServer((args.host, args.port), ColorQRHandler)
    url = f"http://{args.host}:{args.port}"
    print(f"16-Color QR Code running at {url}")
    print("Press Ctrl+C twice to close immediately.")

    ctrl_c_count = {"n": 0}

    def _handle_sigint(signum, frame):
        ctrl_c_count["n"] += 1
        if ctrl_c_count["n"] >= 2:
            print("\nClosing now.")
            os._exit(0)
        print("\nPress Ctrl+C once more to close immediately.")

    signal.signal(signal.SIGINT, _handle_sigint)

    if not args.no_browser:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()

    try:
        server.serve_forever(poll_interval=0.2)
    except KeyboardInterrupt:
        os._exit(0)


if __name__ == "__main__":
    main()
