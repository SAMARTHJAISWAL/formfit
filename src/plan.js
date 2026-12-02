// Turn a document rule (from presets.js) into concrete output targets:
// byte window, pixel size, aspect ratio, print density and the scales to search.

const CM_PER_INCH = 2.54;

// Sensible targets when a rule gives no pixel or cm size.
const KIND_DEFAULTS = {
  photo: { aspect: 3.5 / 4.5, width: 413 },
  postcard: { aspect: 4 / 6, width: 800 },
  signature: { aspect: 3, width: 420 },
  thumb: { aspect: 1, width: 300 },
  fingers: { aspect: null, width: 1200 }, // free aspect: width means the long side
  declaration: { aspect: 2, width: 800 },
  document: { aspect: null, width: 1754 }, // A4 long side at 150 dpi
};

/** Which kind of picture a document is, from its id and allowed formats. */
export function kindOf(doc) {
  const id = String(doc.id || "").toLowerCase();
  if (doc.kind) return doc.kind;
  if (id.includes("postcard")) return "postcard";
  if (id.includes("photo")) return "photo";
  if (id.includes("sign")) return "signature";
  if (id.includes("finger")) return "fingers";
  if (id.includes("thumb")) return "thumb";
  if (id.includes("declaration")) return "declaration";
  return "document";
}

/** True when the rule wants a PDF and doesn't accept a JPEG. */
export function wantsPdf(doc) {
  const f = (doc.formats || []).map((x) => x.toLowerCase());
  return f.includes("pdf") && !f.includes("jpg") && !f.includes("jpeg");
}

/**
 * Byte window that passes whether the site counts 1 KB as 1000 or 1024 bytes,
 * with a small safety margin inside each end.
 */
export function byteWindow(doc) {
  const margin = 200;
  let minBytes = doc.min_kb ? Math.ceil(doc.min_kb * 1024) + margin : 0;
  let maxBytes = doc.max_kb ? Math.floor(doc.max_kb * 1000) - margin : Infinity;
  if (maxBytes <= minBytes) {
    // Window narrower than the margins: fall back to the bare overlap.
    minBytes = doc.min_kb ? Math.ceil(doc.min_kb * 1024) : 0;
    maxBytes = doc.max_kb ? Math.floor(doc.max_kb * 1000) : Infinity;
  }
  return { minBytes, maxBytes };
}

const num = (v) => (typeof v === "number" && Number.isFinite(v) && v > 0 ? v : null);

// The dpi to write: the rule's own value, or 200 nudged into the rule's min/max range.
function targetDpi(doc) {
  if (num(doc.dpi)) return doc.dpi;
  if (num(doc.min_dpi) || num(doc.max_dpi)) return Math.min(Math.max(200, doc.min_dpi ?? 0), doc.max_dpi ?? Infinity);
  return null;
}

/**
 * Concrete targets for one document.
 * @returns {{kind: string, pdf: boolean, exact: boolean, aspect: number|null, width: number,
 *   height: number|null, bounds: {minW: number|null, maxW: number|null, minH: number|null, maxH: number|null},
 *   cm: {w: number, h: number}|null, dpi: number|null, minBytes: number, maxBytes: number}}
 */
export function planFor(doc) {
  const kind = kindOf(doc);
  const pdf = wantsPdf(doc);
  const def = KIND_DEFAULTS[kind];
  const { minBytes, maxBytes } = byteWindow(doc);
  const wPx = num(doc.width_px);
  const hPx = num(doc.height_px);
  const wCm = num(doc.width_cm);
  const hCm = num(doc.height_cm);
  const cm = wCm && hCm ? { w: wCm, h: hCm } : null;
  const bounds = {
    minW: num(doc.min_width_px),
    maxW: num(doc.max_width_px),
    minH: num(doc.min_height_px),
    maxH: num(doc.max_height_px),
  };

  if (wPx && hPx) {
    const dpi = targetDpi(doc) ?? (cm ? Math.round(wPx / (cm.w / CM_PER_INCH)) : null);
    return {
      kind, pdf, exact: true, aspect: wPx / hPx, width: wPx, height: hPx,
      bounds: { minW: wPx, maxW: wPx, minH: hPx, maxH: hPx }, cm, dpi, minBytes, maxBytes,
    };
  }

  let aspect = cm ? cm.w / cm.h : def.aspect;
  if (aspect === null && bounds.minW && bounds.minH && bounds.minW === bounds.maxW && bounds.minH === bounds.maxH) {
    aspect = bounds.minW / bounds.minH;
  }
  if ("aspect" in doc) aspect = num(doc.aspect);
  let dpi = targetDpi(doc);
  let width;
  if (cm) {
    dpi ??= 200;
    width = num(doc.prefer_width_px) ?? Math.round((cm.w / CM_PER_INCH) * dpi);
  } else {
    width = num(doc.prefer_width_px) ?? def.width;
  }
  let height = aspect ? Math.round(width / aspect) : null;
  ({ width, height } = clampToBounds(width, height, aspect, bounds));
  if (cm) dpi = Math.round(width / (cm.w / CM_PER_INCH));
  return { kind, pdf, exact: false, aspect, width, height, bounds, cm, dpi, minBytes, maxBytes };
}

// Scale (width, height) to sit inside the min/max pixel bounds, keeping the aspect ratio.
function clampToBounds(width, height, aspect, b) {
  let w = width;
  const grow = Math.max(
    b.minW ? b.minW / w : 1,
    b.minH && height ? b.minH / height : 1,
  );
  if (grow > 1) w = Math.ceil(w * grow);
  let h = aspect ? Math.round(w / aspect) : height;
  const shrink = Math.min(b.maxW ? b.maxW / w : 1, b.maxH && h ? b.maxH / h : 1);
  if (shrink < 1) {
    w = Math.floor(w * shrink);
    h = aspect ? Math.round(w / aspect) : h && Math.floor(h * shrink);
  }
  return { width: w, height: h };
}

/**
 * Pixel size of the output for a crop of cropW x cropH source pixels.
 * Fixed-aspect rules use the planned size; free-aspect ones keep the crop's shape.
 */
export function outputSize(plan, cropW, cropH) {
  if (plan.exact || plan.aspect) return { width: plan.width, height: plan.height };
  const long = Math.max(cropW, cropH);
  const target = Math.min(long, plan.width);
  let k = target / long;
  const b = plan.bounds;
  const grow = Math.max(b.minW ? b.minW / (cropW * k) : 1, b.minH ? b.minH / (cropH * k) : 1);
  if (grow > 1) k *= grow;
  const shrink = Math.min(b.maxW ? b.maxW / (cropW * k) : 1, b.maxH ? b.maxH / (cropH * k) : 1);
  if (shrink < 1) k *= shrink;
  return { width: Math.max(1, Math.round(cropW * k)), height: Math.max(1, Math.round(cropH * k)) };
}

/**
 * Scales to try around the output size: shrinking ones for maxBytes (largest first),
 * growing ones for minBytes. Bounded by the rule's pixel limits; exact sizes never scale.
 */
export function scalesFor(plan, width, height) {
  if (plan.exact) return { down: [1], up: [] };
  const b = plan.bounds;
  const fits = (s) => {
    const w = Math.round(width * s);
    const h = Math.round(height * s);
    if (w < 16 || h < 16) return false;
    if (b.minW && w < b.minW) return false;
    if (b.minH && h < b.minH) return false;
    if (b.maxW && w > b.maxW) return false;
    if (b.maxH && h > b.maxH) return false;
    return true;
  };
  const down = [1];
  for (let s = 0.85; s >= 0.2; s *= 0.85) if (fits(s)) down.push(Math.round(s * 1000) / 1000);
  const up = [];
  for (const s of [1.25, 1.5, 2, 2.5]) if (fits(s)) up.push(s);
  return { down, up };
}

/** Height of the white band that carries the name and date, for an output of height h. */
export function stripHeight(h) {
  return Math.max(16, Math.round(h * 0.16));
}

/** Physical print size in cm for a pixel size at a density. */
export function printSizeCm(width, height, dpi) {
  if (!dpi) return null;
  const f = CM_PER_INCH / dpi;
  return { w: Math.round(width * f * 100) / 100, h: Math.round(height * f * 100) / 100 };
}

const fmtKb = (bytes) => `${(bytes / 1024).toFixed(1)} KB`;

/**
 * Check a finished (or user-supplied) file against a rule.
 * @param {object} doc rule from presets.js
 * @param {{bytes: number, type: string, width?: number, height?: number, dpi?: number|null}} f
 * @returns {{id: string, label: string, ok: boolean, detail: string}[]}
 */
export function checkFile(doc, f) {
  const out = [];
  const formats = (doc.formats || []).map((x) => x.toLowerCase());
  const type = f.type === "image/jpeg" ? "jpg" : f.type === "application/pdf" ? "pdf" : f.type === "image/png" ? "png" : f.type;
  if (formats.length) {
    const ok = formats.includes(type) || (type === "jpg" && formats.includes("jpeg"));
    out.push({ id: "format", label: "Format", ok, detail: `${type.toUpperCase()} (allowed: ${formats.map((x) => x.toUpperCase()).join(", ")})` });
  }
  if (doc.min_kb || doc.max_kb) {
    const lo = doc.min_kb ? f.bytes >= doc.min_kb * 1024 : true;
    const hi = doc.max_kb ? f.bytes <= doc.max_kb * 1000 : true;
    const range = doc.min_kb && doc.max_kb ? `${doc.min_kb}–${doc.max_kb} KB` : doc.max_kb ? `up to ${doc.max_kb} KB` : `at least ${doc.min_kb} KB`;
    out.push({ id: "size", label: "File size", ok: lo && hi, detail: `${fmtKb(f.bytes)} (allowed: ${range})` });
  }
  if (f.width && f.height) {
    const wPx = num(doc.width_px);
    const hPx = num(doc.height_px);
    if (wPx && hPx) {
      out.push({ id: "pixels", label: "Pixels", ok: f.width === wPx && f.height === hPx, detail: `${f.width} × ${f.height} (wanted: ${wPx} × ${hPx})` });
    } else if (doc.min_width_px || doc.max_width_px || doc.min_height_px || doc.max_height_px) {
      const ok =
        (!doc.min_width_px || f.width >= doc.min_width_px) &&
        (!doc.max_width_px || f.width <= doc.max_width_px) &&
        (!doc.min_height_px || f.height >= doc.min_height_px) &&
        (!doc.max_height_px || f.height <= doc.max_height_px);
      const wr = `${doc.min_width_px ?? "any"}–${doc.max_width_px ?? "any"}`;
      const hr = `${doc.min_height_px ?? "any"}–${doc.max_height_px ?? "any"}`;
      out.push({ id: "pixels", label: "Pixels", ok, detail: `${f.width} × ${f.height} (wanted: width ${wr}, height ${hr})` });
    }
    if (num(doc.min_dpi) || num(doc.max_dpi)) {
      const ok = Boolean(f.dpi && f.dpi >= (doc.min_dpi ?? 0) && f.dpi <= (doc.max_dpi ?? Infinity));
      const want = doc.min_dpi && doc.max_dpi ? `${doc.min_dpi}–${doc.max_dpi}` : doc.min_dpi ? `at least ${doc.min_dpi}` : `up to ${doc.max_dpi}`;
      out.push({ id: "dpi", label: "Resolution", ok, detail: `${f.dpi ?? "unknown"} dpi (wanted: ${want})` });
    }
    const mw = num(doc.max_width_cm);
    const mh = num(doc.max_height_cm);
    if (mw && mh && f.dpi) {
      const p = printSizeCm(f.width, f.height, f.dpi);
      out.push({ id: "print", label: "Print size", ok: p.w <= mw && p.h <= mh, detail: `${p.w} × ${p.h} cm at ${f.dpi} dpi (wanted: within ${mw} × ${mh} cm)` });
    }
    const wCm = num(doc.width_cm);
    const hCm = num(doc.height_cm);
    if (wCm && hCm && f.dpi) {
      const p = printSizeCm(f.width, f.height, f.dpi);
      // Notices round (800 × 400 px "at 200 dpi" is 10.16 × 5.08 cm, written as 10 × 5 cm), so allow 3%.
      const near = (a, b) => Math.abs(a - b) <= Math.max(0.1, b * 0.03);
      const ok = near(p.w, wCm) && near(p.h, hCm);
      out.push({ id: "print", label: "Print size", ok, detail: `${p.w} × ${p.h} cm at ${f.dpi} dpi (wanted: ${wCm} × ${hCm} cm)` });
    }
  }
  return out;
}
