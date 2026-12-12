# 16-Color QR Code

A phone-friendly multi-color QR code generator and reader supporting **1 to 16 URLs** inside a single QR code.

## Features
- **Generate 16-Color QR**: Enter **1 to 16 URLs** (default 8) with phone-camera-friendly defaults (`Error Correction: H (30%)`, `Module Size: 16 px`). Displays exact real-pixel-location maps for every active color alongside the combined QR code.
- **Read 16-Color QR**: Upload, drag & drop, paste (`Ctrl+V`), or capture via webcam. Automatically detects the color palette and extracts **all 1–16 individual crisp Black-on-White QR codes** ready to scan with your phone (click any QR to enlarge in fullscreen Scan Mode).

## Running the App
Double-click **`launch.bat`** or run:

```powershell
.\.venv\Scripts\python.exe app.py
```

Then open `http://127.0.0.1:8765` in your browser (opens automatically by default).
