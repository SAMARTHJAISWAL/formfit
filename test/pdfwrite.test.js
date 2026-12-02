import { test } from "node:test";
import assert from "node:assert/strict";
import { jpegsToPdf, pageSizeFor } from "../src/pdfwrite.js";
import { fakeJpeg } from "./helpers.js";

const text = (b) => Buffer.from(b).toString("latin1");

test("page size follows the image shape at A4 width", () => {
  const p = pageSizeFor(1240, 1754);
  assert.equal(p.w, 595.28);
  assert.ok(Math.abs(p.h - 842) < 1);
  assert.equal(pageSizeFor(1754, 1240).w, 841.89);
});

test("writes a PDF whose xref offsets point at each object", () => {
  const pdf = jpegsToPdf([fakeJpeg({ width: 1240, height: 1754 }), fakeJpeg({ width: 1754, height: 1240 })]);
  const s = text(pdf);
  assert.ok(s.startsWith("%PDF-1.4"));
  assert.ok(s.trimEnd().endsWith("%%EOF"));
  const startxref = Number(s.match(/startxref\n(\d+)/)[1]);
  assert.ok(s.slice(startxref).startsWith("xref"));
  const rows = s.slice(startxref).split("\n").slice(3).filter((l) => / n $/.test(l));
  assert.equal(rows.length, 3 + 2 * 3);
  rows.forEach((row, i) => {
    const off = Number(row.slice(0, 10));
    assert.ok(s.slice(off).startsWith(`${i + 1} 0 obj`), `object ${i + 1} at ${off}`);
  });
  assert.match(s, /\/Count 2/);
  assert.match(s, /\/Width 1754 \/Height 1240/);
});

test("pads to a minimum size and keeps offsets valid", () => {
  const pdf = jpegsToPdf([fakeJpeg()], { padTo: 60_000 });
  assert.ok(pdf.length >= 60_000 && pdf.length < 60_200);
  const s = text(pdf);
  const startxref = Number(s.match(/startxref\n(\d+)/)[1]);
  const first = Number(s.slice(startxref).split("\n")[3].slice(0, 10));
  assert.ok(s.slice(first).startsWith("1 0 obj"));
});

test("rejects non-JPEG pages and empty input", () => {
  assert.throws(() => jpegsToPdf([]));
  assert.throws(() => jpegsToPdf([Uint8Array.of(1, 2, 3)]));
});
