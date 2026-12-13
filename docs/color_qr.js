/**
 * 16-Color QR Code — Pure Client-Side Browser Engine (for GitHub Pages)
 * =====================================================================
 * Mirrors color_qr.py 100% in browser JavaScript using HTML5 <canvas>,
 * qrcode-generator (encoding), and jsQR (decoding).
 */
(function (global) {
  'use strict';

  // Print-safe CMYK-optimized 16-color palette (Gray-coded bit order: 0000=White .. 1111=Black)
  // Every closest color pair has 1-bit Hamming distance & <= 220% total CMYK ink coverage.
  const PALETTE_16 = [
    [255, 255, 255],  //  1 (0000): Paper White     #FFFFFF
    [193, 134, 198],  //  2 (0001): Orchid          #C186C6
    [38, 191, 240],   //  3 (0010): Process Cyan    #26BFF0
    [37, 107, 189],   //  4 (0011): Medium Blue     #256BBD
    [38, 186, 132],   //  5 (0100): Emerald Teal    #26BA84
    [235, 31, 148],   //  6 (0101): Process Magenta #EB1F94
    [37, 180, 24],    //  7 (0110): Print Green     #25B418
    [35, 23, 139],    //  8 (0111): Deep Blue       #23178B
    [242, 139, 111],  //  9 (1000): Coral Salmon    #F28B6F
    [119, 18, 52],    // 10 (1001): Burgundy        #771234
    [245, 187, 23],   // 11 (1010): Warm Yellow     #F5BB17
    [230, 29, 15],    // 12 (1011): Print Red       #E61D0F
    [129, 150, 90],   // 13 (1100): Muted Sage      #81965A
    [83, 64, 8],      // 14 (1101): Dark Espresso   #534008
    [128, 146, 16],   // 15 (1110): Olive Gold      #809210
    [0, 0, 0],        // 16 (1111): Pure Black      #000000
  ];

  const PALETTE_16_NAMES = [
    '1. Paper White', '2. Orchid', '3. Process Cyan', '4. Medium Blue',
    '5. Emerald Teal', '6. Process Magenta', '7. Print Green', '8. Deep Blue',
    '9. Coral Salmon', '10. Burgundy', '11. Warm Yellow', '12. Print Red',
    '13. Muted Sage', '14. Dark Espresso', '15. Olive Gold', '16. Pure Black',
  ];

  const PALETTE_2 = [[255, 255, 255], [0, 0, 0]];
  const PALETTE_2_NAMES = ['White', 'Black'];

  // Pure single-ink CMYK channels for 4-color mode (00=White .. 11=Black)
  const PALETTE_4 = [
    [255, 255, 255],  // 1 (00): Paper White
    [38, 191, 240],   // 2 (01): Process Cyan
    [235, 31, 148],   // 3 (10): Process Magenta
    [0, 0, 0],        // 4 (11): Pure Black
  ];
  const PALETTE_4_NAMES = ['1. Paper White', '2. Process Cyan', '3. Process Magenta', '4. Pure Black'];

  // 8 corners of the CMYK ink cube (000=White .. 111=Black)
  const PALETTE_8 = [
    [255, 255, 255],  // 1 (000): Paper White
    [38, 191, 240],   // 2 (001): Process Cyan
    [235, 31, 148],   // 3 (010): Process Magenta
    [35, 23, 139],    // 4 (011): Deep Blue
    [245, 187, 23],   // 5 (100): Warm Yellow
    [37, 180, 24],    // 6 (101): Print Green
    [230, 29, 15],    // 7 (110): Print Red
    [0, 0, 0],        // 8 (111): Pure Black
  ];
  const PALETTE_8_NAMES = [
    '1. Paper White', '2. Process Cyan', '3. Process Magenta', '4. Deep Blue',
    '5. Warm Yellow', '6. Print Green', '7. Print Red', '8. Pure Black',
  ];

  // Calibration bar geometry in QR-module units (below the bottom edge of the QR square)
  const CAL_GAP_MOD = 1.5;
  const CAL_H_MOD = 2.0;
  const CAL_BOTTOM_BORDER = 5.0;

  function rgbToLab(r, g, b) {
    let sr = r / 255, sg = g / 255, sb = b / 255;
    sr = sr > 0.04045 ? Math.pow((sr + 0.055) / 1.055, 2.4) : sr / 12.92;
    sg = sg > 0.04045 ? Math.pow((sg + 0.055) / 1.055, 2.4) : sg / 12.92;
    sb = sb > 0.04045 ? Math.pow((sb + 0.055) / 1.055, 2.4) : sb / 12.92;
    let x = (sr * 0.4124564 + sg * 0.3575761 + sb * 0.1804375) / 0.95047;
    let y = (sr * 0.2126729 + sg * 0.7151522 + sb * 0.0721750);
    let z = (sr * 0.0193339 + sg * 0.1191920 + sb * 0.9503041) / 1.08883;
    const f = t => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
    x = f(x); y = f(y); z = f(z);
    return [116 * y - 16, 500 * (x - y), 200 * (y - z)];
  }

  const PALETTES = { 2: PALETTE_2, 4: PALETTE_4, 8: PALETTE_8, 16: PALETTE_16 };
  const PALETTE_NAMES = { 2: PALETTE_2_NAMES, 4: PALETTE_4_NAMES, 8: PALETTE_8_NAMES, 16: PALETTE_16_NAMES };

  const LAYER_META = {
    2: [{ key: 'black', name: 'Black Layer', bit: 0, color: [20, 20, 20], hex: '#94a3b8' }],
    4: [
      { key: 'red', name: 'Red Layer', bit: 1, color: [215, 55, 55], hex: '#ef4444' },
      { key: 'blue', name: 'Blue Layer', bit: 0, color: [70, 95, 215], hex: '#3b82f6' },
    ],
    8: [
      { key: 'red', name: 'Red Layer', bit: 2, color: [215, 55, 55], hex: '#ef4444' },
      { key: 'green', name: 'Green Layer', bit: 1, color: [55, 175, 70], hex: '#22c55e' },
      { key: 'blue', name: 'Blue Layer', bit: 0, color: [70, 95, 215], hex: '#3b82f6' },
    ],
    16: [
      { key: 'red', name: 'Red Layer', bit: 3, color: [215, 55, 55], hex: '#ef4444' },
      { key: 'green', name: 'Green Layer', bit: 2, color: [55, 175, 70], hex: '#22c55e' },
      { key: 'blue', name: 'Blue Layer', bit: 1, color: [70, 95, 215], hex: '#3b82f6' },
      { key: 'black', name: 'Black Layer', bit: 0, color: [20, 20, 20], hex: '#94a3b8' },
    ],
  };

  // Standard QR alignment pattern center coordinates for versions 1..40
  const ALIGN_POSITIONS = [
    [], [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34],
    [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50], [6, 30, 54], [6, 32, 58], [6, 34, 62],
    [6, 26, 46, 66], [6, 26, 48, 70], [6, 26, 50, 74], [6, 30, 54, 78], [6, 30, 56, 82], [6, 30, 58, 86], [6, 34, 62, 90],
    [6, 28, 50, 72, 94], [6, 26, 50, 74, 98], [6, 30, 54, 78, 102], [6, 28, 54, 80, 106], [6, 32, 58, 84, 110], [6, 30, 58, 86, 114], [6, 34, 62, 90, 118],
    [6, 26, 50, 74, 98, 122], [6, 30, 54, 78, 102, 126], [6, 26, 52, 78, 104, 130], [6, 30, 56, 82, 108, 134], [6, 34, 60, 86, 112, 138], [6, 30, 58, 86, 114, 142], [6, 34, 62, 90, 118, 146],
    [6, 30, 54, 78, 102, 126, 150], [6, 24, 50, 76, 102, 128, 154], [6, 28, 54, 80, 106, 132, 158], [6, 32, 58, 84, 110, 136, 162], [6, 26, 54, 82, 110, 138, 166], [6, 30, 58, 86, 114, 142, 170],
  ];

  const PACK_PREFIX = 'CQR1|';
  const EMPTY_MARKER = 'CQR_EMPTY';

  function rgbToHex(rgb) {
    return '#' + rgb.map(v => v.toString(16).padStart(2, '0')).join('').toUpperCase();
  }

  function autoColorModeForCount(count) {
    if (count <= 1) return 2;
    if (count === 2) return 4;
    if (count <= 8) return 8;
    return 16;
  }

  function getPaletteCatalog() {
    const out = {};
    [2, 4, 8, 16].forEach(mode => {
      const pal = PALETTES[mode];
      const names = PALETTE_NAMES[mode];
      const width = Math.round(Math.log2(mode));
      out[`palette_${mode}`] = pal.map((rgb, idx) => ({
        index: idx,
        bits: idx.toString(2).padStart(width, '0'),
        rgb,
        hex: rgbToHex(rgb),
        name: names[idx],
      }));
    });
    return out;
  }

  function structuralMaskAndBits(n) {
    const mask = new Uint8Array(n * n);
    const bits = new Uint8Array(n * n);
    const finder = [
      [1,1,1,1,1,1,1],
      [1,0,0,0,0,0,1],
      [1,0,1,1,1,0,1],
      [1,0,1,1,1,0,1],
      [1,0,1,1,1,0,1],
      [1,0,0,0,0,0,1],
      [1,1,1,1,1,1,1],
    ];
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        mask[r * n + c] = 1;
        mask[r * n + (n - 8 + c)] = 1;
        mask[(n - 8 + r) * n + c] = 1;
      }
    }
    for (let r = 0; r < 7; r++) {
      for (let c = 0; c < 7; c++) {
        const v = finder[r][c];
        bits[r * n + c] = v;
        bits[r * n + (n - 7 + c)] = v;
        bits[(n - 7 + r) * n + c] = v;
      }
    }
    const version = Math.floor((n - 21) / 4) + 1;
    if (version >= 2 && version <= 40) {
      const align = [
        [1,1,1,1,1],
        [1,0,0,0,1],
        [1,0,1,0,1],
        [1,0,0,0,1],
        [1,1,1,1,1],
      ];
      const pos = ALIGN_POSITIONS[version] || [];
      for (const r of pos) {
        for (const c of pos) {
          if ((r < 8 && c < 8) || (r < 8 && c >= n - 8) || (r >= n - 8 && c < 8)) continue;
          for (let dr = -2; dr <= 2; dr++) {
            for (let dc = -2; dc <= 2; dc++) {
              const rr = r + dr, cc = c + dc;
              mask[rr * n + cc] = 1;
              bits[rr * n + cc] = align[dr + 2][dc + 2];
            }
          }
        }
      }
    }
    for (let i = 8; i < n - 8; i++) {
      if (!mask[6 * n + i]) { mask[6 * n + i] = 1; bits[6 * n + i] = (i % 2 === 0) ? 1 : 0; }
      if (!mask[i * n + 6]) { mask[i * n + 6] = 1; bits[i * n + 6] = (i % 2 === 0) ? 1 : 0; }
    }
    mask[(n - 8) * n + 8] = 1;
    bits[(n - 8) * n + 8] = 1;
    return { mask, bits };
  }

  function finderMask(n) {
    const m = new Uint8Array(n * n);
    for (let r = 0; r < 8; r++) {
      for (let c = 0; c < 8; c++) {
        m[r * n + c] = 1;
        m[r * n + (n - 8 + c)] = 1;
        m[(n - 8 + r) * n + c] = 1;
      }
    }
    return m;
  }

  function makeQrMatrix(text, version, ecLevel) {
    // qrcode-generator: typeNumber=0 auto-fits
    const qr = global.qrcode(version || 0, ecLevel);
    // Encode UTF-8 bytes safely
    qr.addData(text, 'Byte');
    qr.make();
    const n = qr.getModuleCount();
    const mat = new Uint8Array(n * n);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        mat[r * n + c] = qr.isDark(r, c) ? 1 : 0;
      }
    }
    return { mat, n, version: Math.floor((n - 21) / 4) + 1 };
  }

  function renderGridToDataUrl(n, boxSize, border, getColorFn, bgRgb) {
    const total = (n + 2 * border) * boxSize;
    const canvas = document.createElement('canvas');
    canvas.width = total;
    canvas.height = total;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = `rgb(${bgRgb[0]},${bgRgb[1]},${bgRgb[2]})`;
    ctx.fillRect(0, 0, total, total);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        const rgb = getColorFn(r, c);
        if (!rgb) continue;
        ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
        ctx.fillRect((border + c) * boxSize, (border + r) * boxSize, boxSize, boxSize);
      }
    }
    return canvas.toDataURL('image/png');
  }

  function renderBinaryMatrix(mat, n, boxSize, border, darkRgb, lightRgb) {
    return renderGridToDataUrl(n, boxSize, border, (r, c) => (mat[r * n + c] ? darkRgb : null), lightRgb);
  }

  function renderTextAsScannableQr(text, boxSize, darkRgb) {
    const { mat, n } = makeQrMatrix(text, 0, 'M');
    return renderBinaryMatrix(mat, n, boxSize, 4, darkRgb, [255, 255, 255]);
  }

  function packUrlsIntoLayers(urls, numLayers) {
    if (urls.length === numLayers && urls.every(u => u !== '')) {
      return urls.slice();
    }
    const buckets = Array.from({ length: numLayers }, () => []);
    urls.forEach((u, i) => buckets[i % numLayers].push([i + 1, u]));
    return buckets.map(bucket => {
      if (!bucket.length) return EMPTY_MARKER;
      return PACK_PREFIX + bucket.map(([idx, t]) => {
        const safe = t.replace(/\\/g, '\\\\').replace(/\n/g, '\\n').replace(/\r/g, '');
        return `${idx}:${safe}`;
      }).join('\n');
    });
  }

  function renderColorPixelMap(indices, n, palette, colorIdx, colorMode, structMask) {
    const rgb = palette[colorIdx];
    const luma = 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
    const bg = luma < 90 ? [242, 245, 250] : [20, 26, 39];
    const box = n >= 41 ? 5 : 7;
    let count = 0;
    const dataUrl = renderGridToDataUrl(n, box, 2, (r, c) => {
      const i = r * n + c;
      const match = (indices[i] === colorIdx) && (colorMode > 2 ? !structMask[i] : true);
      if (match) { count++; return rgb; }
      return null;
    }, bg);
    return { dataUrl, count };
  }

  function encodeColorQr(urls, opts) {
    opts = opts || {};
    const cleaned = (urls || []).map(u => String(u || '').trim());
    if (!cleaned.length) cleaned.push('');
    if (cleaned.length > 16) throw new Error('Maximum 16 links supported.');

    const colorMode = [2, 4, 8, 16].includes(opts.color_mode)
      ? opts.color_mode
      : autoColorModeForCount(cleaned.length);
    const ec = ['L', 'M', 'Q', 'H'].includes(String(opts.error_correction || 'H').toUpperCase())
      ? String(opts.error_correction || 'H').toUpperCase()
      : 'H';
    const boxSize = Math.max(4, Math.min(24, parseInt(opts.box_size || 16, 10)));

    const layerMeta = LAYER_META[colorMode];
    const palette = PALETTES[colorMode];
    const palNames = PALETTE_NAMES[colorMode];
    const payloads = packUrlsIntoLayers(cleaned, layerMeta.length);

    let maxVersion = 1;
    for (const p of payloads) {
      const { version } = makeQrMatrix(p, 0, ec);
      if (version > maxVersion) maxVersion = version;
    }

    const matrices = payloads.map(p => makeQrMatrix(p, maxVersion, ec).mat);
    const n = 21 + 4 * (maxVersion - 1);
    const indices = new Uint8Array(n * n);
    for (let i = 0; i < n * n; i++) {
      let idx = 0;
      for (let l = 0; l < layerMeta.length; l++) {
        if (matrices[l][i]) idx |= (1 << layerMeta[l].bit);
      }
      indices[i] = idx;
    }

    const { mask: structMask, bits: structBits } = structuralMaskAndBits(n);

    const combined = (function () {
      const border = 4;
      const includeCal = colorMode > 2;
      const bottomBorder = includeCal ? CAL_BOTTOM_BORDER : border;
      const totalW = (n + 2 * border) * boxSize;
      const totalH = Math.round((n + border + bottomBorder) * boxSize);
      const canvas = document.createElement('canvas');
      canvas.width = totalW;
      canvas.height = totalH;
      const ctx = canvas.getContext('2d');
      ctx.fillStyle = '#FFFFFF';
      ctx.fillRect(0, 0, totalW, totalH);
      for (let r = 0; r < n; r++) {
        for (let c = 0; c < n; c++) {
          const i = r * n + c;
          const rgb = structMask[i] ? (structBits[i] ? [0, 0, 0] : [255, 255, 255]) : palette[indices[i]];
          ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
          ctx.fillRect((border + c) * boxSize, (border + r) * boxSize, boxSize, boxSize);
        }
      }
      if (includeCal) {
        const barX = border * boxSize;
        const barW = n * boxSize;
        const barY = Math.round((border + n + CAL_GAP_MOD) * boxSize);
        const barH = Math.round(CAL_H_MOD * boxSize);
        const m = palette.length;
        for (let k = 0; k < m; k++) {
          const sx0 = barX + Math.round((k * barW) / m);
          const sx1 = barX + Math.round(((k + 1) * barW) / m);
          const rgb = palette[k];
          ctx.fillStyle = `rgb(${rgb[0]},${rgb[1]},${rgb[2]})`;
          ctx.fillRect(sx0, barY, Math.max(1, sx1 - sx0), barH);
        }
      }
      return canvas.toDataURL('image/png');
    })();

    const colorSlices = [];
    for (let idx = 0; idx < palette.length; idx++) {
      const { dataUrl, count } = renderColorPixelMap(indices, n, palette, idx, colorMode, structMask);
      colorSlices.push({
        index: idx,
        name: palNames[idx],
        hex: rgbToHex(palette[idx]),
        pixel_count: count,
        image: dataUrl,
      });
    }

    return {
      ok: true,
      combined,
      color_slices: colorSlices,
      qr_version: maxVersion,
      grid_size: n,
      error_correction: ec,
      color_mode: colorMode,
      url_count: cleaned.length,
    };
  }

  // ---- DECODER ----

  function loadImageToCanvas(dataUrl) {
    return new Promise((resolve, reject) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement('canvas');
        canvas.width = img.naturalWidth || img.width;
        canvas.height = img.naturalHeight || img.height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0);
        resolve({ canvas, ctx, w: canvas.width, h: canvas.height });
      };
      img.onerror = () => reject(new Error('Could not load that image.'));
      img.src = dataUrl;
    });
  }

  function cropAlignedQr(imageData) {
    const { data, width: w, height: h } = imageData;
    // Estimate paper/background brightness from the 4 corners so dim/warm paper still crops cleanly
    const cPts = [[2, 2], [w - 3, 2], [2, h - 3], [w - 3, h - 3]];
    const bgMins = cPts.map(([cx, cy]) => {
      const p = (Math.max(0, Math.min(h - 1, cy)) * w + Math.max(0, Math.min(w - 1, cx))) * 4;
      return Math.min(data[p], data[p + 1], data[p + 2]);
    });
    const bgThresh = Math.max(120, medianOf(bgMins) - 28);

    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        const minCh = Math.min(data[p], data[p + 1], data[p + 2]);
        if (minCh < bgThresh) {
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    }
    if (maxX < minX || maxY < minY) return null;
    const bw = maxX - minX + 1, bh = maxY - minY + 1;
    if (bw < 21 || bh < 21) return null;
    // Check QR + bottom calibration bar FIRST (catches V1..V40 where bh/bw is 1.02..1.38)
    const hRatio = bh / bw;
    if (hRatio >= 1.015 && hRatio <= 1.38 && minY + bw <= h) {
      return { x: minX, y: minY, w: bw, h: bw, hasCalBar: true };
    }
    const aspect = bw / bh;
    if (aspect >= 0.88 && aspect <= 1.12) {
      return { x: minX, y: minY, w: bw, h: bh, hasCalBar: false };
    }
    return null;
  }

  function sampleCalibrationBar(fullCtx, fullW, fullH, qrRect, n, numColors) {
    if (!qrRect || numColors <= 2) return null;
    const mod = qrRect.w / n;
    const barY0 = Math.round(qrRect.y + qrRect.h + CAL_GAP_MOD * mod);
    const barY1 = Math.round(qrRect.y + qrRect.h + (CAL_GAP_MOD + CAL_H_MOD) * mod);
    if (barY0 < 0 || barY1 > fullH || barY1 - barY0 < 2) return null;
    const barH = barY1 - barY0;
    const sy0 = Math.max(0, Math.round(barY0 + 0.25 * barH));
    const sy1 = Math.min(fullH, Math.max(sy0 + 1, Math.round(barY0 + 0.75 * barH)));
    const strip = fullCtx.getImageData(qrRect.x, sy0, qrRect.w, sy1 - sy0);
    const sData = strip.data;
    const sw = strip.width, sh = strip.height;
    const measured = [];
    for (let k = 0; k < numColors; k++) {
      const x0 = (k * sw) / numColors;
      const x1 = ((k + 1) * sw) / numColors;
      const cx0 = Math.max(0, Math.round(x0 + 0.25 * (x1 - x0)));
      const cx1 = Math.min(sw, Math.max(cx0 + 1, Math.round(x0 + 0.75 * (x1 - x0))));
      const rs = [], gs = [], bs = [];
      for (let yy = 0; yy < sh; yy++) {
        for (let xx = cx0; xx < cx1; xx++) {
          const p = (yy * sw + xx) * 4;
          rs.push(sData[p]); gs.push(sData[p + 1]); bs.push(sData[p + 2]);
        }
      }
      measured.push([medianOf(rs), medianOf(gs), medianOf(bs)]);
    }
    // Sanity check: swatch 0 (Paper White) must be noticeably brighter than swatch last (Pure Black)
    const luma = rgb => 0.299 * rgb[0] + 0.587 * rgb[1] + 0.114 * rgb[2];
    if (luma(measured[0]) - luma(measured[numColors - 1]) < 35) return null;
    return measured;
  }

  function extractSubImage(srcCtx, rect) {
    const imgData = srcCtx.getImageData(rect.x, rect.y, rect.w, rect.h);
    return imgData;
  }

  function estimateGridSizeFromFinder(imgData) {
    const { data, width: w, height: h } = imgData;
    if (w < 21 || h < 21) return null;

    // Top-left corner is Pure Black finder-ON
    const dark = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) {
      const p = i * 4;
      const g = 0.299 * data[p] + 0.587 * data[p + 1] + 0.114 * data[p + 2];
      dark[i] = g < 128 ? 1 : 0;
    }

    const candidates = [];
    const maxY = Math.min(h, Math.floor(h * 0.35));
    const maxX = Math.min(w, Math.floor(w * 0.45));
    const maxStartX = Math.max(3, Math.floor(w * 0.04));

    for (let y = 0; y < maxY; y++) {
      const runs = [];
      let curVal = dark[y * w];
      let start = 0;
      for (let x = 1; x < maxX; x++) {
        const v = dark[y * w + x];
        if (v !== curVal) {
          runs.push({ start, len: x - start, val: curVal });
          curVal = v;
          start = x;
        }
      }
      runs.push({ start, len: maxX - start, val: curVal });

      for (let i = 0; i <= runs.length - 5; i++) {
        if (runs[i].start > maxStartX) break;
        if (runs[i].val && !runs[i+1].val && runs[i+2].val && !runs[i+3].val && runs[i+4].val) {
          const r0 = runs[i].len, r1 = runs[i+1].len, r2 = runs[i+2].len, r3 = runs[i+3].len, r4 = runs[i+4].len;
          const total = r0 + r1 + r2 + r3 + r4;
          if (total < 7) continue;
          const u = total / 7.0;
          if (
            Math.abs(r0 - u) <= 0.65 * u &&
            Math.abs(r1 - u) <= 0.65 * u &&
            Math.abs(r2 - 3 * u) <= 1.2 * u &&
            Math.abs(r3 - u) <= 0.65 * u &&
            Math.abs(r4 - u) <= 0.65 * u
          ) {
            candidates.push(w / u);
          }
        }
      }
    }
    if (!candidates.length) return null;
    candidates.sort((a, b) => a - b);
    const med = candidates[Math.floor(candidates.length / 2)];
    const version = Math.max(1, Math.min(40, Math.round((med - 21) / 4) + 1));
    return 21 + 4 * (version - 1);
  }

  function medianOf(arr) {
    arr.sort((a, b) => a - b);
    return arr[Math.floor(arr.length / 2)];
  }

  function sampleAndClassify(imgData, n, palette, normalizeWb, measuredPalette) {
    const { data, width: w, height: h } = imgData;
    const sampled = new Float32Array(n * n * 3);

    for (let r = 0; r < n; r++) {
      const y0 = (r * h) / n, y1 = ((r + 1) * h) / n;
      const cy0 = Math.max(0, Math.round(y0 + 0.30 * (y1 - y0)));
      const cy1 = Math.min(h, Math.max(cy0 + 1, Math.round(y0 + 0.70 * (y1 - y0))));
      for (let c = 0; c < n; c++) {
        const x0 = (c * w) / n, x1 = ((c + 1) * w) / n;
        const cx0 = Math.max(0, Math.round(x0 + 0.30 * (x1 - x0)));
        const cx1 = Math.min(w, Math.max(cx0 + 1, Math.round(x0 + 0.70 * (x1 - x0))));
        const rs = [], gs = [], bs = [];
        for (let yy = cy0; yy < cy1; yy++) {
          for (let xx = cx0; xx < cx1; xx++) {
            const p = (yy * w + xx) * 4;
            rs.push(data[p]); gs.push(data[p + 1]); bs.push(data[p + 2]);
          }
        }
        const idx = (r * n + c) * 3;
        sampled[idx] = medianOf(rs);
        sampled[idx + 1] = medianOf(gs);
        sampled[idx + 2] = medianOf(bs);
      }
    }

    // Only white-balance if we are matching against the ideal digital palette (not measured printed swatches)
    const activePalette = measuredPalette || palette;
    if (normalizeWb && !measuredPalette) {
      const wr = [], wg = [], wb = [];
      const corners = [[0, 0], [0, n - 7], [n - 7, 0]];
      for (const [fy, fx] of corners) {
        for (let i = 1; i <= 5; i++) {
          const pts = [[fy + 1, fx + i], [fy + 5, fx + i], [fy + i, fx + 1], [fy + i, fx + 5]];
          for (const [py, px] of pts) {
            const idx = (py * n + px) * 3;
            wr.push(sampled[idx]); wg.push(sampled[idx + 1]); wb.push(sampled[idx + 2]);
          }
        }
      }
      const sr = 255 / Math.max(80, Math.min(255, medianOf(wr)));
      const sg = 255 / Math.max(80, Math.min(255, medianOf(wg)));
      const sb = 255 / Math.max(80, Math.min(255, medianOf(wb)));
      for (let i = 0; i < n * n; i++) {
        sampled[i * 3] = Math.min(255, sampled[i * 3] * sr);
        sampled[i * 3 + 1] = Math.min(255, sampled[i * 3 + 1] * sg);
        sampled[i * 3 + 2] = Math.min(255, sampled[i * 3 + 2] * sb);
      }
    }

    const { mask: structMask, bits: structBits } = structuralMaskAndBits(n);
    const fMask = finderMask(n);

    // Check finder corner integrity
    let fMatch = 0, fTotal = 0;
    for (let i = 0; i < n * n; i++) {
      if (!fMask[i]) continue;
      fTotal++;
      const g = 0.299 * sampled[i * 3] + 0.587 * sampled[i * 3 + 1] + 0.114 * sampled[i * 3 + 2];
      if ((g < 128 ? 1 : 0) === structBits[i]) fMatch++;
    }
    const finderScore = fMatch / Math.max(1, fTotal);

    // Precompute CIELAB for active palette (perceptual Delta-E matching)
    const palLab = activePalette.map(rgb => rgbToLab(rgb[0], rgb[1], rgb[2]));

    const indices = new Uint8Array(n * n);
    let errSum = 0, errCnt = 0;
    const maxIdx = activePalette.length - 1;

    for (let i = 0; i < n * n; i++) {
      if (finderScore >= 0.80 && structMask[i]) {
        indices[i] = structBits[i] ? maxIdx : 0;
        continue;
      }
      const lab = rgbToLab(sampled[i * 3], sampled[i * 3 + 1], sampled[i * 3 + 2]);
      let bestK = 0, bestD2 = 1e18;
      for (let k = 0; k < palLab.length; k++) {
        const dL = lab[0] - palLab[k][0];
        const da = lab[1] - palLab[k][1];
        const db = lab[2] - palLab[k][2];
        const d2 = dL * dL + da * da + db * db;
        if (d2 < bestD2) { bestD2 = d2; bestK = k; }
      }
      indices[i] = bestK;
      if (!structMask[i]) {
        errSum += Math.sqrt(bestD2);
        errCnt++;
      }
    }

    return { indices, meanErr: errSum / Math.max(1, errCnt), finderScore, structMask };
  }

  function decodeBinaryMatrixWithJsQR(mat, n) {
    const box = 6, border = 4;
    const total = (n + 2 * border) * box;
    const rgba = new Uint8ClampedArray(total * total * 4);
    rgba.fill(255);
    for (let r = 0; r < n; r++) {
      for (let c = 0; c < n; c++) {
        if (!mat[r * n + c]) continue;
        const y0 = (border + r) * box, x0 = (border + c) * box;
        for (let dy = 0; dy < box; dy++) {
          for (let dx = 0; dx < box; dx++) {
            const p = ((y0 + dy) * total + (x0 + dx)) * 4;
            rgba[p] = 0; rgba[p + 1] = 0; rgba[p + 2] = 0; rgba[p + 3] = 255;
          }
        }
      }
    }
    const res = global.jsQR(rgba, total, total, { inversionAttempts: 'dontInvert' });
    if (res && typeof res.data === 'string') {
      return { text: res.data, ok: true };
    }
    return { text: null, ok: false };
  }

  function unpackItems(layers, indices, n, palette, colorMode, structMask) {
    const usesPacking = layers.some(
      l => l.text !== null && (l.text.startsWith(PACK_PREFIX) || l.text === EMPTY_MARKER)
    );

    const makePmap = oneBasedIdx => {
      const cIdx = (oneBasedIdx - 1) % palette.length;
      return renderColorPixelMap(indices, n, palette, cIdx, colorMode, structMask).dataUrl;
    };

    if (!usesPacking) {
      return layers.map((l, i) => ({
        index: i + 1,
        label: `QR #${i + 1}`,
        hex_color: rgbToHex(PALETTE_16[i % PALETTE_16.length]),
        text: l.text,
        decoded_ok: l.decoded_ok,
        scannable_bw: l.scannable_bw,
        tinted: l.tinted,
        pixel_map: makePmap(i + 1),
      }));
    }

    const entries = [];
    for (const l of layers) {
      if (!l.decoded_ok || l.text === null || l.text === EMPTY_MARKER) continue;
      if (l.text.startsWith(PACK_PREFIX)) {
        const body = l.text.slice(PACK_PREFIX.length);
        for (const line of body.split('\n')) {
          const sep = line.indexOf(':');
          if (sep === -1) continue;
          const idx = parseInt(line.slice(0, sep), 10);
          if (isNaN(idx)) continue;
          const val = line.slice(sep + 1).replace(/\\n/g, '\n').replace(/\\\\/g, '\\');
          entries.push([idx, val]);
        }
      } else {
        entries.push([entries.length + 1, l.text]);
      }
    }
    entries.sort((a, b) => a[0] - b[0]);

    return entries.map(([idx, text]) => {
      const rgb = PALETTE_16[(idx - 1) % PALETTE_16.length];
      return {
        index: idx,
        label: `QR #${idx}`,
        hex_color: rgbToHex(rgb),
        text,
        decoded_ok: true,
        scannable_bw: renderTextAsScannableQr(text, 8, [0, 0, 0]),
        tinted: renderTextAsScannableQr(text, 6, rgb),
        pixel_map: makePmap(idx),
      };
    });
  }

  async function decodeColorQr(dataUrl) {
    const { ctx, w, h } = await loadImageToCanvas(dataUrl);
    const fullData = ctx.getImageData(0, 0, w, h);

    const attempts = [];
    const aligned = cropAlignedQr(fullData);
    if (aligned) {
      const sub = extractSubImage(ctx, aligned);
      if (aligned.hasCalBar) {
        attempts.push({ name: 'calibrated-bar', img: sub, wb: false, qrRect: aligned, useCal: true });
      }
      attempts.push({ name: 'direct-aligned', img: sub, wb: false, qrRect: aligned, useCal: false });
      attempts.push({ name: 'direct-aligned-wb', img: sub, wb: true, qrRect: aligned, useCal: false });
    }
    attempts.push({ name: 'full-image', img: fullData, wb: true, qrRect: null, useCal: false });

    const modes = [2, 4, 8, 16];
    let bestScore = -1e9;
    let bestResult = null;

    for (const att of attempts) {
      const estN = estimateGridSizeFromFinder(att.img);
      const candidateNs = [];
      if (estN) {
        candidateNs.push(estN);
        if (estN - 4 >= 21) candidateNs.push(estN - 4);
        if (estN + 4 <= 177) candidateNs.push(estN + 4);
      } else {
        for (let v = 1; v <= 12; v++) candidateNs.push(21 + 4 * (v - 1));
      }

      for (const n of candidateNs) {
        for (const mode of modes) {
          const palette = PALETTES[mode];
          const layerMeta = LAYER_META[mode];
          const measuredPal = att.useCal ? sampleCalibrationBar(ctx, w, h, att.qrRect, n, mode) : null;
          if (att.useCal && !measuredPal) continue;
          const { indices, meanErr, finderScore, structMask } = sampleAndClassify(att.img, n, palette, att.wb, measuredPal);
          if (finderScore < 0.70 && bestResult) continue;

          const decodedLayers = [];
          let decodedCount = 0;

          for (const meta of layerMeta) {
            const mat = new Uint8Array(n * n);
            for (let i = 0; i < n * n; i++) mat[i] = (indices[i] >> meta.bit) & 1;
            const { text, ok } = decodeBinaryMatrixWithJsQR(mat, n);
            if (ok) decodedCount++;
            decodedLayers.push({
              key: meta.key,
              name: meta.name,
              hex_color: meta.hex,
              text,
              decoded_ok: ok,
              scannable_bw: renderBinaryMatrix(mat, n, 8, 4, [0, 0, 0], [255, 255, 255]),
              tinted: renderBinaryMatrix(mat, n, 6, 4, meta.color, [255, 255, 255]),
            });
          }

          const score = (decodedCount / layerMeta.length) * 100 + finderScore * 20 - meanErr * 0.4;
          if (score > bestScore) {
            bestScore = score;
            bestResult = {
              ok: true,
              qr_version: Math.floor((n - 21) / 4) + 1,
              grid_size: n,
              color_mode: mode,
              method: att.name,
              items: unpackItems(decodedLayers, indices, n, palette, mode, structMask),
              layers: decodedLayers,
            };
          }

          if (decodedCount === layerMeta.length && finderScore >= 0.95 && meanErr < 12) {
            return bestResult;
          }
        }
      }
    }

    if (!bestResult) {
      throw new Error('Could not find a Color QR code in that image.');
    }
    return bestResult;
  }

  global.ColorQREngine = {
    getPaletteCatalog,
    encodeColorQr,
    decodeColorQr,
  };
})(window);
