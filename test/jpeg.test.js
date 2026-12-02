import { test } from "node:test";
import assert from "node:assert/strict";
import { isJpeg, readDpi, setDpi, padTo, readJpegSize } from "../src/jpeg.js";
import { fakeJpeg } from "./helpers.js";

test("reads width and height from SOF", () => {
  assert.deepEqual(readJpegSize(fakeJpeg({ width: 413, height: 531 })), { width: 413, height: 531 });
  assert.equal(readJpegSize(Uint8Array.of(1, 2, 3)), null);
});

test("setDpi rewrites an existing JFIF header in place", () => {
  const src = fakeJpeg();
  assert.equal(readDpi(src), null); // units 0 = aspect only
  const out = setDpi(src, 200);
  assert.equal(out.length, src.length);
  assert.deepEqual(readDpi(out), { x: 200, y: 200 });
  assert.deepEqual(readJpegSize(out), { width: 200, height: 230 });
  assert.equal(readDpi(src), null, "input untouched");
});

test("setDpi inserts a JFIF header when missing", () => {
  const src = fakeJpeg({ jfif: false });
  const out = setDpi(src, 300);
  assert.equal(out.length, src.length + 18);
  assert.ok(isJpeg(out));
  assert.deepEqual(readDpi(out), { x: 300, y: 300 });
  assert.deepEqual(readJpegSize(out), { width: 200, height: 230 });
});

test("setDpi rejects non-JPEG input and silly values", () => {
  assert.throws(() => setDpi(Uint8Array.of(0x89, 0x50, 0x4e, 0x47), 200));
  assert.throws(() => setDpi(fakeJpeg(), 0));
});

test("padTo grows to the minimum with comment segments after APP0", () => {
  const src = fakeJpeg();
  const out = padTo(src, 20_000);
  assert.ok(out.length >= 20_000 && out.length <= 20_003);
  assert.deepEqual([...out.subarray(0, 20)], [...src.subarray(0, 20)], "SOI + APP0 first");
  assert.deepEqual([out[20], out[21]], [0xff, 0xfe], "COM follows the header");
  assert.deepEqual(readJpegSize(out), { width: 200, height: 230 });
  assert.deepEqual([...out.subarray(-2)], [0xff, 0xd9]);
});

test("padTo spans several segments for large gaps and is a no-op when big enough", () => {
  const src = fakeJpeg();
  const out = padTo(src, 200_000);
  assert.ok(out.length >= 200_000);
  assert.deepEqual(readJpegSize(out), { width: 200, height: 230 });
  assert.equal(padTo(src, 10), src);
});
