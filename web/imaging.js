// Canvas side of formfit: load pictures, crop, clean paper, add the name/date band,
// and encode to a JPEG or PDF that lands inside a rule's size window.

import { fitSize } from "./fit.js";
import { padTo, setDpi } from "./jpeg.js";
import { planFor, outputSize, scalesFor, stripHeight } from "./plan.js";
import { jpegsToPdf } from "./pdfwrite.js";

const MAX_SOURCE = 4000; // longest side kept from a camera photo

export function makeCanvas(w, h) {
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

function isHeic(file) {
  return /hei[cf]/i.test(file.type) || /\.hei[cf]$/i.test(file.name || "");
}

async function decode(file) {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const url = URL.createObjectURL(file);
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      return img;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
}

/** Decode an image file into a canvas, upright, at most MAX_SOURCE px on its long side. */
export async function loadImageFile(file) {
  let pic;
  try {
    pic = await decode(file);
  } catch {
    if (isHeic(file)) {
      throw new Error("This browser can't open HEIC photos. On iPhone: Settings → Camera → Formats → Most Compatible, or share the photo as JPEG.");
    }
    throw new Error("Couldn't open this file as a picture. Try a JPG or PNG.");
  }
  const w = pic.width;
  const h = pic.height;
  const k = Math.min(1, MAX_SOURCE / Math.max(w, h));
  const c = makeCanvas(w * k, h * k);
  const ctx = c.getContext("2d");
  ctx.fillStyle = "#fff"; // transparent PNGs become white, not black
  ctx.fillRect(0, 0, c.width, c.height);
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(pic, 0, 0, c.width, c.height);
  pic.close?.();
  return c;
}

/** A new canvas turned 90° clockwise (dir = 1) or anticlockwise (dir = -1). */
export function rotate(src, dir = 1) {
  const c = makeCanvas(src.height, src.width);
  const ctx = c.getContext("2d");
  ctx.translate(c.width / 2, c.height / 2);
  ctx.rotate((dir * Math.PI) / 2);
  ctx.drawImage(src, -src.width / 2, -src.height / 2);
  return c;
}

// Downscale in halving steps so big camera photos don't alias when shrunk 10x or more.
function drawScaled(ctx, src, crop, dx, dy, dw, dh) {
  let s = src;
  let r = { ...crop };
  while (r.w / 2 > dw * 1.05 && r.h / 2 > dh * 1.05) {
    const half = makeCanvas(r.w / 2, r.h / 2);
    const hc = half.getContext("2d");
    hc.imageSmoothingQuality = "high";
    hc.drawImage(s, r.x, r.y, r.w, r.h, 0, 0, half.width, half.height);
    s = half;
    r = { x: 0, y: 0, w: half.width, h: half.height };
  }
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(s, r.x, r.y, r.w, r.h, dx, dy, dw, dh);
}

function lum(r, g, b) {
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * Make paper pure white and ink darker: per-channel levels between the darkest 1%
 * of pixels (ink) and the brightest 40% (paper), then snap near-white to white.
 * Removes grey shadows and yellow lamp tint from phone photos of paper.
 */
export function whitenPaper(ctx, w, h) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  const n = w * h;
  const hist = new Uint32Array(256);
  for (let i = 0; i < d.length; i += 4) hist[lum(d[i], d[i + 1], d[i + 2]) | 0]++;
  const pct = (p) => {
    let acc = 0;
    for (let v = 0; v < 256; v++) {
      acc += hist[v];
      if (acc >= n * p) return v;
    }
    return 255;
  };
  const inkCut = pct(0.01);
  const paperCut = pct(0.6);
  const ink = [0, 0, 0, 0];
  const paper = [0, 0, 0, 0];
  for (let i = 0; i < d.length; i += 4) {
    const l = lum(d[i], d[i + 1], d[i + 2]);
    const t = l <= inkCut ? ink : l >= paperCut ? paper : null;
    if (!t) continue;
    t[0] += d[i];
    t[1] += d[i + 1];
    t[2] += d[i + 2];
    t[3]++;
  }
  const avg = (t, c, fallback) => (t[3] ? t[c] / t[3] : fallback);
  // One black point for all channels keeps blue ink blue instead of turning it black.
  const black = Math.min(...[0, 1, 2].map((c) => avg(ink, c, 0)));
  const lo = [black, black, black];
  const hi = [0, 1, 2].map((c) => Math.max(avg(paper, c, 255) * 0.97, lo[c] + 40));
  const lut = [0, 1, 2].map((c) => {
    const t = new Uint8ClampedArray(256);
    for (let v = 0; v < 256; v++) t[v] = ((v - lo[c]) * 255) / (hi[c] - lo[c]);
    return t;
  });
  for (let i = 0; i < d.length; i += 4) {
    const r = lut[0][d[i]];
    const g = lut[1][d[i + 1]];
    const b = lut[2][d[i + 2]];
    if (r > 225 && g > 225 && b > 225) {
      d[i] = d[i + 1] = d[i + 2] = 255;
    } else {
      d[i] = r;
      d[i + 1] = g;
      d[i + 2] = b;
    }
  }
  ctx.putImageData(img, 0, 0);
}

export function toGray(ctx, w, h) {
  const img = ctx.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) d[i] = d[i + 1] = d[i + 2] = lum(d[i], d[i + 1], d[i + 2]);
  ctx.putImageData(img, 0, 0);
}

/**
 * Bounding box of the ink on a sheet of paper (for signatures and thumb prints),
 * padded a little, in source pixels. Null when nothing stands out from the paper.
 */
export function findInk(src) {
  const k = Math.min(1, 400 / Math.max(src.width, src.height));
  const c = makeCanvas(src.width * k, src.height * k);
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.drawImage(src, 0, 0, c.width, c.height);
  const { data } = ctx.getImageData(0, 0, c.width, c.height);
  const ls = new Float32Array(c.width * c.height);
  const sorted = [];
  for (let i = 0, p = 0; i < data.length; i += 4, p++) {
    ls[p] = lum(data[i], data[i + 1], data[i + 2]);
    if (p % 7 === 0) sorted.push(ls[p]);
  }
  sorted.sort((a, b) => a - b);
  const paper = sorted[Math.floor(sorted.length * 0.6)];
  const cut = paper - Math.max(50, paper * 0.25);
  // Ignore the outer 2% (table edges and shadows at the photo border).
  const mx = Math.ceil(c.width * 0.02);
  const my = Math.ceil(c.height * 0.02);
  let x0 = Infinity, y0 = Infinity, x1 = -1, y1 = -1, count = 0;
  for (let y = my; y < c.height - my; y++) {
    for (let x = mx; x < c.width - mx; x++) {
      if (ls[y * c.width + x] < cut) {
        count++;
        if (x < x0) x0 = x;
        if (x > x1) x1 = x;
        if (y < y0) y0 = y;
        if (y > y1) y1 = y;
      }
    }
  }
  if (count < 20) return null;
  const pad = Math.max(x1 - x0, y1 - y0) * 0.08 + 4;
  const box = {
    x: Math.max(0, (x0 - pad) / k),
    y: Math.max(0, (y0 - pad) / k),
    w: 0,
    h: 0,
  };
  box.w = Math.min(src.width, (x1 + pad) / k) - box.x;
  box.h = Math.min(src.height, (y1 + pad) / k) - box.y;
  return box;
}

/** Grow a box to an aspect ratio around its centre, keeping it inside the image. */
export function fitAspect(box, aspect, W, H) {
  let { x, y, w, h } = box;
  if (aspect) {
    if (w / h < aspect) w = h * aspect;
    else h = w / aspect;
    if (w > W) {
      w = W;
      h = w / aspect;
    }
    if (h > H) {
      h = H;
      w = h * aspect;
    }
    x = box.x + box.w / 2 - w / 2;
    y = box.y + box.h / 2 - h / 2;
  }
  x = Math.min(Math.max(0, x), W - w);
  y = Math.min(Math.max(0, y), H - h);
  return { x, y, w, h };
}

function drawStrip(ctx, w, h, top, strip) {
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, top, w, h - top);
  const band = h - top;
  const name = (strip.name || "").trim().toUpperCase();
  const date = (strip.date || "").trim();
  ctx.fillStyle = "#000";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const font = (px, bold) => `${bold ? "700 " : ""}${px}px Arial, Helvetica, sans-serif`;
  const fit = (text, px, bold) => {
    let size = px;
    ctx.font = font(size, bold);
    while (size > 6 && ctx.measureText(text).width > w * 0.94) {
      size -= 1;
      ctx.font = font(size, bold);
    }
    return size;
  };
  if (band >= 34 && name && date) {
    fit(name, Math.floor(band * 0.4), true);
    ctx.fillText(name, w / 2, top + band * 0.32);
    fit(date, Math.floor(band * 0.34), false);
    ctx.fillText(date, w / 2, top + band * 0.74);
  } else {
    const line = [name, date].filter(Boolean).join("  ");
    fit(line, Math.floor(band * 0.6), true);
    ctx.fillText(line, w / 2, top + band / 2);
  }
}

/**
 * Draw the crop at w x h with the chosen touches.
 * @param {{clean?: boolean, gray?: boolean, strip?: {name: string, date: string}|null}} opts
 */
export function render(src, crop, w, h, opts = {}) {
  const c = makeCanvas(w, h);
  const ctx = c.getContext("2d", { willReadFrequently: true });
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, c.width, c.height);
  const photoH = opts.strip ? c.height - stripHeight(c.height) : c.height;
  drawScaled(ctx, src, crop, 0, 0, c.width, photoH);
  if (opts.clean) whitenPaper(ctx, c.width, photoH);
  if (opts.gray) toGray(ctx, c.width, photoH);
  if (opts.strip) drawStrip(ctx, c.width, c.height, photoH, opts.strip);
  return c;
}

export function canvasToJpeg(c, quality) {
  return new Promise((resolve, reject) => {
    c.toBlob(
      (blob) => (blob ? blob.arrayBuffer().then((b) => resolve(new Uint8Array(b)), reject) : reject(new Error("encoding failed"))),
      "image/jpeg",
      quality,
    );
  });
}

// Exact-size rules keep their stated dpi; cm rules derive it so the print size stays right.
function dpiFor(plan, width) {
  if (plan.cm && !(plan.exact && plan.dpi)) return Math.round(width / (plan.cm.w / 2.54));
  return plan.dpi;
}

/** The crop aspect the editor should lock to for a rule (accounts for the name/date band). */
export function cropAspect(doc, withStrip) {
  const plan = planFor(doc);
  if (!plan.aspect) return null;
  if (!withStrip) return plan.aspect;
  return plan.width / (plan.height - stripHeight(plan.height));
}

/**
 * Produce a JPEG for one rule from a crop of a source canvas.
 * @returns {Promise<{bytes: Uint8Array, width: number, height: number, dpi: number|null, quality: number, padded: boolean, preview: HTMLCanvasElement}>}
 */
export async function fitImage(src, crop, doc, opts = {}) {
  const plan = planFor(doc);
  const base = outputSize(plan, crop.w, crop.h);
  const { down, up } = scalesFor(plan, base.width, base.height);
  const canvases = new Map();
  const at = (s) => {
    if (!canvases.has(s)) canvases.set(s, render(src, crop, base.width * s, base.height * s, opts));
    return canvases.get(s);
  };
  const encode = async (q, s) => {
    const c = at(s);
    const jpeg = await canvasToJpeg(c, q);
    const dpi = dpiFor(plan, c.width);
    return dpi ? setDpi(jpeg, dpi) : jpeg;
  };
  const r = await fitSize(encode, {
    minBytes: plan.minBytes,
    maxBytes: plan.maxBytes,
    scales: down,
    upScales: up,
    pad: padTo,
  });
  const c = at(r.scale);
  return { ...r, width: c.width, height: c.height, dpi: dpiFor(plan, c.width), preview: c };
}

/**
 * Combine pages (canvases) into one PDF inside a rule's size window.
 * @param {{canvas: HTMLCanvasElement}[]} pages
 */
export async function fitPdf(pages, doc, opts = {}) {
  const plan = planFor({ ...doc, formats: ["pdf"], kind: "document" });
  const sizes = pages.map(({ canvas }) => outputSize(plan, canvas.width, canvas.height));
  const scales = [1];
  for (let s = 0.85; s >= 0.33; s *= 0.85) scales.push(Math.round(s * 1000) / 1000);
  const cache = new Map();
  const pageAt = (i, s) => {
    const key = `${i}|${s}`;
    if (!cache.has(key)) {
      const { canvas } = pages[i];
      const { width, height } = sizes[i];
      cache.set(key, render(canvas, { x: 0, y: 0, w: canvas.width, h: canvas.height }, width * s, height * s, opts));
    }
    return cache.get(key);
  };
  const encode = async (q, s) => {
    const jpegs = [];
    for (let i = 0; i < pages.length; i++) jpegs.push(await canvasToJpeg(pageAt(i, s), q));
    const pdf = jpegsToPdf(jpegs, { title: opts.title });
    pdf.jpegs = jpegs;
    return pdf;
  };
  const r = await fitSize(encode, {
    minBytes: plan.minBytes,
    maxBytes: plan.maxBytes,
    scales,
    upScales: [1.25, 1.5],
    pad: (bytes, min) => jpegsToPdf(bytes.jpegs, { padTo: min, title: opts.title }),
    qMin: 0.35,
    qGood: 0.55,
  });
  return { ...r, pages: pages.length, preview: pageAt(0, r.scale) };
}
