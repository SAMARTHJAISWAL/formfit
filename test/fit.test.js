import { test } from "node:test";
import assert from "node:assert/strict";
import { fitSize, FitError } from "../src/fit.js";

// Fake encoder: size grows with quality and with area (scale squared).
const encoder = (base, calls = []) => async (q, s) => {
  calls.push([q, s]);
  return new Uint8Array(Math.round(base * s * s * (0.15 + q * q)));
};

test("keeps top quality when it already fits", async () => {
  const r = await fitSize(encoder(10_000), { maxBytes: 50_000 });
  assert.equal(r.quality, 0.92);
  assert.equal(r.scale, 1);
  assert.equal(r.padded, false);
});

test("bisects quality to land just under the maximum", async () => {
  const r = await fitSize(encoder(60_000), { minBytes: 20_000, maxBytes: 50_000 });
  assert.ok(r.bytes.length <= 50_000 && r.bytes.length >= 45_000, `got ${r.bytes.length}`);
  assert.ok(r.quality > 0.6 && r.quality < 0.92);
  assert.ok(r.tries <= 10);
});

test("shrinks the picture when quality alone would go below the good threshold", async () => {
  const r = await fitSize(encoder(400_000), { maxBytes: 50_000, scales: [1, 0.85, 0.7, 0.5, 0.4] });
  assert.ok(r.scale < 1);
  assert.ok(r.quality >= 0.6);
  assert.ok(r.bytes.length <= 50_000);
});

test("drops below qMin at the smallest scale before giving up", async () => {
  const r = await fitSize(encoder(400_000), { maxBytes: 70_000 });
  assert.ok(r.quality < 0.3);
  assert.ok(r.bytes.length <= 70_000);
});

test("throws too-big when nothing fits", async () => {
  await assert.rejects(fitSize(encoder(10_000_000), { maxBytes: 1000 }), (e) => e instanceof FitError && e.code === "too-big");
});

test("raises quality, then grows, then pads to reach the minimum", async () => {
  // Quality 1 alone is enough.
  let r = await fitSize(encoder(9_000), { minBytes: 9_500, maxBytes: 20_000 });
  assert.ok(r.bytes.length >= 9_500 && r.bytes.length <= 20_000);
  assert.equal(r.padded, false);
  // Needs a bigger picture.
  r = await fitSize(encoder(5_000), { minBytes: 9_000, maxBytes: 20_000, upScales: [1.25, 1.5] });
  assert.ok(r.scale > 1);
  assert.ok(r.bytes.length >= 9_000 && r.bytes.length <= 20_000);
  // Fixed size: pad.
  const pad = (b, min) => new Uint8Array(min);
  r = await fitSize(encoder(2_000), { minBytes: 10_000, maxBytes: 20_000, pad });
  assert.equal(r.padded, true);
  assert.equal(r.bytes.length, 10_000);
});

test("without a pad function it returns the best under-minimum result", async () => {
  const r = await fitSize(encoder(2_000), { minBytes: 10_000, maxBytes: 20_000 });
  assert.equal(r.padded, false);
  assert.ok(r.bytes.length < 10_000);
  assert.equal(r.quality, 1);
});

test("caches repeated encodes", async () => {
  const calls = [];
  await fitSize(encoder(60_000, calls), { minBytes: 20_000, maxBytes: 50_000 });
  const keys = calls.map((c) => c.join("|"));
  assert.equal(new Set(keys).size, keys.length);
});

test("rejects an empty window", async () => {
  await assert.rejects(fitSize(encoder(1), { minBytes: 5, maxBytes: 5 }), RangeError);
});
