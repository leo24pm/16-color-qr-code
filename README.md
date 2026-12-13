<div align="center">

# 🎨 16-Color QR Code — Multi-Color High-Capacity QR Generator & Scanner

**Encode up to 16 links inside a single colorful, phone-scannable QR code — and decode all 16 back out directly in your browser.**

[![Try It Live](https://img.shields.io/badge/Try_It_Live-Open_Web_App-ff6b35?style=for-the-badge&logo=googlechrome&logoColor=white)](https://leo24pm.github.io/16-color-qr-code/)
[![Capacity: 16 Links](https://img.shields.io/badge/Capacity-Up_to_16_Links-8a63ff?style=for-the-badge)](#how-multi-color-qr-encoding-works)
[![Phone Camera Ready](https://img.shields.io/badge/Mobile-Camera_Scanner-2ecc71?style=for-the-badge)](#key-features)
[![License: MIT](https://img.shields.io/badge/License-MIT-00c8ff?style=for-the-badge)](LICENSE)

**[🚀 Launch Live Demo → https://leo24pm.github.io/16-color-qr-code/](https://leo24pm.github.io/16-color-qr-code/)**

</div>

---

## Overview

**16-Color QR Code** is a free, open-source **multi-color QR code generator and camera reader** that packs **1 to 16 separate links or text payloads** into one compact graphic. Designed for real-world phone screens and printed pages, it runs **100% client-side in your browser** (with an optional local Python server).

---

## How Multi-Color QR Encoding Works

Standard black-and-white QR codes store **1 bit per module** (black or white). By multiplexing independent QR layers across a **print-safe, CMYK-optimized, Gray-coded 16-color palette** (4 bits per module, `<= 220%` total ink coverage) with high error correction (`30%` Level H) and an embedded **auto-calibration swatch bar** below the QR code, a single QR image carries up to **16 separate links** — and the built-in **CIELAB ΔE** scanner measures the actual printed ink swatches to cleanly recover every layer even on weak or faded printers.

---

## Key Features

- **Multi-Link QR Generator (1–16 Links):** Enter **1 to 16 URLs** (default 8) with phone-camera-friendly defaults (`30%` error correction, `16 px` module size).
- **Per-Color Dot-Location Maps:** Displays the exact dot-location map for every active color alongside the combined 16-color QR code.
- **Browser & Phone Camera Scanner:** Upload a photo/screenshot, paste from clipboard (`Ctrl+V`), or scan live with your phone camera.
- **Print-Safe CMYK Palette & Auto-Calibration Bar:** Uses a Gray-coded 16-color CMYK-safe palette (`<= 220%` ink) paired with an automatic 16-swatch calibration bar and perceptual **CIELAB ΔE** matching so weak/faded printers, warm paper, and lighting shifts still decode cleanly.
- **Fullscreen Zoom-to-Scan:** Each extracted QR code includes a clickable color dot-map swap thumbnail and fullscreen **Zoom to Scan** view so any standard phone camera can scan individual links effortlessly.

---

## Use Cases

- **Link-in-Bio & Business Cards:** Share your portfolio, GitHub, LinkedIn, Instagram, and email in one colorful QR code.
- **Classrooms & Presentations:** Put slides, datasets, GitHub repos, and reference links into a single QR on one slide.
- **Events & Posters:** Bundle schedules, maps, tickets, and feedback forms into one eye-catching code.

---

## Run Locally (Optional Python Desktop Server)

The web app runs directly in any modern browser at **https://leo24pm.github.io/16-color-qr-code/**.

To run the optional local Python server on desktop, double-click **`launch.bat`** or run:

```powershell
git clone https://github.com/leo24pm/16-color-qr-code.git
cd 16-color-qr-code
python -m pip install -r requirements.txt
python app.py
```

Then open **http://127.0.0.1:8765** in your browser (press `Ctrl+C` twice to exit).

---

## FAQ

- **Does scanning require a backend server?** No — both creating and scanning run locally in your browser.
- **Can a regular camera app read all 16 links directly?** Standard camera apps only read 1-bit black-and-white QR codes; open this web app to split a 16-color QR back into all 1–16 individual standard scannable QR codes.
- **Can I use this in my own project?** Yes, it is open-source under the [MIT License](LICENSE).

---

## Related Projects

- **[1-Bit WebP Multi-QR](https://github.com/leo24pm/1bit-webp-multi-qr)** — Compress any photo to ultra-compact 1-bit WebP, split into 16 tiles, and encode into offline scannable QR codes ([Live Demo](https://leo24pm.github.io/1bit-webp-multi-qr/)).
- **[Particle Galaxy to 2.5D](https://github.com/leo24pm/particle-galaxy-to-2.5D)** — Turn any photo into a **1.2-million-star interactive 2.5D/3D galaxy** with client-side Depth Anything V2 AI ([Live Demo](https://leo24pm.github.io/particle-galaxy-to-2.5D/)).

## License

Released under the [MIT License](LICENSE).
