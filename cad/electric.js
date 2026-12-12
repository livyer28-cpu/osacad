// Electrician take-off: cable or conduit length from drawn lines and counts of typed points. Quantities only.
// No load, voltage drop, cable size, protection or code check is computed, and no default is assumed.
const ELEC = (function () {
  const isNum = v => typeof v === "number" && isFinite(v);
  // spec: { lengths: [drawing-unit length per run], k: metres per drawing unit, drop: metres added per run (>=0, typed), waste: percent (>=0, typed), items: [{name,count}] }
  function validate(s) {
    if (!s || typeof s !== "object" || Array.isArray(s)) return ["spec must be an object"];
    const e = [];
    if (!Array.isArray(s.lengths) || !s.lengths.length) e.push("lengths must be a non-empty array");
    else if (!s.lengths.every(x => isNum(x) && x > 0)) e.push("every run length must be a finite number > 0");
    if (!isNum(s.k) || !(s.k > 0)) e.push("drawing unit factor must be a number > 0");
    if (!isNum(s.drop) || s.drop < 0) e.push("drop per run (m) must be a number >= 0, required");
    if (!isNum(s.waste) || s.waste < 0 || s.waste > 100) e.push("waste (percent) must be a number from 0 to 100, required");
    if (!Array.isArray(s.items)) e.push("items must be an array (may be empty)");
    else s.items.forEach((it, i) => { if (!it || typeof it.name !== "string" || !it.name.trim()) e.push("item " + i + ": name missing"); else if (!Number.isInteger(it.count) || it.count < 1 || it.count > 100000) e.push("item " + i + ": count must be a whole number from 1 to 100000"); });
    return e;
  }
  function derive(s) {
    try {
      const errors = validate(s); if (errors.length) return { out: null, errors };
      const runs = s.lengths.length, drawn = s.lengths.reduce((a, x) => a + x, 0) * s.k, drops = runs * s.drop, net = drawn + drops, wasteM = net * s.waste / 100;
      const byName = new Map(); s.items.forEach(it => { const n = it.name.trim(); byName.set(n, (byName.get(n) || 0) + it.count); });
      const items = [...byName].map(([name, count]) => ({ name, count })), itemTotal = items.reduce((a, x) => a + x.count, 0);
      const out = { runs, drawn, drops, net, wasteM, total: net + wasteM, items, itemTotal, method: ["drawn length is the sum of the selected line and polyline lengths in the drawing, as drawn (straight segments, arcs by bulge)", "the typed drop per run is added once per run; the typed waste percent is added on the sum", "route, conductor count, cable size, load, voltage drop and code compliance are not computed; not computed here"] };
      if (![out.drawn, out.drops, out.net, out.wasteM, out.total].every(x => isNum(x) && x >= 0)) return { out: null, errors: ["result out of range"] };
      return { out, errors: [] };
    } catch (x) { return { out: null, errors: ["derive failed: " + (x && x.message ? x.message : String(x))] }; }
  }
  function parseItems(text) { const rows = [], errors = []; String(text || "").split(/\r?\n/).forEach((ln, i) => { if (!ln.trim()) return; const p = ln.split(/[,;]/).map(x => x.trim()), c = Number(p[1]); if (p.length !== 2 || !p[0] || p[1] === "" || !Number.isInteger(c) || c < 1 || c > 100000) { errors.push("line " + (i + 1) + ": name and count needed, like Socket,12"); return; } rows.push({ name: p[0], count: c }); }); return { rows, errors }; }
  return { validate, derive, parseItems };
})();
if (typeof module !== "undefined") module.exports = ELEC;
