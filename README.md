# 16-Color QR Code

Put up to **16 links** inside **1 colorful, phone-friendly QR code** — and scan it back into individual scannable QR codes.

## Try It Live (No Download Needed)
Open the live web app directly in your browser (desktop or phone):
**https://leo24pm.github.io/16-color-qr-code/**

## Features
- **Create**: Enter **1 to 16 links** (default 8) with phone-camera-friendly defaults (`30%` error correction, `16 px` dot size). Shows exact dot-location maps for every active color alongside the combined QR code.
- **Scan & Read**: Drop a photo/screenshot, paste (`Ctrl+V`), or use your camera. Automatically detects the color palette and extracts **all 1–16 individual scannable QR codes** — each with a clickable color dot-map swap thumbnail and fullscreen **Zoom to Scan** mode.

## Running Locally (Optional Python Desktop Server)
Double-click **`launch.bat`** or run:

```powershell
python -m pip install -r requirements.txt
python app.py
```

Then open `http://127.0.0.1:8765` in your browser (press `Ctrl+C` twice to close immediately).
