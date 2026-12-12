// Surveyor cut and fill from a grid of existing levels against one typed formation level. Quantities only.
// Each cell is split into two triangles along the diagonal from its first corner (row i, col j) to its last (row i+1, col j+1); the surface is planar on each triangle.
// The split choice changes the result when the ground is not planar. No swell or shrink, strip, side slopes or compaction.
const GRIDVOL = (function () {
  const isNum = v => typeof v === "number" && isFinite(v);
  // volumes (m3) of one triangle with plan area A and heights d1..d3 above (+) or below (-) the formation level
  function tri(A, d) {
    const p = d.filter(x => x > 0).length, n = d.filter(x => x < 0).length;
    if (n === 0) return { cut: A * (d[0] + d[1] + d[2]) / 3, fill: 0 };
    if (p === 0) return { cut: 0, fill: -A * (d[0] + d[1] + d[2]) / 3 };
    // sign change: the lone vertex of one sign (zero counts with the majority side) cuts a pyramid
    let a = -1;
    for (let i = 0; i < 3; i++) { const same = d.filter(x => (x > 0) === (d[i] > 0) && x !== 0).length; if (d[i] !== 0 && same === 1 && d.filter(x => x !== 0 && (x > 0) !== (d[i] > 0)).length >= 1) { a = i; break; } }
    if (a < 0) a = d.findIndex(x => x !== 0);
    const da = d[a], o = d.filter((_, i) => i !== a), small = A * da * da * Math.abs(da) / (3 * Math.abs((da - o[0]) * (da - o[1])));
    const total = (d[0] + d[1] + d[2]) * A / 3; // signed net
    const sm = da > 0 ? small : -small; // signed volume of the pyramid part
    const rest = total - sm; // signed volume of the other part
    return { cut: Math.max(0, sm) + Math.max(0, rest), fill: Math.max(0, -sm) + Math.max(0, -rest) };
  }
  function validate(s) {
    if (!s || typeof s !== "object" || Array.isArray(s)) return ["spec must be an object"];
    const e = [];
    if (!isNum(s.dx) || !(s.dx > 0)) e.push("cell size along a row (dx) must be a number > 0");
    if (!isNum(s.dy) || !(s.dy > 0)) e.push("cell size between rows (dy) must be a number > 0");
    if (!isNum(s.level)) e.push("formation level must be a number, required");
    if (!Array.isArray(s.rows) || s.rows.length < 2) e.push("at least 2 rows of levels needed");
    else { const w = Array.isArray(s.rows[0]) ? s.rows[0].length : 0; if (w < 2) e.push("at least 2 levels per row needed"); s.rows.forEach((r, i) => { if (!Array.isArray(r) || r.length !== w) e.push("row " + (i + 1) + ": must have " + w + " levels like row 1"); else if (!r.every(isNum)) e.push("row " + (i + 1) + ": every level must be a number"); }); }
    return e;
  }
  function derive(s) {
    try {
      const errors = validate(s); if (errors.length) return { out: null, errors };
      let cut = 0, fill = 0; const R = s.rows.length, C = s.rows[0].length, A = s.dx * s.dy / 2;
      for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++) {
        const z = (a, b) => s.rows[a][b] - s.level, p = z(i, j), q = z(i, j + 1), r = z(i + 1, j), t = z(i + 1, j + 1);
        [[p, q, t], [p, r, t]].forEach(d => { const v = tri(A, d); cut += v.cut; fill += v.fill; });
      }
      const out = { cells: (R - 1) * (C - 1), area: (R - 1) * (C - 1) * s.dx * s.dy, cut, fill, net: cut - fill, method: ["each cell is split into two planar triangles along one fixed diagonal; the result depends on that choice when the ground is not planar", "cut and fill are separated where the surface crosses the formation level", "no swell, shrink, topsoil strip, side slopes or compaction; not computed here"] };
      if (![out.area, out.cut, out.fill].every(x => isNum(x) && x >= 0) || !isNum(out.net)) return { out: null, errors: ["result out of range"] };
      return { out, errors: [] };
    } catch (x) { return { out: null, errors: ["derive failed: " + (x && x.message ? x.message : String(x))] }; }
  }
  function parseRows(text) { const rows = [], errors = []; String(text || "").split(/\r?\n/).forEach((ln, i) => { if (!ln.trim()) return; const p = /[,;]/.test(ln) ? ln.split(/[,;]/).map(x => x.trim()) : ln.trim().split(/\s+/); const v = p.map(Number); if (!v.length || !v.every((x, k) => isFinite(x) && p[k] !== "")) { errors.push("line " + (i + 1) + ": numbers only, like 10.2,10.5,10.1"); return; } rows.push(v); }); return { rows, errors }; }
  return { validate, derive, parseRows, tri };
})();
if (typeof module !== "undefined") module.exports = GRIDVOL;
