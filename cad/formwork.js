// OSACAD formwork QUANTITIES. Contact area and panel count only, from dimensions the user supplies.
// NOT implemented (needs a qualified engineer): prop/jack spacing, load or capacity checks, striking times, system selection, reuse cycles.
const FORMWORK = (function () {
  const r2 = x => Math.round(x * 100) / 100, r3 = x => Math.round(x * 1000) / 1000;
  function num(v) { if (typeof v === "number") return isFinite(v) ? v : NaN; let t = String(v == null ? "" : v).trim().replace(/[\u0660-\u0669]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/[\u06F0-\u06F9]/g, c => String(c.charCodeAt(0) - 0x6F0)).replace(/\u066B/g, "."); return /^\d+(\.\d+)?$/.test(t) ? +t : NaN; }
  const TYPES = { slab: ["area"], beam: ["count", "length", "width", "side"], column: ["count", "b", "h", "height"], wall: ["length", "height", "sides"] };
  // rows: {mark, level, type, ...fields}. slab: area m2 (soffit). beam: count, length m, width m (soffit), side = exposed side height m (each of 2 sides). column: count, b m, h m, height m (4 faces). wall: length m, height m, sides 1 or 2.
  // Gross contact area: NO deduction where members meet and no openings; the engineer or contractor decides on deductions.
  function schedule(rows) {
    const errors = [], warnings = [], out = [], seen = new Set();
    (rows || []).forEach((r, i) => {
      const id = String(r.mark || "").trim(), tag = "row " + (i + 1) + (id ? " (" + id + ")" : ""), e0 = errors.length;
      if (!id) errors.push(tag + ": mark is empty"); else if (seen.has(id.toLowerCase())) errors.push(tag + ": duplicate mark"); seen.add(id.toLowerCase());
      const ty = r.type; if (!TYPES[ty]) { errors.push(tag + ": member type must be slab, beam, column or wall"); return; }
      const v = {}; TYPES[ty].forEach(f => { v[f] = num(r[f]); });
      TYPES[ty].forEach(f => { if (f === "count") { if (!Number.isInteger(v[f]) || v[f] < 1 || v[f] > 100000) errors.push(tag + ": count must be a whole number 1-100000"); } else if (f === "sides") { if (v[f] !== 1 && v[f] !== 2) errors.push(tag + ": sides must be 1 or 2"); } else if (f === "side") { if (!(v[f] >= 0 && v[f] <= 10)) errors.push(tag + ": exposed side height (m) must be 0 to 10"); } else if (f === "area") { if (!(v[f] > 0 && v[f] <= 1e6)) errors.push(tag + ": area (m2) must be above 0"); } else if (!(v[f] > 0 && v[f] <= 200)) errors.push(tag + ": " + f + " (m) must be above 0 and up to 200"); });
      if (!String(r.level || "").trim()) warnings.push(tag + ": no level assigned");
      if (errors.length > e0) return;
      let a; if (ty === "slab") a = v.area; else if (ty === "beam") a = v.count * v.length * (v.width + 2 * v.side); else if (ty === "column") a = v.count * 2 * (v.b + v.h) * v.height; else a = v.length * v.height * v.sides;
      out.push({ mark: id, level: String(r.level || "").trim(), type: ty, member: String(r.member || "").trim(), area: a });
    });
    const byType = {}, byLevel = {}; let tot = 0;
    out.forEach(r => { byType[r.type] = (byType[r.type] || 0) + r.area; const lv = r.level || "-"; (byLevel[lv] = byLevel[lv] || { level: lv, area: 0 }).area += r.area; tot += r.area; });
    return { rows: out, byType, byLevel: Object.values(byLevel), total: tot, errors, warnings, note: "Gross contact area from supplied dimensions. No deduction for overlaps or openings. No prop or jack spacing, no load or capacity checks, no striking times: structural checks are not implemented, a qualified engineer must provide them." };
  }
  // Panel count: area / panel area, rounded up per level. A MINIMUM by area only: no cutting layout, overlaps or filler pieces. Panel size (mm) supplied by the user.
  function panels(sc, pw, ph) {
    const w = num(pw), h = num(ph);
    if (!(w >= 100 && w <= 5000) || !(h >= 100 && h <= 10000)) return { errors: ["panel width and height (mm) are required: width 100-5000, height 100-10000"], rows: [] };
    const pa = (w / 1000) * (h / 1000), rows = sc.byLevel.map(l => ({ level: l.level, area: l.area, panels: Math.ceil(l.area / pa - 1e-9) }));
    return { errors: [], panelArea: pa, rows, total: rows.reduce((a, b) => a + b.panels, 0), note: "LOWER BOUND, area equivalent only (area / panel area, rounded up per level). Not an order quantity and not a cutting layout: real counts depend on layout, filler pieces and reuse, which are not calculated." };
  }
  const guard = v => { v = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  function csv(sc, pn) { const L = ["Mark,Level,Type,Member,Contact area m2"]; sc.rows.forEach(r => L.push([r.mark, r.level, r.type, r.member, r2(r.area)].map(guard).join(","))); L.push(["TOTAL", "", "", "", r2(sc.total)].join(",")); if (pn && !pn.errors.length) { L.push("", "Level,Area m2,Min panels"); pn.rows.forEach(r => L.push([r.level, r2(r.area), r.panels].map(guard).join(","))); } L.push("", guard(sc.note)); return L.join("\n"); }
  // Drawing unit -> metres. NO default: an unresolved unit is refused, never assumed.
  const UNITS = { m: 1, cm: 0.01, mm: 0.001 };
  /* 0.31.193 (Fakhri): the Arabic names of the three units are accepted wherever a unit is typed or chosen, and they
     are turned into the Latin code HERE, in one place, so the engine, the CSV and the PDF stay Latin. An unknown or
     empty unit is refused (null), never assumed. */
  const UALIAS = { "م": "m", "سم": "cm", "مم": "mm", "متر": "m", "سنتيمتر": "cm", "مليمتر": "mm" };
  const normUnit = u => { const k = String(u == null ? "" : u).trim().toLowerCase(); const v = UALIAS[k] || k; return Object.prototype.hasOwnProperty.call(UNITS, v) ? v : null; };
  const unitFactor = u => { const k = normUnit(u); return k == null ? null : UNITS[k]; };
  const areaToM2 = (raw, u) => { const k = unitFactor(u); return k == null ? NaN : raw * k * k; };
  return { TYPES, UNITS, UALIAS, normUnit, unitFactor, areaToM2, num, schedule, panels, csv };
})();
if (typeof module !== "undefined") module.exports = FORMWORK;
