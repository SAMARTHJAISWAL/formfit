// Minimal PDF writer: one JPEG per page, embedded as-is (DCTDecode), no dependencies.

import { readJpegSize } from "./jpeg.js";

const enc = new TextEncoder();
const A4_SHORT = 595.28; // points
const A4_LONG = 841.89;

/**
 * Page size in points for an image: A4 width (portrait) or A4 height (landscape),
 * with the other side following the image's shape so there are no white bars.
 */
export function pageSizeFor(width, height) {
  if (width > height) return { w: A4_LONG, h: (A4_LONG * height) / width };
  return { w: A4_SHORT, h: (A4_SHORT * height) / width };
}

const fmt = (n) => (Math.round(n * 100) / 100).toString();

/**
 * @param {Uint8Array[]} jpegs one baseline JPEG per page (as produced by canvas.toBlob)
 * @param {{padTo?: number, title?: string}} [opts] padTo grows the file to at least this many bytes
 *   with comment lines, for forms that set a minimum size.
 * @returns {Uint8Array}
 */
export function jpegsToPdf(jpegs, opts = {}) {
  if (!jpegs.length) throw new RangeError("no pages");
  const build = (padding) => {
    const chunks = [];
    const offsets = [];
    let length = 0;
    const push = (c) => {
      const b = typeof c === "string" ? enc.encode(c) : c;
      chunks.push(b);
      length += b.length;
    };
    push("%PDF-1.4\n%\xE2\xE3\xCF\xD3\n");
    if (padding > 0) {
      const line = `%${" ".repeat(78)}\n`;
      let left = padding;
      while (left > 0) {
        const n = Math.min(left, line.length);
        push(n >= 2 ? `%${" ".repeat(n - 2)}\n` : "\n");
        left -= n;
      }
    }
    const n = jpegs.length;
    // Object numbers: 1 catalog, 2 pages, 3 info, then per page i: page, content, image.
    const pageObj = (i) => 4 + i * 3;
    const obj = (num, body) => {
      offsets[num] = length;
      push(`${num} 0 obj\n`);
      for (const part of body) push(part);
      push("\nendobj\n");
    };
    obj(1, ["<< /Type /Catalog /Pages 2 0 R >>"]);
    const kids = Array.from({ length: n }, (_, i) => `${pageObj(i)} 0 R`).join(" ");
    obj(2, [`<< /Type /Pages /Kids [${kids}] /Count ${n} >>`]);
    const title = (opts.title || "formfit").replace(/[()\\]/g, "");
    obj(3, [`<< /Producer (formfit) /Title (${title}) >>`]);
    jpegs.forEach((jpeg, i) => {
      const size = readJpegSize(jpeg);
      if (!size) throw new Error(`page ${i + 1} is not a JPEG`);
      const page = pageSizeFor(size.width, size.height);
      const p = pageObj(i);
      const content = `q ${fmt(page.w)} 0 0 ${fmt(page.h)} 0 0 cm /Im0 Do Q`;
      obj(p, [
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${fmt(page.w)} ${fmt(page.h)}] ` +
          `/Resources << /XObject << /Im0 ${p + 2} 0 R >> >> /Contents ${p + 1} 0 R >>`,
      ]);
      obj(p + 1, [`<< /Length ${content.length} >>\nstream\n${content}\nendstream`]);
      obj(p + 2, [
        `<< /Type /XObject /Subtype /Image /Width ${size.width} /Height ${size.height} ` +
          `/ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpeg.length} >>\nstream\n`,
        jpeg,
        "\nendstream",
      ]);
    });
    const count = 4 + n * 3;
    const xref = length;
    let table = `xref\n0 ${count}\n0000000000 65535 f \n`;
    for (let k = 1; k < count; k++) table += `${String(offsets[k]).padStart(10, "0")} 00000 n \n`;
    push(table);
    push(`trailer\n<< /Size ${count} /Root 1 0 R /Info 3 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
    const out = new Uint8Array(length);
    let at = 0;
    for (const c of chunks) {
      out.set(c, at);
      at += c.length;
    }
    return out;
  };
  const plain = build(0);
  if (!opts.padTo || plain.length >= opts.padTo) return plain;
  return build(opts.padTo - plain.length);
}
