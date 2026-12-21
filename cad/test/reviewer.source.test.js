"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const R = require("../reviewer.js");

function base() { return { ents: [], layers: {}, unitKnown: true, sheets: [{ titleBlock: { project: "P", date: "2026-01-01", scale: "1:100" }, scaleMentioned: true, signatureSlot: true }], zoneCheck: { hits: [], unchecked: 0 }, assumed: [], notes: [], sgTrailLen: 1, loss: 0, unsupportedCount: 0, rawCount: 0 }; }
function one(rule, patch) { const s = base(); patch(s); const out = R.run(s, { includeTail: true }); assert.ok(out.ran.includes(rule)); assert.ok(out.findings.some(x => x.rule === rule), rule + " should fire"); return out; }
function none(rule, patch) { const s = base(); patch(s); const out = R.run(s, { includeTail: true }); assert.equal(out.findings.some(x => x.rule === rule), false, rule + " should stay quiet"); }

test("R01-R11 each fire on a small fixture and clean states do not", () => {
  one("R01", s => { s.unitKnown = false; }); none("R01", s => { s.unitKnown = true; });
  one("R02", s => { s.ents = [{ id: 7, t: "PL", closed: true, selfInt: 1, layer: "A" }]; }); none("R02", s => { s.ents = [{ id: 7, t: "PL", closed: true, selfInt: 0 }]; });
  one("R03", s => { s.zoneCheck.hits = [{ id: 2, layer: "A", zone: "NO" }]; }); none("R03", s => {});
  one("R04", s => { s.zoneCheck.unchecked = 2; }); none("R04", s => {});
  one("R05", s => { s.layers.A = { visible: false }; s.ents = [{ id: 4, layer: "A" }]; }); none("R05", s => { s.layers.A = { visible: true }; s.ents = [{ id: 4, layer: "A" }]; });
  one("R06", s => { s.loss = 1; }); none("R06", s => {});
  one("R08", s => { s.assumed = [{ key: "x", label: "X", edited: false }]; }); none("R08", s => { s.assumed = [{ key: "x", edited: true }]; });
  one("R09", s => { s.notes = ["UNASSIGNED AREA 2"]; }); none("R09", s => { s.notes = ["AREA 2"]; });
  one("R10", s => { s.notes = ["FOUNDATION: NOT DESIGNED"]; }); none("R10", s => { s.notes = ["FOUNDATION: DESIGNED"]; });
  one("R11", s => { s.sgTrailLen = 0; }); none("R11", s => { s.sgTrailLen = 1; });
  one("R12", s => { s.sheets = []; }); none("R12", s => { s.sheets = [{ titleBlock: { project: "P", date: "2026-01-01", scale: "1:100" }, scaleMentioned: true, signatureSlot: true }]; });
  one("R05", s => { s.layers.D = { plot: false }; s.ents = [{ id: 9, layer: "D" }]; });
  none("R05", s => { s.layers.D = {}; s.ents = [{ id: 9, layer: "D" }]; });
});

test("stable ids, ordering, counts, forbidden wording and notCovered", () => {
  const s = base(); s.unitKnown = false; s.notes = ["NOT DESIGNED", "UNASSIGNED AREA"]; s.sgTrailLen = 0;
  const a = R.run(s, { includeTail: true }); const b = R.run(JSON.parse(JSON.stringify(s)), { includeTail: true });
  assert.deepEqual(a.findings.map(x => x.id), b.findings.map(x => x.id));
  assert.deepEqual(a.findings.map(x => x.sev), ["high", "high", "medium", "low"]);
  assert.equal(a.counts.high, 2); assert.deepEqual(a.notCovered, ["الإنشائي", "الأحمال", "الأكواد المعمارية", "الحريق", "الكهرباء", "الصحي"]);
  assert.equal(R.validText(a), true);
  for (const f of a.findings) for (const k of ["ar", "en", "fr"]) assert.match(f.text[k], /لقيت|Found|trouvé/i);
});

test("runAsync returns the same pure result and reports progress", async () => {
  const s = base(); s.ents = Array.from({ length: 5000 }, (_, i) => ({ id: i, t: "PL", closed: true, selfInt: 0 }));
  let p = 0; const a = R.run(s, { includeTail: true }); const b = await R.runAsync(s, { sliceMs: 1, includeTail: true, onProgress: x => { p = x; } });
  assert.deepEqual(b, a); assert.equal(p, 1);
});


test("pure decision, signature note and report helpers", () => {
  const s = base(); s.unitKnown = false; s.sgTrailLen = 0; const out = R.run(s, { includeTail: true });
  const rows = R.ordered(out.findings, 200); assert.equal(rows.total, out.findings.length);
  let ds = R.updateDecision([], out.findings[0].id, "accept", "ملاحظة <x>", 123, "مهندس");
  assert.equal(ds.length, 1); assert.equal(ds[0].note, "ملاحظة <x>");
  assert.match(R.signatureNote(out.findings, ds), /^review: قبول 1 رفض 0 مفتوح 1$/);
  const html = R.reportHtml(out, ds, "2026-12-20", "ar");
  assert.match(html, /&lt;x&gt;/); assert.ok(html.indexOf("accept") < html.indexOf("مفتوحة") || !html.includes("مفتوحة")); assert.doesNotMatch(html, /approved|compliant|safe|conforme|سليم|آمن|معتمد|مطابق/i);
});

test("drawing fingerprint stays stable and detects one changed entity", () => {
  const a = { ents: [{ id: 1, t: "L", a: [0, 0], b: [1, 1] }], layers: { "0": { color: 7 } }, sheets: [{ title: "A" }] };
  const same = JSON.parse(JSON.stringify(a)); const changed = JSON.parse(JSON.stringify(a)); changed.ents[0].b = [2, 1];
  assert.equal(R.docFingerprint(a), R.docFingerprint(same)); assert.notEqual(R.docFingerprint(a), R.docFingerprint(changed));
  assert.equal(R.signatureState(a, [{ ts: "t", fp: R.docFingerprint(a) }]).changed, false);
  assert.equal(R.signatureState(changed, [{ ts: "t", fp: R.docFingerprint(a) }]).changed, true);
});
