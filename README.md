<div align="center">

# 🎨 16-Color QR Code

**Pack up to 16 links inside 1 colorful, phone-friendly QR code — and scan all of them back out.**

[![Try It Live](https://img.shields.io/badge/Try_It_Live-Open_App-ff6b35?style=for-the-badge&logo=googlechrome&logoColor=white)](https://leo24pm.github.io/16-color-qr-code/)
[![16 Links in 1 QR](https://img.shields.io/badge/Capacity-Up_to_16_Links-8a63ff?style=for-the-badge)](#features)
[![Phone Friendly](https://img.shields.io/badge/Mobile-Camera_Ready-2ecc71?style=for-the-badge)](#features)
[![Zero Backend](https://img.shields.io/badge/Privacy-100%25_Client--Side-00c8ff?style=for-the-badge)](#running-locally-optional-python-desktop-server)
[![License: MIT](https://img.shields.io/badge/License-MIT-2ecc71?style=for-the-badge)](LICENSE)

**[🚀 Launch Live Demo → https://leo24pm.github.io/16-color-qr-code/](https://leo24pm.github.io/16-color-qr-code/)**

</div>

---

## Why?

Standard black-and-white QR codes store **1 bit per module** (black or white). By encoding multiple independent QR layers across a **high-contrast 16-color palette** (4 bits per module), a single compact QR graphic can hold up to **16 separate links or payloads** — while still being readable from a phone camera or screenshot.

---

## Features

- **Create (1–16 Links in 1 QR):** Enter **1 to 16 links** (default 8) with phone-camera-friendly defaults (`30%` error correction, `16 px` dot size). View exact per-color dot-location maps alongside the combined multi-color QR code.
- **Scan & Read Anywhere:** Drop a photo/screenshot, paste (`Ctrl+V`), or scan live with your phone camera.
- **Automatic Palette Recovery:** Automatically detects the color palette under real-world lighting and extracts **all 1–16 individual scannable QR codes**.
- **Built-In Zoom to Scan:** Every extracted QR code includes a clickable color dot-map swap thumbnail and fullscreen **Zoom to Scan** mode so any standard phone camera can scan individual links cleanly.

---

## Running Locally (Optional Python Desktop Server)

The live web app runs 100% in the browser, or you can run the optional local Python server:

Double-click **`launch.bat`**, or run:

```powershell
python -m pip install -r requirements.txt
python app.py
```

Then open **http://127.0.0.1:8765** in your browser (press `Ctrl+C` twice to close immediately).

---

## More Interactive Web Experiments

- **[Particle Galaxy to 2.5D](https://github.com/leo24pm/particle-galaxy-to-2.5D)** — Turn any photo into a **1.2-million-star interactive 2.5D/3D galaxy** with client-side AI depth ([Live Demo](https://leo24pm.github.io/particle-galaxy-to-2.5D/)).
