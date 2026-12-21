/* Project layer: what the engineer must supply, table validation, one combined sheet. No engineering numbers here. */
(function (root) {
"use strict";
const BS = typeof require !== "undefined" ? require("./barsched.js") : root.OsaBarSched, Stop = BS.Stop;
const TEXT = k => k === "stirrup.dimensionBasis" || k.startsWith("shape.");
/* run the real schedule against a recorder: the keys it asks for are exactly the keys the engine needs */
function requiredKeys(elements) {
  const seen = new Set(), values = new Proxy({}, { get: (_, k) => { if (typeof k !== "string") return undefined; seen.add(k); return k === "stirrup.dimensionBasis" ? "outer" : TEXT(k) ? "S" : 1; } });
  BS.schedule({ version: "probe", values }, elements.filter(e => e.type !== "column"));
  elements.filter(e => e.type === "column").forEach(c => {
    ["col.maxClearBarSpacing", "stirrup.firstOffset", "hook.drawLength." + c.stirrupDia, "bar.unitWeight." + c.mainDia, "bar.unitWeight." + c.stirrupDia, "lap.length." + c.mainDia, "shape.main", "shape.stirrup", "stirrup.dimensionBasis",
      "hook.allowance135." + c.stirrupDia, "bend.deduction90." + c.stirrupDia, "bend.deduction135." + c.stirrupDia, "example.stirrup"].forEach(k => seen.add(k));
  });
  return [...seen].sort();
}
const template = keys => "\ufeff" + ["key,value,unit,code clause,source document,approved by"].concat(keys.map(k => [k, "", TEXT(k) ? "text" : k.startsWith("bar.unitWeight") ? "kg/m" : k === "example.stirrup" ? "worked example" : "mm", "", "", ""].join(","))).join("\r\n");
/* a table is refused unless it is versioned, every required value is present and numeric (or text where text is expected), and each value names its clause */
function validateTable(t, keys) {
  const bad = [];
  if (!t || !t.version) bad.push("version");
  keys.forEach(k => {
    const v = t && t.values ? t.values[k] : undefined, c = t && t.clauses ? t.clauses[k] : undefined;
    if (k === "example.stirrup") { if (!v || !(v.cutLength > 0) || !v.source) bad.push(k); }
    else if (TEXT(k) ? (typeof v !== "string" || !v) : !(typeof v === "number" && isFinite(v) && v > 0)) bad.push(k);
    if (!c) bad.push(k + " (no code clause)");
  });
  return bad;
}
function project(t, elements, columnRows) {
  const keys = requiredKeys(elements), bad = validateTable(t, keys); if (bad.length) throw new Stop("Table refused: " + bad.join(", "));
  const s = BS.schedule(t, elements.filter(e => e.type !== "column")), rows = columnRows.map(r => ({ element: r.column, mark: r.mark, dia: r.dia, count: r.count, shape: r.shape, cutLength: r.cutLength, note: "from drawing", weightKg: r.weightKg })).concat(s.rows);
  const marks = new Set(); rows.forEach(r => { if (marks.has(r.mark)) throw new Stop("Duplicate mark: " + r.mark); marks.add(r.mark); if (!Number.isInteger(r.count) || r.count < 1 || !(r.cutLength > 0)) throw new Stop("Bad row: " + r.mark); });
  const byDia = {}; rows.forEach(r => { const a = byDia[r.dia] || (byDia[r.dia] = { dia: r.dia, bars: 0, kg: 0 }); a.bars += r.count; a.kg = Math.round((a.kg + r.weightKg) * 1000) / 1000; });
  return { tableVersion: t.version, rows, byDia: Object.values(byDia).sort((a, b) => a.dia - b.dia), totalKg: Math.round(rows.reduce((a, r) => a + r.weightKg, 0) * 1000) / 1000 };
}
const api = { requiredKeys, template, validateTable, project };
if (typeof module !== "undefined") module.exports = api; else root.OsaRebarProject = api;
})(typeof window !== "undefined" ? window : this);
