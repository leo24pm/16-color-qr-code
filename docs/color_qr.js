/**
 * 16-Color QR Code — Pure Client-Side Browser Engine (for GitHub Pages)
 * =====================================================================
 * Mirrors color_qr.py 100% in browser JavaScript using HTML5 <canvas>,
 * qrcode-generator (encoding), and jsQR (decoding).
 */
(function (global) {
  'use strict';

  const PALETTE_16 = [
    [215, 0, 0],      //  1: Red         #D70000
    [0, 172, 199],    //  2: Cyan        #00ACC7
    [255, 165, 48],   //  3: Orange      #FFA530
    [0, 0, 221],      //  4: Blue        #0000DD
    [152, 255, 0],    //  5: Lime        #98FF00
    [108, 0, 79],     //  6: Dark Purple #6C004F
    [0, 253, 207],    //  7: Mint        #00FDCF
    [88, 59, 0],      //  8: Dark Brown  #583B00
    [188, 183, 255],  //  9: Lavender    #BCB7FF
    [2, 136, 0],      // 10: Green       #028800
    [255, 127, 209],  // 11: Pink        #FF7FD1
    [0, 87, 89],      // 12: Dark Teal   #005759
    [161, 117, 106],  // 13: Dusty Rose  #A1756A
    [140, 60, 255],   // 14: Purple      #8C3CFF
    [149, 181, 120],  // 15: Sage        #95B578
    [192, 4, 185],    // 16: Magenta     #C004B9
  ];

  const PALETTE_16_NAMES = [
    '1. Red', '2. Cyan', '3. Orange', '4. Blue',
    '5. Lime', '6. Dark Purple', '7. Mint', '8. Dark Brown',
    '9. Lavender', '10. Green', '11. Pink', '12. Dark Teal',
    '13. Dusty Rose', '14. Purple', '15. Sage', '16. Magenta',
  ];

  const PALETTE_2 = [[255, 255, 255], [0, 0, 0]];
  const PALETTE_2_NAMES = ['White', 'Black'];
  const PALETTE_4 = PALETTE_16.slice(0, 4);
  const PALETTE_4_NAMES = PALETTE_16_NAMES.slice(0, 4);
  const PALETTE_8 = PALETTE_16.slice(0, 8);
  const PALETTE_8_NAMES = PALETTE_16_NAMES.slice(0, 8);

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

    const combined = renderGridToDataUrl(n, boxSize, 4, (r, c) => {
      const i = r * n + c;
      if (structMask[i]) return structBits[i] ? [0, 0, 0] : [255, 255, 255];
      return palette[indices[i]];
    }, [255, 255, 255]);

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
    let minX = w, minY = h, maxX = -1, maxY = -1;
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const p = (y * w + x) * 4;
        const minCh = Math.min(data[p], data[p + 1], data[p + 2]);
        if (minCh < 225) {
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
    const aspect = bw / bh;
    if (aspect < 0.88 || aspect > 1.12) return null;
    return { x: minX, y: minY, w: bw, h: bh };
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

  function sampleAndClassify(imgData, n, palette, normalizeWb) {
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

    if (normalizeWb) {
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

    const indices = new Uint8Array(n * n);
    let errSum = 0, errCnt = 0;
    const maxIdx = palette.length - 1;

    for (let i = 0; i < n * n; i++) {
      if (finderScore >= 0.80 && structMask[i]) {
        indices[i] = structBits[i] ? maxIdx : 0;
        continue;
      }
      const r = sampled[i * 3], g = sampled[i * 3 + 1], b = sampled[i * 3 + 2];
      let bestK = 0, bestD2 = 1e18;
      for (let k = 0; k < palette.length; k++) {
        const dr = r - palette[k][0], dg = g - palette[k][1], db = b - palette[k][2];
        const d2 = dr * dr + dg * dg + db * db;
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
      attempts.push({ name: 'direct-aligned', img: sub, wb: false });
      attempts.push({ name: 'direct-aligned-wb', img: sub, wb: true });
    }
    attempts.push({ name: 'full-image', img: fullData, wb: true });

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
          const { indices, meanErr, finderScore, structMask } = sampleAndClassify(att.img, n, palette, att.wb);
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

          const score = (decodedCount / layerMeta.length) * 100 + finderScore * 20 - meanErr * 0.25;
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

          if (decodedCount === layerMeta.length && finderScore >= 0.95 && meanErr < 25) {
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
