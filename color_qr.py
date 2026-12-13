"""
16-Color QR Code Engine
=======================
Supports phone-friendly multi-color QR codes (2, 4, 8, or 16 colors):
  - 2 Colors  (1 physical QR layer)
  - 4 Colors  (2 physical QR layers)
  - 8 Colors  (3 physical QR layers)
  - 16 Colors (4 physical QR layers) — highest capacity

Supports packing 1 to 16 URLs / payloads into a single color QR code:
  - When URL count == physical layer count (3 for 8-color, 4 for 16-color),
    each URL is stored directly as a raw QR layer with zero wrapper overhead.
  - Otherwise (1–16 URLs), URLs are distributed evenly across the physical
    color layers and unpacked by the Reader into 1–16 individual crisp,
    scannable Black-on-White QR codes.
"""

from __future__ import annotations

import base64
import io
from dataclasses import dataclass
from typing import Dict, List, Optional, Tuple

import cv2
import numpy as np
import qrcode
from PIL import Image


# Print-safe CMYK-optimized 16-color palette (Gray-coded bit order: 0000=White .. 1111=Black)
# Every closest color pair has 1-bit Hamming distance & <= 220% total CMYK ink coverage.
PALETTE_16: np.ndarray = np.array(
    [
        [255, 255, 255],  #  1 (0000): Paper White     #FFFFFF
        [193, 134, 198],  #  2 (0001): Orchid          #C186C6
        [38, 191, 240],   #  3 (0010): Process Cyan    #26BFF0
        [37, 107, 189],   #  4 (0011): Medium Blue     #256BBD
        [38, 186, 132],   #  5 (0100): Emerald Teal    #26BA84
        [235, 31, 148],   #  6 (0101): Process Magenta #EB1F94
        [37, 180, 24],    #  7 (0110): Print Green     #25B418
        [35, 23, 139],    #  8 (0111): Deep Blue       #23178B
        [242, 139, 111],  #  9 (1000): Coral Salmon    #F28B6F
        [119, 18, 52],    # 10 (1001): Burgundy        #771234
        [245, 187, 23],   # 11 (1010): Warm Yellow     #F5BB17
        [230, 29, 15],    # 12 (1011): Print Red       #E61D0F
        [129, 150, 90],   # 13 (1100): Muted Sage      #81965A
        [83, 64, 8],      # 14 (1101): Dark Espresso   #534008
        [128, 146, 16],   # 15 (1110): Olive Gold      #809210
        [0, 0, 0],        # 16 (1111): Pure Black      #000000
    ],
    dtype=np.uint8,
)

PALETTE_16_NAMES: List[str] = [
    "1. Paper White",
    "2. Orchid",
    "3. Process Cyan",
    "4. Medium Blue",
    "5. Emerald Teal",
    "6. Process Magenta",
    "7. Print Green",
    "8. Deep Blue",
    "9. Coral Salmon",
    "10. Burgundy",
    "11. Warm Yellow",
    "12. Print Red",
    "13. Muted Sage",
    "14. Dark Espresso",
    "15. Olive Gold",
    "16. Pure Black",
]

# 2-color palette (1 URL -> standard B&W QR)
PALETTE_2: np.ndarray = np.array(
    [
        [255, 255, 255],  # 0: White
        [0, 0, 0],        # 1: Black
    ],
    dtype=np.uint8,
)
PALETTE_2_NAMES: List[str] = ["White", "Black"]

# 4-color palette (pure single-ink CMYK channels: 00=White .. 11=Black)
PALETTE_4: np.ndarray = np.array(
    [
        [255, 255, 255],  # 1 (00): Paper White
        [38, 191, 240],   # 2 (01): Process Cyan
        [235, 31, 148],   # 3 (10): Process Magenta
        [0, 0, 0],        # 4 (11): Pure Black
    ],
    dtype=np.uint8,
)
PALETTE_4_NAMES: List[str] = ["1. Paper White", "2. Process Cyan", "3. Process Magenta", "4. Pure Black"]

# 8-color palette (8 corners of the CMYK ink cube: 000=White .. 111=Black)
PALETTE_8: np.ndarray = np.array(
    [
        [255, 255, 255],  # 1 (000): Paper White
        [38, 191, 240],   # 2 (001): Process Cyan
        [235, 31, 148],   # 3 (010): Process Magenta
        [35, 23, 139],    # 4 (011): Deep Blue
        [245, 187, 23],   # 5 (100): Warm Yellow
        [37, 180, 24],    # 6 (101): Print Green
        [230, 29, 15],    # 7 (110): Print Red
        [0, 0, 0],        # 8 (111): Pure Black
    ],
    dtype=np.uint8,
)
PALETTE_8_NAMES: List[str] = [
    "1. Paper White",
    "2. Process Cyan",
    "3. Process Magenta",
    "4. Deep Blue",
    "5. Warm Yellow",
    "6. Print Green",
    "7. Print Red",
    "8. Pure Black",
]

# Calibration bar geometry in QR-module units (below the bottom edge of the QR square)
CAL_GAP_MOD: float = 1.5
CAL_H_MOD: float = 2.0
CAL_BOTTOM_BORDER: float = 5.0


def _rgb_array_to_lab(rgb: np.ndarray) -> np.ndarray:
    """Convert an array of RGB values (..., 3) in [0, 255] to float32 CIELAB (L* in 0..100, a*, b* in -128..127)."""
    orig_shape = rgb.shape
    u8 = np.clip(np.round(rgb), 0, 255).astype(np.uint8).reshape(-1, 1, 3)
    lab = cv2.cvtColor(u8[:, :, ::-1], cv2.COLOR_BGR2LAB).reshape(orig_shape).astype(np.float32)
    lab[..., 0] *= 100.0 / 255.0
    lab[..., 1] -= 128.0
    lab[..., 2] -= 128.0
    return lab

LAYER_META_2 = [
    {"key": "black", "name": "Black Layer", "bit": 0, "color": (20, 20, 20), "hex": "#94a3b8"},
]

LAYER_META_4 = [
    {"key": "red", "name": "Red Layer", "bit": 1, "color": (215, 55, 55), "hex": "#ef4444"},
    {"key": "blue", "name": "Blue Layer", "bit": 0, "color": (70, 95, 215), "hex": "#3b82f6"},
]

LAYER_META_8 = [
    {"key": "red", "name": "Red Layer", "bit": 2, "color": (215, 55, 55), "hex": "#ef4444"},
    {"key": "green", "name": "Green Layer", "bit": 1, "color": (55, 175, 70), "hex": "#22c55e"},
    {"key": "blue", "name": "Blue Layer", "bit": 0, "color": (70, 95, 215), "hex": "#3b82f6"},
]

LAYER_META_16 = [
    {"key": "red", "name": "Red Layer", "bit": 3, "color": (215, 55, 55), "hex": "#ef4444"},
    {"key": "green", "name": "Green Layer", "bit": 2, "color": (55, 175, 70), "hex": "#22c55e"},
    {"key": "blue", "name": "Blue Layer", "bit": 1, "color": (70, 95, 215), "hex": "#3b82f6"},
    {"key": "black", "name": "Black Layer", "bit": 0, "color": (20, 20, 20), "hex": "#94a3b8"},
]

ERROR_LEVELS = {
    "L": qrcode.constants.ERROR_CORRECT_L,
    "M": qrcode.constants.ERROR_CORRECT_M,
    "Q": qrcode.constants.ERROR_CORRECT_Q,
    "H": qrcode.constants.ERROR_CORRECT_H,
}

PACK_PREFIX = "CQR1|"
EMPTY_MARKER = "CQR_EMPTY"


@dataclass
class ColorSlice:
    index: int
    name: str
    hex_color: str
    pixel_count: int
    image: Image.Image


@dataclass
class EncodeResult:
    combined_image: Image.Image
    layer_bw_images: Dict[str, Image.Image]
    layer_tinted_images: Dict[str, Image.Image]
    layer_order: List[dict]
    color_slices: List[ColorSlice]
    qr_version: int
    grid_size: int
    error_correction: str
    color_mode: int  # 2, 4, 8, or 16
    url_count: int


@dataclass
class DecodedLayer:
    key: str
    name: str
    hex_color: str
    text: Optional[str]
    decoded_ok: bool
    scannable_bw_image: Image.Image
    tinted_image: Image.Image


@dataclass
class ExtractedItem:
    index: int  # 1-based
    label: str
    hex_color: str
    text: Optional[str]
    decoded_ok: bool
    scannable_bw_image: Image.Image
    tinted_image: Image.Image
    pixel_map_image: Optional[Image.Image] = None


@dataclass
class DecodeResult:
    items: List[ExtractedItem]
    layers: List[DecodedLayer]
    grid_size: int
    qr_version: int
    color_mode: int  # 8 or 16
    method: str
    rectified_image: Image.Image


def _make_qr_matrix(data: str, version: Optional[int], ec_level: int) -> Tuple[np.ndarray, int]:
    """Generate a binary QR module matrix (True = dark module) without border."""
    qr = qrcode.QRCode(
        version=version,
        error_correction=ec_level,
        box_size=1,
        border=0,
    )
    qr.add_data(data)
    qr.make(fit=(version is None))
    mat = np.array(qr.get_matrix(), dtype=bool)
    return mat, qr.version


def _render_binary_qr(
    matrix: np.ndarray,
    box_size: int = 10,
    border: int = 4,
    dark_color: Tuple[int, int, int] = (0, 0, 0),
    light_color: Tuple[int, int, int] = (255, 255, 255),
) -> Image.Image:
    """Render a boolean QR matrix to a crisp PIL RGB Image."""
    n = matrix.shape[0]
    total = n + 2 * border
    canvas = np.full((total, total, 3), light_color, dtype=np.uint8)
    canvas[border : border + n, border : border + n][matrix] = dark_color
    img = Image.fromarray(canvas, mode="RGB")
    if box_size > 1:
        img = img.resize((total * box_size, total * box_size), resample=Image.Resampling.NEAREST)
    return img


def _render_text_as_scannable_qr(
    text: str,
    box_size: int = 10,
    border: int = 4,
    dark_color: Tuple[int, int, int] = (0, 0, 0),
) -> Image.Image:
    """Generate a fresh, standalone crisp QR image for a single extracted URL/text."""
    mat, _ = _make_qr_matrix(text, version=None, ec_level=qrcode.constants.ERROR_CORRECT_M)
    return _render_binary_qr(mat, box_size=box_size, border=border, dark_color=dark_color)


def _pack_urls_into_layers(urls: List[str], num_layers: int) -> List[str]:
    """
    Pack 1..16 URLs (including empty strings) into `num_layers` physical QR layer strings.
    If len(urls) == num_layers and all URLs are non-empty, store raw URLs directly.
    Otherwise, distribute round-robin with compact `CQR1|<idx>:<escaped_url>` format
    so even empty fields decode cleanly with zero ambiguity.
    """
    if len(urls) == num_layers and all(u != "" for u in urls):
        return list(urls)

    buckets: List[List[Tuple[int, str]]] = [[] for _ in range(num_layers)]
    for i, url in enumerate(urls):
        buckets[i % num_layers].append((i + 1, url))

    layer_strings: List[str] = []
    for bucket in buckets:
        if not bucket:
            layer_strings.append(EMPTY_MARKER)
        else:
            lines = []
            for idx, text in bucket:
                safe = text.replace("\\", "\\\\").replace("\n", "\\n").replace("\r", "")
                lines.append(f"{idx}:{safe}")
            layer_strings.append(PACK_PREFIX + "\n".join(lines))
    return layer_strings


def _render_color_pixel_map(
    indices: np.ndarray,
    palette: np.ndarray,
    color_idx: int,
    color_mode: int,
    struct_mask: np.ndarray,
) -> Image.Image:
    """Render the exact real-pixel-location map for a single palette color."""
    n = indices.shape[0]
    rgb_val = tuple(int(v) for v in palette[color_idx])
    mask = (indices == color_idx) & (~struct_mask) if color_mode > 2 else (indices == color_idx)
    luma = 0.299 * rgb_val[0] + 0.587 * rgb_val[1] + 0.114 * rgb_val[2]
    bg_color = (242, 245, 250) if luma < 90 else (20, 26, 39)
    slice_box = 6 if n >= 41 else 8
    return _render_binary_qr(
        mask,
        box_size=slice_box,
        border=2,
        dark_color=rgb_val,
        light_color=bg_color,
    )


def _unpack_items_from_layers(
    layers: List[DecodedLayer],
    indices: Optional[np.ndarray] = None,
    palette: Optional[np.ndarray] = None,
    color_mode: int = 8,
) -> List[ExtractedItem]:
    """
    Unpack 1..16 ExtractedItems from the decoded physical layers.
    - If layers use raw mode (no PACK_PREFIX and no EMPTY_MARKER), return 1 item per layer
      using the directly reconstructed QR image.
    - If layers use PACK_PREFIX, unpack all indexed URLs in order and render a crisp
      standalone scannable QR code for each URL!
    """
    uses_packing = any(
        (l.text is not None and (l.text.startswith(PACK_PREFIX) or l.text == EMPTY_MARKER))
        for l in layers
    )

    struct_mask = _structural_mask_and_bits(indices.shape[0])[0] if indices is not None else None

    def _make_pmap(one_based_idx: int) -> Optional[Image.Image]:
        if indices is None or palette is None or struct_mask is None:
            return None
        c_idx = (one_based_idx - 1) % len(palette)
        return _render_color_pixel_map(indices, palette, c_idx, color_mode, struct_mask)

    if not uses_packing:
        return [
            ExtractedItem(
                index=i + 1,
                label=f"QR #{i + 1}",
                hex_color="#{:02X}{:02X}{:02X}".format(*PALETTE_16[i % len(PALETTE_16)].tolist()),
                text=l.text,
                decoded_ok=l.decoded_ok,
                scannable_bw_image=l.scannable_bw_image,
                tinted_image=l.tinted_image,
                pixel_map_image=_make_pmap(i + 1),
            )
            for i, l in enumerate(layers)
        ]

    # Unpack indexed entries across all decoded layers using exact PALETTE_16 colors & names
    palette_accents = ["#{:02X}{:02X}{:02X}".format(*rgb.tolist()) for rgb in PALETTE_16]
    unpacked: List[Tuple[int, str]] = []
    for l in layers:
        if not l.decoded_ok or not l.text or l.text == EMPTY_MARKER:
            continue
        if l.text.startswith(PACK_PREFIX):
            body = l.text[len(PACK_PREFIX) :]
            for line in body.split("\n"):
                if ":" not in line:
                    continue
                idx_str, raw_val = line.split(":", 1)
                try:
                    idx = int(idx_str)
                except ValueError:
                    continue
                val = raw_val.replace("\\n", "\n").replace("\\\\", "\\")
                unpacked.append((idx, val))
        else:
            unpacked.append((len(unpacked) + 1, l.text))

    unpacked.sort(key=lambda pair: pair[0])

    items: List[ExtractedItem] = []
    for idx, text in unpacked:
        hex_c = palette_accents[(idx - 1) % len(palette_accents)]
        rgb_c = tuple(int(hex_c[j : j + 2], 16) for j in (1, 3, 5))
        bw_img = _render_text_as_scannable_qr(text, box_size=10, border=4, dark_color=(0, 0, 0))
        tinted_img = _render_text_as_scannable_qr(text, box_size=8, border=4, dark_color=rgb_c)
        items.append(
            ExtractedItem(
                index=idx,
                label=f"QR #{idx}",
                hex_color=hex_c,
                text=text,
                decoded_ok=True,
                scannable_bw_image=bw_img,
                tinted_image=tinted_img,
                pixel_map_image=_make_pmap(idx),
            )
        )
    return items


def auto_color_mode_for_count(url_count: int) -> int:
    """Choose the most phone-friendly color depth automatically for 1..16 URLs."""
    if url_count <= 1:
        return 2
    if url_count == 2:
        return 4
    if url_count <= 8:
        return 8
    return 16


def _structural_mask_and_bits(n: int) -> Tuple[np.ndarray, np.ndarray]:
    """
    Return (struct_mask, struct_bits) for ALL fixed non-data QR structural patterns:
      - Three 8x8 corner Finder + Separator regions
      - All 5x5 Alignment Patterns (the smaller bullseye squares in Version 2+)
      - Row 6 & Col 6 Timing Patterns
      - The fixed dark module at (n - 8, 8)
    None of these modules contain any URL data; painting them Pure Black on Pure White
    keeps every color map 100% pure data pixels and improves camera alignment.
    """
    mask = np.zeros((n, n), dtype=bool)
    bits = np.zeros((n, n), dtype=bool)

    # 1. Three 8x8 corner Finder + Separator regions
    finder = np.array(
        [
            [1, 1, 1, 1, 1, 1, 1],
            [1, 0, 0, 0, 0, 0, 1],
            [1, 0, 1, 1, 1, 0, 1],
            [1, 0, 1, 1, 1, 0, 1],
            [1, 0, 1, 1, 1, 0, 1],
            [1, 0, 0, 0, 0, 0, 1],
            [1, 1, 1, 1, 1, 1, 1],
        ],
        dtype=bool,
    )
    mask[0:8, 0:8] = True
    mask[0:8, n - 8 : n] = True
    mask[n - 8 : n, 0:8] = True
    bits[0:7, 0:7] = finder
    bits[0:7, n - 7 : n] = finder
    bits[n - 7 : n, 0:7] = finder

    # 2. All 5x5 Alignment Patterns
    version = (n - 21) // 4 + 1
    if 2 <= version <= 40:
        align_pat = np.array(
            [
                [1, 1, 1, 1, 1],
                [1, 0, 0, 0, 1],
                [1, 0, 1, 0, 1],
                [1, 0, 0, 0, 1],
                [1, 1, 1, 1, 1],
            ],
            dtype=bool,
        )
        positions = qrcode.util.pattern_position(version)
        for r in positions:
            for c in positions:
                if (r < 8 and c < 8) or (r < 8 and c >= n - 8) or (r >= n - 8 and c < 8):
                    continue
                mask[r - 2 : r + 3, c - 2 : c + 3] = True
                bits[r - 2 : r + 3, c - 2 : c + 3] = align_pat

    # 3. Timing Patterns (row 6 and col 6 between finders)
    for i in range(8, n - 8):
        if not mask[6, i]:
            mask[6, i] = True
            bits[6, i] = (i % 2 == 0)
        if not mask[i, 6]:
            mask[i, 6] = True
            bits[i, 6] = (i % 2 == 0)

    # 4. Fixed dark module at (n - 8, 8)
    mask[n - 8, 8] = True
    bits[n - 8, 8] = True

    return mask, bits


def _finder_region_mask(n: int) -> np.ndarray:
    """Boolean mask of the three 8x8 corner finder+separator regions."""
    mask = np.zeros((n, n), dtype=bool)
    mask[0:8, 0:8] = True
    mask[0:8, n - 8 : n] = True
    mask[n - 8 : n, 0:8] = True
    return mask


def _standard_finder_bits(n: int) -> np.ndarray:
    """Boolean matrix of the standard 7x7 finder pattern dark modules in the three corners."""
    _, bits = _structural_mask_and_bits(n)
    return bits & _finder_region_mask(n)


def encode_color_qr(
    urls: List[str],
    color_mode: Optional[int] = None,
    error_correction: str = "H",
    box_size: int = 16,
    border: int = 4,
) -> EncodeResult:
    """
    Generate a phone-friendly multi-color QR code containing 1 to 16 URLs.
    Automatically selects 2, 4, 8, or 16 colors when `color_mode` is None.
    """
    cleaned_urls = [u.strip() for u in urls]
    if not cleaned_urls:
        cleaned_urls = [""]
    if len(cleaned_urls) > 16:
        raise ValueError("Maximum 16 URLs supported.")

    if color_mode not in (2, 4, 8, 16):
        color_mode = auto_color_mode_for_count(len(cleaned_urls))

    ec_key = error_correction.upper()
    if ec_key not in ERROR_LEVELS:
        ec_key = "M"
    ec_const = ERROR_LEVELS[ec_key]

    meta_map = {2: LAYER_META_2, 4: LAYER_META_4, 8: LAYER_META_8, 16: LAYER_META_16}
    pal_map = {2: PALETTE_2, 4: PALETTE_4, 8: PALETTE_8, 16: PALETTE_16}
    layer_meta = meta_map[color_mode]
    palette = pal_map[color_mode]
    num_layers = len(layer_meta)

    layer_payloads = _pack_urls_into_layers(cleaned_urls, num_layers)

    # Step 1: Find shared QR version that fits all physical layers
    max_version = 1
    for payload in layer_payloads:
        _, v = _make_qr_matrix(payload, version=None, ec_level=ec_const)
        if v > max_version:
            max_version = v

    # Step 2: Generate all physical layer matrices at the shared version
    matrices: List[np.ndarray] = []
    for payload in layer_payloads:
        mat, _ = _make_qr_matrix(payload, version=max_version, ec_level=ec_const)
        matrices.append(mat)

    n = matrices[0].shape[0]

    # Step 3: Combine into bit-index grid -> 8-color or 16-color image
    indices = np.zeros((n, n), dtype=np.uint8)
    for meta, mat in zip(layer_meta, matrices):
        indices |= mat.astype(np.uint8) << meta["bit"]

    color_grid = palette[indices].copy()

    # Paint ALL fixed non-data structural patterns (7x7 corner finders, 5x5 alignment squares,
    # timing lines) as Pure Black on Pure White so zero big squares appear in any color map.
    struct_mask, struct_bits = _structural_mask_and_bits(n)
    color_grid[struct_mask & struct_bits] = (0, 0, 0)
    color_grid[struct_mask & (~struct_bits)] = (255, 255, 255)

    include_cal = color_mode > 2
    bottom_border = CAL_BOTTOM_BORDER if include_cal else float(border)
    total_w = (n + 2 * border) * box_size
    total_h = int(round((n + border + bottom_border) * box_size))
    out_arr = np.full((total_h, total_w, 3), 255, dtype=np.uint8)

    qr_px = n * box_size
    qr_resized = np.array(
        Image.fromarray(color_grid, mode="RGB").resize((qr_px, qr_px), resample=Image.Resampling.NEAREST),
        dtype=np.uint8,
    )
    b_px = border * box_size
    out_arr[b_px : b_px + qr_px, b_px : b_px + qr_px] = qr_resized

    if include_cal:
        bar_y0 = int(round((border + n + CAL_GAP_MOD) * box_size))
        bar_y1 = int(round((border + n + CAL_GAP_MOD + CAL_H_MOD) * box_size))
        m = len(palette)
        for k in range(m):
            sx0 = b_px + int(round((k * qr_px) / m))
            sx1 = b_px + int(round(((k + 1) * qr_px) / m))
            out_arr[bar_y0:bar_y1, sx0:max(sx0 + 1, sx1)] = palette[k]

    combined_img = Image.fromarray(out_arr, mode="RGB")

    # Step 4: Render individual physical layer previews
    layer_bw: Dict[str, Image.Image] = {}
    layer_tinted: Dict[str, Image.Image] = {}
    preview_box = max(6, min(box_size, 10))
    for meta, mat in zip(layer_meta, matrices):
        layer_bw[meta["key"]] = _render_binary_qr(mat, box_size=preview_box, border=4, dark_color=(0, 0, 0))
        layer_tinted[meta["key"]] = _render_binary_qr(mat, box_size=preview_box, border=4, dark_color=meta["color"])

    # Step 5: Render exact real-pixel-location map for EVERY color in the active palette
    # (excluding all Black/White structural patterns so each color map shows pure data pixels).
    names_map = {
        2: PALETTE_2_NAMES,
        4: PALETTE_4_NAMES,
        8: PALETTE_8_NAMES,
        16: PALETTE_16_NAMES,
    }
    pal_names = names_map[color_mode]
    slice_box = 4 if n >= 41 else 6
    data_region = ~struct_mask
    color_slices: List[ColorSlice] = []
    for idx in range(len(palette)):
        rgb_val = tuple(int(v) for v in palette[idx])
        mask = (indices == idx) & data_region if color_mode > 2 else (indices == idx)
        pix_count = int(np.sum(mask))
        # Choose high-contrast background so both White/Yellow AND Black/Dark colors pop clearly
        luma = 0.299 * rgb_val[0] + 0.587 * rgb_val[1] + 0.114 * rgb_val[2]
        bg_color = (242, 245, 250) if luma < 90 else (20, 26, 39)
        slice_img = _render_binary_qr(
            mask,
            box_size=slice_box,
            border=2,
            dark_color=rgb_val,
            light_color=bg_color,
        )
        color_slices.append(
            ColorSlice(
                index=idx,
                name=pal_names[idx],
                hex_color="#{:02x}{:02x}{:02x}".format(*rgb_val),
                pixel_count=pix_count,
                image=slice_img,
            )
        )

    return EncodeResult(
        combined_image=combined_img,
        layer_bw_images=layer_bw,
        layer_tinted_images=layer_tinted,
        layer_order=[{"key": m["key"], "name": m["name"], "hex": m["hex"]} for m in layer_meta],
        color_slices=color_slices,
        qr_version=max_version,
        grid_size=n,
        error_correction=ec_key,
        color_mode=color_mode,
        url_count=len(cleaned_urls),
    )


def _is_valid_qr_size(n: int) -> bool:
    return 21 <= n <= 177 and (n - 21) % 4 == 0


def _snap_qr_size(est_n: float) -> int:
    version = max(1, min(40, round((est_n - 21.0) / 4.0) + 1))
    return 21 + 4 * (version - 1)


def _estimate_grid_size_from_finder(qr_rgb: np.ndarray) -> Optional[int]:
    """
    Estimate QR grid dimension N from the top-left 7x7 finder pattern.
    Uses RGB color distance to the top-left corner pixel (guaranteed finder-ON color)
    so it works for ANY color palette regardless of grayscale luminance.
    """
    h, w = qr_rgb.shape[:2]
    if h < 21 or w < 21:
        return None

    # Top-left module is always finder-ON (index 11..1). Measure RGB distance to it.
    patch_sz = max(2, min(6, w // 60))
    ref_rgb = np.median(qr_rgb[:patch_sz, :patch_sz].reshape(-1, 3), axis=0).astype(np.float32)
    dist_map = np.sqrt(np.sum((qr_rgb.astype(np.float32) - ref_rgb[None, None, :]) ** 2, axis=-1))

    # Build a binary mask of "matches finder-ON color" using adaptive distance threshold
    roi = dist_map[: min(h, int(h * 0.35)), : min(w, int(w * 0.35))]
    hi_d = float(np.percentile(roi, 85))
    thresh = max(35.0, min(95.0, hi_d * 0.45))
    dark = dist_map < thresh

    # Scan horizontal runs starting near x=0 across the top-left finder pattern
    # to locate the exact 1:1:3:1:1 finder bar without data-area false positives.
    candidates: List[float] = []
    max_y = min(h, int(h * 0.35))
    max_x = min(w, int(w * 0.45))
    max_start_x = max(3, int(w * 0.04))

    for y in range(0, max_y):
        row = dark[y, :max_x]
        if not np.any(row):
            continue
        changes = np.flatnonzero(row[1:] != row[:-1]) + 1
        starts = np.concatenate(([0], changes))
        ends = np.concatenate((changes, [len(row)]))
        lengths = ends - starts
        vals = row[starts]

        for i in range(len(vals) - 4):
            if starts[i] > max_start_x:
                break
            if vals[i] and (not vals[i + 1]) and vals[i + 2] and (not vals[i + 3]) and vals[i + 4]:
                r0, r1, r2, r3, r4 = lengths[i : i + 5]
                total_w = r0 + r1 + r2 + r3 + r4
                if total_w < 7:
                    continue
                u = total_w / 7.0
                if (
                    abs(r0 - u) <= 0.65 * u
                    and abs(r1 - u) <= 0.65 * u
                    and abs(r2 - 3 * u) <= 1.2 * u
                    and abs(r3 - u) <= 0.65 * u
                    and abs(r4 - u) <= 0.65 * u
                ):
                    candidates.append(w / u)

    if not candidates:
        return None

    return _snap_qr_size(float(np.median(candidates)))


def _verify_finder_patterns(mat: np.ndarray) -> float:
    """Score how well a binary N x N matrix matches the 3 standard 7x7 QR finder patterns."""
    n = mat.shape[0]
    if n < 21:
        return 0.0

    finder = np.array(
        [
            [1, 1, 1, 1, 1, 1, 1],
            [1, 0, 0, 0, 0, 0, 1],
            [1, 0, 1, 1, 1, 0, 1],
            [1, 0, 1, 1, 1, 0, 1],
            [1, 0, 1, 1, 1, 0, 1],
            [1, 0, 0, 0, 0, 0, 1],
            [1, 1, 1, 1, 1, 1, 1],
        ],
        dtype=bool,
    )
    tl = mat[0:7, 0:7]
    tr = mat[0:7, n - 7 : n]
    bl = mat[n - 7 : n, 0:7]
    matches = np.sum(tl == finder) + np.sum(tr == finder) + np.sum(bl == finder)
    return float(matches) / (3 * 49)


def _crop_aligned_qr(rgb: np.ndarray) -> Optional[Tuple[np.ndarray, Tuple[int, int, int, int], bool]]:
    """Fast path for digital / axis-aligned color QR images (with or without bottom calibration bar)."""
    h_img, w_img = rgb.shape[:2]
    corners = np.array([
        rgb[min(2, h_img - 1), min(2, w_img - 1)],
        rgb[min(2, h_img - 1), max(0, w_img - 3)],
        rgb[max(0, h_img - 3), min(2, w_img - 1)],
        rgb[max(0, h_img - 3), max(0, w_img - 3)],
    ])
    bg_thresh = max(120, int(np.median(corners.min(axis=1))) - 28)

    min_ch = rgb.min(axis=2)
    non_white = min_ch < bg_thresh
    ys, xs = np.where(non_white)
    if len(ys) == 0:
        return None

    y0, y1 = int(ys.min()), int(ys.max()) + 1
    x0, x1 = int(xs.min()), int(xs.max()) + 1
    bh, bw = y1 - y0, x1 - x0
    if bh < 21 or bw < 21:
        return None

    # Check QR + bottom calibration bar FIRST (catches V1..V40 where bh/bw is 1.02..1.38)
    h_ratio = bh / float(bw)
    if 1.015 <= h_ratio <= 1.38 and (y0 + bw) <= h_img:
        return rgb[y0 : y0 + bw, x0 : x0 + bw], (x0, y0, bw, bw), True

    aspect = bw / float(bh)
    if 0.88 <= aspect <= 1.12:
        return rgb[y0:y1, x0:x1], (x0, y0, bw, bh), False

    return None


def _sample_calibration_bar(
    src_rgb: np.ndarray,
    qr_rect: Optional[Tuple[int, int, int, int]],
    grid_size: int,
    num_colors: int,
) -> Optional[np.ndarray]:
    """Sample the printed color calibration bar directly below the QR square."""
    if qr_rect is None or num_colors <= 2:
        return None
    h_img, w_img = src_rgb.shape[:2]
    qx, qy, qw, qh = qr_rect
    mod = qw / float(grid_size)
    bar_y0 = int(round(qy + qh + CAL_GAP_MOD * mod))
    bar_y1 = int(round(qy + qh + (CAL_GAP_MOD + CAL_H_MOD) * mod))
    if bar_y0 < 0 or bar_y1 > h_img or (bar_y1 - bar_y0) < 2:
        return None

    bar_h = bar_y1 - bar_y0
    sy0 = max(0, int(round(bar_y0 + 0.25 * bar_h)))
    sy1 = min(h_img, max(sy0 + 1, int(round(bar_y0 + 0.75 * bar_h))))
    measured = np.zeros((num_colors, 3), dtype=np.float32)

    for k in range(num_colors):
        x0 = qx + (k * qw) / float(num_colors)
        x1 = qx + ((k + 1) * qw) / float(num_colors)
        cx0 = max(0, int(round(x0 + 0.25 * (x1 - x0))))
        cx1 = min(w_img, max(cx0 + 1, int(round(x0 + 0.75 * (x1 - x0)))))
        patch = src_rgb[sy0:sy1, cx0:cx1]
        if patch.size == 0:
            return None
        measured[k] = np.median(patch.reshape(-1, 3), axis=0)

    # Sanity check: swatch 0 (Paper White) must be noticeably brighter than swatch last (Pure Black)
    luma_0 = 0.299 * measured[0, 0] + 0.587 * measured[0, 1] + 0.114 * measured[0, 2]
    luma_last = 0.299 * measured[-1, 0] + 0.587 * measured[-1, 1] + 0.114 * measured[-1, 2]
    if (luma_0 - luma_last) < 35.0:
        return None

    return measured


def _rectify_with_opencv(rgb: np.ndarray) -> Optional[Tuple[np.ndarray, np.ndarray, Tuple[int, int, int, int]]]:
    """Fallback path for photos / webcam captures / rotated images across any color palette.
    Returns (qr_square_rgb, extended_warped_rgb, qr_rect) so the bottom calibration bar is preserved."""
    bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)
    detector = cv2.QRCodeDetector()
    gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
    clahe = cv2.createCLAHE(clipLimit=2.0, tileGridSize=(8, 8))
    enhanced = clahe.apply(gray)

    # With Pure Black-on-White finder corners, bgr/gray/enhanced lock on immediately!
    # Keep palette finder masks as fallback for legacy images.
    candidates: List[np.ndarray] = [bgr, gray, enhanced]
    rgb_f = rgb.astype(np.float32)
    for finder_rgb in (PALETTE_16[-1], PALETTE_8[-1], PALETTE_4[-1]):
        ref = finder_rgb.astype(np.float32)
        dist = np.sqrt(np.sum((rgb_f - ref[None, None, :]) ** 2, axis=-1))
        mask_img = np.where(dist < 85.0, 0, 255).astype(np.uint8)
        candidates.append(mask_img)

    for candidate in candidates:
        ok, points = detector.detect(candidate)
        if ok and points is not None and points.shape[-2:] == (4, 2):
            pts = points.reshape(4, 2).astype(np.float32)
            side = int(
                max(
                    np.linalg.norm(pts[0] - pts[1]),
                    np.linalg.norm(pts[1] - pts[2]),
                    np.linalg.norm(pts[2] - pts[3]),
                    np.linalg.norm(pts[3] - pts[0]),
                )
            )
            side = max(side, 420)
            dst = np.array(
                [[0, 0], [side - 1, 0], [side - 1, side - 1], [0, side - 1]],
                dtype=np.float32,
            )
            M = cv2.getPerspectiveTransform(pts, dst)
            ext_h = int(round(side * 1.28))
            warped_ext = cv2.warpPerspective(rgb, M, (side, ext_h), flags=cv2.INTER_LINEAR)
            return warped_ext[:side, :side], warped_ext, (0, 0, side, side)

    return None


def _sample_and_classify(
    qr_rgb: np.ndarray,
    grid_size: int,
    palette: np.ndarray,
    normalize_wb: bool = False,
    measured_palette: Optional[np.ndarray] = None,
) -> Tuple[np.ndarray, float]:
    """
    Sample module centers and classify each module to nearest color in CIELAB space.
    Uses `measured_palette` from the printed calibration bar when provided.
    Returns (indices_grid, mean_lab_delta_e).
    """
    h, w = qr_rgb.shape[:2]
    ys = np.linspace(0, h, grid_size + 1)
    xs = np.linspace(0, w, grid_size + 1)

    sampled = np.zeros((grid_size, grid_size, 3), dtype=np.float32)
    for r in range(grid_size):
        y0, y1 = ys[r], ys[r + 1]
        cy0 = max(0, int(round(y0 + 0.30 * (y1 - y0))))
        cy1 = min(h, max(cy0 + 1, int(round(y0 + 0.70 * (y1 - y0)))))
        for c in range(grid_size):
            x0, x1 = xs[c], xs[c + 1]
            cx0 = max(0, int(round(x0 + 0.30 * (x1 - x0))))
            cx1 = min(w, max(cx0 + 1, int(round(x0 + 0.70 * (x1 - x0)))))
            patch = qr_rgb[cy0:cy1, cx0:cx1]
            sampled[r, c] = np.median(patch.reshape(-1, 3), axis=0)

    active_palette = measured_palette if measured_palette is not None else palette
    if normalize_wb and measured_palette is None:
        # Inner rings of the 3 finder patterns are guaranteed Pure White (255, 255, 255)
        white_samples = []
        for fy, fx in ((0, 0), (0, grid_size - 7), (grid_size - 7, 0)):
            for i in range(1, 6):
                white_samples.append(sampled[fy + 1, fx + i])
                white_samples.append(sampled[fy + 5, fx + i])
                white_samples.append(sampled[fy + i, fx + 1])
                white_samples.append(sampled[fy + i, fx + 5])
        measured_ref = np.median(np.array(white_samples), axis=0)
        measured_ref = np.clip(measured_ref, 80.0, 255.0)
        scale = 255.0 / measured_ref
        sampled = np.clip(sampled * scale[None, None, :], 0.0, 255.0)

    sampled_lab = _rgb_array_to_lab(sampled)
    pal_lab = _rgb_array_to_lab(active_palette)
    diff = sampled_lab[:, :, None, :] - pal_lab[None, None, :, :]
    dist2 = np.sum(diff * diff, axis=-1)
    indices = np.argmin(dist2, axis=-1).astype(np.uint8)
    min_dist = np.sqrt(np.min(dist2, axis=-1))

    # Restore exact structural bits on all Black-on-White structural patterns
    # (7x7 finders, 5x5 alignment squares, timing lines) and measure color fit error
    # strictly over the colored data region!
    finder_mask = _finder_region_mask(grid_size)
    finder_bits = _standard_finder_bits(grid_size)
    struct_mask, struct_bits = _structural_mask_and_bits(grid_size)
    sampled_gray = 0.299 * sampled[:, :, 0] + 0.587 * sampled[:, :, 1] + 0.114 * sampled[:, :, 2]
    is_dark_corner = sampled_gray < 128.0
    if np.mean(is_dark_corner[finder_mask] == finder_bits[finder_mask]) >= 0.80:
        max_idx = len(active_palette) - 1
        indices[struct_mask & struct_bits] = max_idx
        indices[struct_mask & (~struct_bits)] = 0
        data_err = float(np.mean(min_dist[~struct_mask]))
    else:
        data_err = float(np.mean(min_dist))

    return indices, data_err


def _decode_single_qr(bw_img: Image.Image, border_px: int = 40) -> Tuple[Optional[str], bool]:
    """Decode a crisp B&W QR PIL Image using OpenCV QRCodeDetector with exact-corner fallback."""
    detector = cv2.QRCodeDetector()
    arr = np.array(bw_img.convert("L"))

    text, _, _ = detector.detectAndDecode(arr)
    if text:
        return text, True

    # Exact-corner decode: we rendered this image ourselves with known border_px!
    h, w = arr.shape[:2]
    if w > 2 * border_px and h > 2 * border_px:
        corners = np.array(
            [[[border_px, border_px], [w - border_px, border_px], [w - border_px, h - border_px], [border_px, h - border_px]]],
            dtype=np.float32,
        )
        for fn in (detector.decode, detector.decodeCurved):
            try:
                t, _ = fn(arr, corners)
                if t:
                    return t, True
            except Exception:
                pass

    scaled = cv2.resize(arr, None, fx=2.0, fy=2.0, interpolation=cv2.INTER_NEAREST)
    text, _, _ = detector.detectAndDecode(scaled)
    if text:
        return text, True
    return None, False


def decode_color_qr(image: Image.Image, color_mode: Optional[int] = None) -> DecodeResult:
    """
    Decode a 2-color, 4-color, 8-color, or 16-color QR code image.
    If `color_mode` is None, automatically detects whether the image is 8-color or 16-color.
    """
    rgb = np.array(image.convert("RGB"))

    attempts: List[Tuple[str, np.ndarray, bool, Optional[np.ndarray], Optional[Tuple[int, int, int, int]], bool]] = []
    aligned = _crop_aligned_qr(rgb)
    if aligned is not None:
        qr_sq, qr_rect, has_cal = aligned
        if has_cal:
            attempts.append(("calibrated-bar", qr_sq, False, rgb, qr_rect, True))
        attempts.append(("direct-aligned", qr_sq, False, rgb, qr_rect, False))
        attempts.append(("direct-aligned-wb", qr_sq, True, rgb, qr_rect, False))

    warped = _rectify_with_opencv(rgb)
    if warped is not None:
        w_sq, w_ext, w_rect = warped
        attempts.append(("opencv-calibrated", w_sq, False, w_ext, w_rect, True))
        attempts.append(("opencv-perspective", w_sq, True, w_ext, w_rect, False))
        attempts.append(("opencv-perspective-raw", w_sq, False, w_ext, w_rect, False))

    if not attempts:
        attempts.append(("full-image", rgb, True, None, None, False))

    modes_to_try = [color_mode] if color_mode in (2, 4, 8, 16) else [2, 4, 8, 16]
    pal_map = {2: PALETTE_2, 4: PALETTE_4, 8: PALETTE_8, 16: PALETTE_16}
    meta_map = {2: LAYER_META_2, 4: LAYER_META_4, 8: LAYER_META_8, 16: LAYER_META_16}

    best_score = -1e9
    best_result: Optional[DecodeResult] = None

    for method_name, qr_crop, use_wb, cal_src, cal_rect, use_cal in attempts:
        est_n = _estimate_grid_size_from_finder(qr_crop)
        candidate_ns: List[int] = []
        if est_n is not None:
            candidate_ns.append(est_n)
            for delta in (-4, 4):
                if _is_valid_qr_size(est_n + delta):
                    candidate_ns.append(est_n + delta)
        else:
            candidate_ns = [21 + 4 * i for i in range(12)]

        for n in candidate_ns:
            for mode in modes_to_try:
                palette = pal_map[mode]
                layer_meta = meta_map[mode]
                num_layers = len(layer_meta)

                measured_pal = None
                if use_cal:
                    if cal_src is None or cal_rect is None:
                        continue
                    measured_pal = _sample_calibration_bar(cal_src, cal_rect, n, mode)
                    if measured_pal is None:
                        continue

                indices, mean_err = _sample_and_classify(
                    qr_crop, n, palette, normalize_wb=use_wb, measured_palette=measured_pal
                )

                # Average finder pattern match across ALL layers
                finder_scores = [
                    _verify_finder_patterns(((indices >> m["bit"]) & 1).astype(bool))
                    for m in layer_meta
                ]
                avg_finder = float(np.mean(finder_scores))
                if avg_finder < 0.70 and best_result is not None:
                    continue

                decoded_layers: List[DecodedLayer] = []
                decoded_count = 0
                for meta in layer_meta:
                    mat = ((indices >> meta["bit"]) & 1).astype(bool)
                    bw_img = _render_binary_qr(mat, box_size=10, border=4, dark_color=(0, 0, 0))
                    tinted_img = _render_binary_qr(mat, box_size=8, border=4, dark_color=meta["color"])
                    text, ok = _decode_single_qr(bw_img)
                    if ok:
                        decoded_count += 1
                    decoded_layers.append(
                        DecodedLayer(
                            key=meta["key"],
                            name=meta["name"],
                            hex_color=meta["hex"],
                            text=text,
                            decoded_ok=ok,
                            scannable_bw_image=bw_img,
                            tinted_image=tinted_img,
                        )
                    )

                # Score prioritizes decoding 100% of layers, then low CIELAB error, then finder match
                decode_ratio = decoded_count / float(num_layers)
                total_score = (decode_ratio * 100.0) + (avg_finder * 20.0) - (mean_err * 0.4)

                if total_score > best_score:
                    best_score = total_score
                    items = _unpack_items_from_layers(
                        decoded_layers,
                        indices=indices,
                        palette=palette,
                        color_mode=mode,
                    )
                    best_result = DecodeResult(
                        items=items,
                        layers=decoded_layers,
                        grid_size=n,
                        qr_version=(n - 21) // 4 + 1,
                        color_mode=mode,
                        method=method_name,
                        rectified_image=Image.fromarray(qr_crop, mode="RGB"),
                    )

                # Perfect decode of all layers with crisp CIELAB color fit -> return immediately!
                if decoded_count == num_layers and avg_finder >= 0.95 and mean_err < 12.0:
                    return best_result

    if best_result is None:
        raise ValueError("Could not detect a Color QR code in the provided image.")

    return best_result


def pil_to_data_url(img: Image.Image) -> str:
    """Encode a PIL Image as a PNG data URL for web UI display."""
    buf = io.BytesIO()
    img.save(buf, format="PNG")
    b64 = base64.b64encode(buf.getvalue()).decode("ascii")
    return f"data:image/png;base64,{b64}"
