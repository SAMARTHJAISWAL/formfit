import { test } from "node:test";
import assert from "node:assert/strict";
import { planFor, byteWindow, outputSize, scalesFor, checkFile, kindOf, wantsPdf, printSizeCm } from "../src/plan.js";

test("kinds come from document ids", () => {
  assert.equal(kindOf({ id: "photo" }), "photo");
  assert.equal(kindOf({ id: "postcard_photo" }), "postcard");
  assert.equal(kindOf({ id: "signature" }), "signature");
  assert.equal(kindOf({ id: "left_thumb" }), "thumb");
  assert.equal(kindOf({ id: "left_hand_fingers" }), "fingers");
  assert.equal(kindOf({ id: "declaration" }), "declaration");
  assert.equal(kindOf({ id: "caste_certificate" }), "document");
  assert.equal(wantsPdf({ formats: ["pdf"] }), true);
  assert.equal(wantsPdf({ formats: ["pdf", "jpg"] }), false);
});

test("byte window passes under both 1000- and 1024-byte KB", () => {
  const { minBytes, maxBytes } = byteWindow({ min_kb: 20, max_kb: 50 });
  assert.ok(minBytes >= 20 * 1024 && minBytes >= 20 * 1000);
  assert.ok(maxBytes <= 50 * 1000 && maxBytes <= 50 * 1024);
  assert.equal(byteWindow({ max_kb: 300 }).minBytes, 0);
  assert.equal(byteWindow({}).maxBytes, Infinity);
  const tight = byteWindow({ min_kb: 10, max_kb: 10.4 });
  assert.ok(tight.maxBytes > tight.minBytes);
});

test("exact pixel rules are fixed and never scale", () => {
  const p = planFor({ id: "photo", width_px: 200, height_px: 230, min_kb: 20, max_kb: 50 });
  assert.equal(p.exact, true);
  assert.deepEqual(outputSize(p, 1000, 1000), { width: 200, height: 230 });
  assert.deepEqual(scalesFor(p, 200, 230), { down: [1], up: [] });
});

test("cm rules pick a density and keep print size when scaled", () => {
  const p = planFor({ id: "signature", width_cm: 6, height_cm: 2 });
  assert.equal(p.aspect, 3);
  assert.equal(p.dpi, 200);
  assert.equal(p.width, Math.round((6 / 2.54) * 200));
  const cm = printSizeCm(p.width, p.height, p.dpi);
  assert.ok(Math.abs(cm.w - 6) < 0.05 && Math.abs(cm.h - 2) < 0.05);
});

test("pixel ranges clamp the default size into the range", () => {
  const p = planFor({ id: "photo", min_width_px: 350, max_width_px: 1000, min_height_px: 350, max_height_px: 1000 });
  assert.equal(p.exact, false);
  assert.ok(p.width >= 350 && p.width <= 1000);
  assert.ok(p.height >= 350 && p.height <= 1000);
  const s = scalesFor(p, p.width, p.height);
  for (const k of [...s.down, ...s.up]) {
    assert.ok(Math.round(p.width * k) >= 350 && Math.round(p.height * k) <= 1000);
  }
  assert.ok(s.up.length > 0);
});

test("free-aspect documents keep the crop's shape", () => {
  const p = planFor({ id: "caste_certificate", formats: ["pdf"] });
  assert.equal(p.aspect, null);
  assert.equal(p.pdf, true);
  const o = outputSize(p, 2480, 3508);
  assert.deepEqual(o, { width: 1240, height: 1754 });
  assert.deepEqual(outputSize(p, 800, 600), { width: 800, height: 600 }, "never upscales a small crop");
});

test("checkFile reports format, size, pixels and print size", () => {
  const doc = { formats: ["jpg", "jpeg"], min_kb: 20, max_kb: 50, width_px: 200, height_px: 230 };
  const good = checkFile(doc, { bytes: 30_000, type: "image/jpeg", width: 200, height: 230 });
  assert.ok(good.every((c) => c.ok), JSON.stringify(good));
  const bad = checkFile(doc, { bytes: 60_000, type: "image/png", width: 300, height: 230 });
  assert.deepEqual(bad.map((c) => c.ok), [false, false, false]);
  const cm = checkFile({ width_cm: 3.5, height_cm: 4.5 }, { bytes: 1, type: "image/jpeg", width: 276, height: 354, dpi: 200 });
  assert.equal(cm[0].id, "print");
  assert.equal(cm[0].ok, true);
  const decl = checkFile({ width_px: 800, height_px: 400, width_cm: 10, height_cm: 5, dpi: 200 }, { bytes: 1, type: "image/jpeg", width: 800, height: 400, dpi: 200 });
  assert.ok(decl.every((c) => c.ok), "rounded cm in the notice still passes");
  const off = checkFile({ width_cm: 3.5, height_cm: 4.5 }, { bytes: 1, type: "image/jpeg", width: 413, height: 531, dpi: 200 });
  assert.equal(off[0].ok, false, "5.2 cm is not 3.5 cm");
});
