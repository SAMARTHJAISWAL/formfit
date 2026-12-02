// Byte-level helpers for the baseline JPEGs a browser canvas produces.
// Pure functions over Uint8Array so they run the same in Node tests and the page.

export function isJpeg(bytes) {
  return bytes.length > 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
}

function hasJfifApp0(bytes) {
  return (
    bytes[2] === 0xff && bytes[3] === 0xe0 &&
    bytes[6] === 0x4a && bytes[7] === 0x46 && bytes[8] === 0x49 && bytes[9] === 0x46 && bytes[10] === 0x00
  );
}

// Where new segments can go: right after SOI and, if present, the JFIF APP0 header
// (JFIF requires APP0 to come first).
function headerEnd(bytes) {
  if (hasJfifApp0(bytes)) return 4 + ((bytes[4] << 8) | bytes[5]);
  return 2;
}

function concat(parts) {
  const total = parts.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Read the print density stored in the JFIF header, or null when there is none. */
export function readDpi(bytes) {
  if (!isJpeg(bytes) || !hasJfifApp0(bytes)) return null;
  const units = bytes[13];
  const x = (bytes[14] << 8) | bytes[15];
  const y = (bytes[16] << 8) | bytes[17];
  if (units === 1) return { x, y };
  if (units === 2) return { x: Math.round(x * 2.54), y: Math.round(y * 2.54) };
  return null;
}

/**
 * Stamp a print density (dots per inch) into the JFIF header so that
 * pixels / dpi gives the intended size in inches. Inserts a JFIF APP0 header
 * when the file has none. Returns a new array.
 */
export function setDpi(bytes, dpi) {
  if (!isJpeg(bytes)) throw new Error("not a JPEG file");
  const d = Math.round(dpi);
  if (!(d >= 1 && d <= 0xffff)) throw new RangeError(`dpi out of range: ${dpi}`);
  if (hasJfifApp0(bytes)) {
    const out = bytes.slice();
    out[13] = 1;
    out[14] = d >> 8;
    out[15] = d & 0xff;
    out[16] = d >> 8;
    out[17] = d & 0xff;
    return out;
  }
  const app0 = Uint8Array.of(
    0xff, 0xe0, 0x00, 0x10, 0x4a, 0x46, 0x49, 0x46, 0x00, 0x01, 0x01,
    0x01, d >> 8, d & 0xff, d >> 8, d & 0xff, 0x00, 0x00,
  );
  return concat([bytes.subarray(0, 2), app0, bytes.subarray(2)]);
}

/**
 * Grow a JPEG to at least `minBytes` by inserting comment (COM) segments after the
 * header. Image data is untouched; decoders skip comments. May overshoot by up to 3 bytes.
 */
export function padTo(bytes, minBytes) {
  if (!isJpeg(bytes)) throw new Error("not a JPEG file");
  if (bytes.length >= minBytes) return bytes;
  const segs = [];
  let need = minBytes - bytes.length;
  while (need > 0) {
    const total = Math.max(4, Math.min(need, 4 + 65533));
    const payload = total - 4;
    const seg = new Uint8Array(total).fill(0x20);
    seg[0] = 0xff;
    seg[1] = 0xfe;
    seg[2] = (payload + 2) >> 8;
    seg[3] = (payload + 2) & 0xff;
    segs.push(seg);
    need -= total;
  }
  const at = headerEnd(bytes);
  return concat([bytes.subarray(0, at), ...segs, bytes.subarray(at)]);
}

/** Width and height from the first SOF marker, or null. Works on any baseline/progressive JPEG. */
export function readJpegSize(bytes) {
  if (!isJpeg(bytes)) return null;
  let i = 2;
  while (i + 9 < bytes.length) {
    if (bytes[i] !== 0xff) return null;
    const marker = bytes[i + 1];
    if (marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7) || marker === 0x01 || marker === 0xff) {
      i += marker === 0xff ? 1 : 2;
      continue;
    }
    const len = (bytes[i + 2] << 8) | bytes[i + 3];
    const isSof = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isSof) {
      return { height: (bytes[i + 5] << 8) | bytes[i + 6], width: (bytes[i + 7] << 8) | bytes[i + 8] };
    }
    i += 2 + len;
  }
  return null;
}
