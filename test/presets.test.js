import { test } from "node:test";
import assert from "node:assert/strict";
import { EXAMS, GROUPS } from "../src/presets.js";
import { planFor, kindOf } from "../src/plan.js";

const groupIds = new Set(GROUPS.map((g) => g.id));

test("exam ids are unique and every exam is in a known group", () => {
  const ids = EXAMS.map((e) => e.id);
  assert.equal(new Set(ids).size, ids.length);
  for (const e of EXAMS) assert.ok(groupIds.has(e.group), `${e.id} group ${e.group}`);
});

test("every exam cites an https source and a check date", () => {
  for (const e of EXAMS) {
    assert.match(e.source?.url ?? "", /^https:\/\//, e.id);
    assert.match(e.checked_on, /^\d{4}-\d{2}-\d{2}$/, e.id);
    assert.ok(e.short && e.name, e.id);
  }
});

test("every uploadable document has formats and a sane size window", () => {
  for (const e of EXAMS) {
    const docIds = e.documents.map((d) => d.id);
    assert.equal(new Set(docIds).size, docIds.length, `${e.id} duplicate docs`);
    for (const d of e.documents) {
      const where = `${e.id}/${d.id}`;
      assert.ok(d.label, where);
      if (!d.upload) continue;
      assert.ok(d.formats.length, `${where} formats`);
      if (d.min_kb != null && d.max_kb != null) assert.ok(d.min_kb < d.max_kb, `${where} kb window`);
      if (d.width_px || d.height_px) assert.ok(d.width_px && d.height_px, `${where} both px`);
      const plan = planFor(d);
      assert.ok(plan.maxBytes > plan.minBytes, `${where} byte window`);
      if (!plan.pdf && plan.aspect) {
        assert.ok(plan.width > 0 && plan.height > 0, `${where} size`);
        const b = plan.bounds;
        if (b.minW) assert.ok(plan.width >= b.minW, `${where} minW`);
        if (b.maxW) assert.ok(plan.width <= b.maxW, `${where} maxW`);
        if (b.minH) assert.ok(plan.height >= b.minH, `${where} minH`);
        if (b.maxH) assert.ok(plan.height <= b.maxH, `${where} maxH`);
      }
    }
  }
});

test("declarations come with the text to write", () => {
  for (const e of EXAMS) {
    if (e.documents.some((d) => kindOf(d) === "declaration" && d.upload)) {
      assert.ok(e.declaration_text && e.declaration_text.length > 40, `${e.id} declaration text`);
    }
  }
});
