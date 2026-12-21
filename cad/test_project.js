/* FAKE values only. */
const assert = require("assert"), P = require("./rebarproject.js"), B = require("./barsched.js"), CD = require("./coldetail.js"), CAD = require(process.env.CADCORE), R = require(process.env.REBAR);
const els = [{ type: "beam", mark: "B1", span: 4000, width: 250, depth: 600, cover: 25, top: { n: 2, dia: 16 }, bottom: { n: 3, dia: 16 }, stirrupDia: 10, spacing: 200, supportSpacing: 100, supportLength: 600 },
  { type: "footing", mark: "F1", lx: 1500, ly: 1500, cover: 50, dia: 12, spacingX: 150, spacingY: 150 },
  { type: "column", mark: "C1", mainDia: 16, stirrupDia: 10 }];
const keys = P.requiredKeys(els); console.log(keys.length, "keys the engineer must supply:\n" + keys.join(", "));
const values = {}, clauses = {}; keys.forEach(k => { clauses[k] = "FAKE"; values[k] = k === "stirrup.dimensionBasis" ? "outer" : k.startsWith("shape.") ? "S" : k.startsWith("bar.unitWeight") ? 1.5 : k.includes("anchorage") ? 600 : k.includes("lap") ? 800 : k.startsWith("hook.allowance") ? 100 : k.startsWith("bend.deduction90") ? 20 : k.startsWith("bend.deduction135") ? 30 : k.includes("endLeg") ? 200 : k === "col.maxClearBarSpacing" ? 250 : k.startsWith("hook.drawLength") ? 75 : 50; });
values["example.stirrup"] = { width: 300, depth: 300, cover: 40, dia: 10, cutLength: 2 * 440 + 200 - 120, source: "FAKE" };
const t = { version: "TEST-FAKE-3", values, clauses };
assert.deepStrictEqual(P.validateTable(t, keys), []);
const doc = new CAD.Doc(); doc.insunits = 4; const col = doc.add({ t: "PLINE", layer: "0", closed: true, pts: [[0, 0], [400, 0], [400, 600], [0, 600]] });
const cs = CD.detail(doc, col.id, { mark: "C1", width: 400, depth: 600, height: 3000, cover: 40, mainDia: 16, mainCount: 8, stirrupDia: 10, spacing: 150, supportSpacing: 100, supportLength: 500 }, t, "en");
const p = P.project(t, els, cs.rows); console.log(p.rows.length, "rows", JSON.stringify(p.byDia), p.totalKg, "kg");
const bad = JSON.parse(JSON.stringify(t)); bad.values["bend.deduction90.10"] = -5; delete bad.clauses["lap.length.16"]; delete bad.values["col.maxClearBarSpacing"];
console.log("refused:", P.validateTable(bad, keys));
assert.throws(() => P.project(bad, els, cs.rows), /Table refused/);
assert.throws(() => P.project(t, els, cs.rows.concat(cs.rows)), /Duplicate mark/);
require("fs").writeFileSync("values_table_TEMPLATE.csv", P.template(keys)); console.log("all checks passed");
