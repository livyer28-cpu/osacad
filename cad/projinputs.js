// Project inputs: room layout, plot subdivision, soil and concrete test inputs, design code choice.
// Geometry and bookkeeping only. No code coefficients, no capacities, no default engineering values.
const PROJ = (function () {
  const TN = typeof TRADES !== "undefined" ? TRADES : require("./trades.js");
  const r2 = x => Math.round(x * 100) / 100, r3 = x => Math.round(x * 1000) / 1000;
  const raw = v => String(v == null ? "" : v).trim();
  const UF = { m: 1, cm: 0.01, mm: 0.001 };
  const unitF = u => { const k = raw(u).toLowerCase(); return Object.prototype.hasOwnProperty.call(UF, k) ? UF[k] : NaN; };
  const DEFAULT_CODE = "ECP";
  // needs: names of the inputs the user must type for that code. Labels only, no values.
  const CODES = [
    { id: "ECP", name: "Egyptian Code (ECP 201 loads, ECP 202 soil and foundations, ECP 203 concrete)", strength: "fcu (cube strength)", edition: true },
    { id: "ACI", name: "ACI 318 (concrete) with the loads standard the designer names", strength: "f'c (cylinder strength)", edition: true },
    { id: "EC", name: "Eurocode 2 (concrete), 7 (geotechnical), 8 (seismic)", strength: "fck (cylinder strength)", edition: true },
    { id: "BS", name: "BS 8110 (legacy British code)", strength: "fcu (cube strength)", edition: true },
    { id: "OTHER", name: "Other or contract-specified code (typed by the user)", strength: "strength as the code defines it", edition: true },
    { id: "LY", name: "Libyan code (add later, not selectable yet)", disabled: true }
  ];
  const codeById = id => CODES.find(c => c.id === id) || null;
  const selectable = id => { const c = codeById(id); return !!c && !c.disabled; };
  // Arabic-Indic and Persian digits, Arabic decimal point, comma, semicolon, minus: one character to one character, so indexes stay aligned with the typed text
  const nd = s => String(s).replace(/[\u0660-\u0669]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/[\u06F0-\u06F9]/g, c => String(c.charCodeAt(0) - 0x6F0)).replace(/\u066B/g, ".").replace(/\u060C/g, ",").replace(/\u061B/g, ";").replace(/[\u2212\u2013]/g, "-").replace(/\u00D7/g, "x");
  function parseRooms(text, unit) {
    const f = unitF(unit), out = { rooms: [], bad: [], total: null, overlaps: [], missing: [] };
    if (!(f > 0)) { out.missing.push("unit (m, cm or mm)"); return out; }
    const names = new Set();
    String(text == null ? "" : text).split(/\r?\n/).forEach((ln, i) => {
      const t = ln.trim(); if (!t || t[0] === "#") return;
      const bad = why => out.bad.push({ line: i + 1, why }), nt = nd(t); let name, Ls, Ws, xs = null, ys = null;
      if (/[,;\t]/.test(nt)) { // classic row: name, L, W [, x, y]
        const p = nt.split(/[,;\t]/).map(s => s.trim()), po = t.split(/[,\u060C;\u061B\t]/).map(s => s.trim());
        if (p.length !== 3 && p.length !== 5) return bad("needs name, L, W (and optionally x, y)");
        name = po[0]; Ls = p[1]; Ws = p[2]; if (p.length === 5) { xs = p[3]; ys = p[4]; }
      } else { // free row: name L \u0641\u064A W [x y], e.g. "\u0646\u0648\u0645 3 \u0641\u0649 4", "bed 3x4", "bed 3 * 4 0 0"
        const m = /^(.*?)(\d+(?:\.\d+)?)\s*(?:\u0641\u064A|\u0641\u0649|[x*])\s*(\d+(?:\.\d+)?)((?:\s+[-+]?\d+(?:\.\d+)?)*)$/i.exec(nt);
        if (!m) return bad("not understood: write name, then length, then \u0641\u064A or x, then width (and optionally x y), or use commas");
        if (/(?:^|\s|\d)(?:\u0641\u064A|\u0641\u0649|[x*])\s*$/i.test(m[1])) return bad("ambiguous: more than one length and width pair in the row, use commas"); name = t.slice(0, m[1].length).trim(); Ls = m[2]; Ws = m[3]; const ex = m[4].trim() ? m[4].trim().split(/\s+/) : [];
        if (ex.length === 2) { xs = ex[0]; ys = ex[1]; } else if (ex.length) return bad("x and y need two numbers");
      }
      if (!name) return bad("name missing"); if (names.has(name)) return bad("duplicate name " + name);
      const L = TN.num(Ls), W = TN.num(Ws); if (!(L > 0) || !(W > 0)) return bad("L and W must be positive numbers");
      let x = null, y = null; if (xs != null) { x = TN.snum ? TN.snum(xs) : Number(xs); y = TN.snum ? TN.snum(ys) : Number(ys); if (!isFinite(x) || !isFinite(y)) return bad("x and y must be numbers"); x *= f; y *= f; }
      names.add(name); out.rooms.push({ name, L: L * f, W: W * f, x, y, area: L * f * W * f, Ls: String(L), Ws: String(W) });
    });
    if (out.rooms.length) out.total = out.rooms.reduce((s, r) => s + r.area, 0);
    const R = out.rooms.filter(r => r.x != null);
    for (let i = 0; i < R.length; i++) for (let j = i + 1; j < R.length; j++) { const a = R[i], b = R[j]; const ox = Math.min(a.x + a.L, b.x + b.L) - Math.max(a.x, b.x), oy = Math.min(a.y + a.W, b.y + b.W) - Math.max(a.y, b.y); if (ox > 1e-9 && oy > 1e-9) out.overlaps.push([a.name, b.name, r3(ox * oy)]); }
    return out;
  }
  function plotSplit(V) {
    const f = unitF(V.unit), miss = [], g = k => { const s = raw(V[k]); return s === "" ? NaN : TN.num(s); };
    if (!(f > 0)) miss.push("unit (m, cm or mm)");
    const L = g("L"), W = g("W"); if (!(L > 0)) miss.push("plot length L"); if (!(W > 0)) miss.push("plot width W");
    const st = {}; [["sN", "street width north (0 if none)"], ["sS", "street width south (0 if none)"], ["sE", "street width east (0 if none)"], ["sW", "street width west (0 if none)"]].forEach(([k, lb]) => { const v = g(k); if (!(v >= 0)) miss.push(lb); else st[k] = v; });
    const nx = TN.num(V.nx), ny = TN.num(V.ny); if (!(Number.isInteger(nx) && nx >= 1)) miss.push("plots along L (whole number)"); if (!(Number.isInteger(ny) && ny >= 1)) miss.push("plots along W (whole number)");
    if (miss.length) return { blocked: miss };
    const nL = L - st.sE - st.sW, nW = W - st.sN - st.sS; if (!(nL > 0) || !(nW > 0)) return { blocked: ["street widths leave no net plot area"] };
    const lotL = nL / nx, lotW = nW / ny, m = f; const gross = L * W * m * m, net = nL * nW * m * m;
    return { gross: gross, streets: gross - net, net: net, lotL: lotL * m, lotW: lotW * m, lotArea: lotL * lotW * m * m, lots: nx * ny, nx, ny, sx: st.sW * m, sy: st.sS * m, nL: nL * m, nW: nW * m, L: L * m, W: W * m, st };
  }
  const SOIL = [["sbc", "Soil bearing capacity from the soil report (kPa)"], ["wt", "Water table depth from the soil report (m)"], ["soilref", "Soil report reference and date"]];
  const CONC = [["fc", "Concrete strength from the test"], ["spec", "Specimen type and size (cube or cylinder)"], ["age", "Test age (days)"], ["nspec", "Number of specimens"], ["fy", "Steel yield strength (MPa)"], ["concref", "Concrete test report reference and date"]];
  function checklist(P) {
    const c = codeById(P.code || DEFAULT_CODE), items = []; const add = (k, lb, v) => items.push({ k, label: lb, value: raw(v) === "" ? null : raw(v) });
    add("edition", "Edition or year of the chosen code", P.edition); SOIL.forEach(([k, lb]) => add(k, lb, P[k])); CONC.forEach(([k, lb]) => add(k, k === "fc" && c && c.strength ? lb + ": " + c.strength : lb, P[k]));
    add("loads", "Design loads (typed from the code's loads chapter or the brief)", P.loads);
    return { code: c, items, missing: items.filter(i => i.value === null).map(i => i.label) };
  }
  // Sample project. Every number is a placeholder to show the screens, not a real site or test value.
  function sample() { return { sample: true, code: DEFAULT_CODE, edition: "SAMPLE, type the real edition", unit: "m", rooms: "Living, 5, 4, 0, 0\nBed 1, 4, 3.5, 5, 0\nKitchen, 3, 3, 0, 4", plotL: "30", plotW: "20", sN: "0", sS: "8", sE: "0", sW: "6", nx: "2", ny: "2", sbc: "SAMPLE", wt: "SAMPLE", soilref: "SAMPLE report, not real", fc: "SAMPLE", spec: "SAMPLE", age: "SAMPLE", nspec: "SAMPLE", fy: "SAMPLE", concref: "SAMPLE report, not real", loads: "SAMPLE" }; }

  const fmt = v => { const s = String(Math.round(v * 1000) / 1000); return s; };
  const q = s => { const num = typeof s === "number"; s = String(s == null ? "" : s); if (!num && /^[=+\-@\t\r]/.test(s)) s = "'" + s; return '"' + s.replace(/"/g, '""') + '"'; };
  function autoPlace(text, unit, gap, cols) {
    const f = unitF(unit); if (!(f > 0)) return { blocked: "unit (m, cm or mm)" };
    const g = raw(gap) === "" ? NaN : TN.num(gap); if (!(g >= 0)) return { blocked: "gap between rooms (type 0 for none)" };
    const c = TN.num(cols); if (!(Number.isInteger(c) && c >= 1)) return { blocked: "rooms per row (whole number)" };
    const r = parseRooms(text, unit); if (r.bad.length) return { blocked: "fix the rows that are not used first" }; if (!r.rooms.length) return { blocked: "rooms" };
    if (r.rooms.some(x => x.x != null)) return { blocked: "rooms already have x, y; remove them first" };
    const R = r.rooms, colW = [], rowH = []; R.forEach((x, i) => { const ci = i % c, ri = Math.floor(i / c); colW[ci] = Math.max(colW[ci] || 0, x.L); rowH[ri] = Math.max(rowH[ri] || 0, x.W); });
    const gm = g * f, X = [0], Y = [0]; for (let i = 1; i < colW.length; i++) X[i] = X[i - 1] + colW[i - 1] + gm; for (let j = 1; j < rowH.length; j++) Y[j] = Y[j - 1] + rowH[j - 1] + gm;
    const lines = R.map((x, i) => [x.name, x.Ls, x.Ws, fmt(X[i % c] / f), fmt(Y[Math.floor(i / c)] / f)].join(","));
    return { text: lines.join("\n") };
  }
  function roomsCsv(r) { const rows = [["name", "L (m)", "W (m)", "area (m2)", "x (m)", "y (m)"]]; r.rooms.forEach(x => rows.push([x.name, +fmt(x.L), +fmt(x.W), +fmt(Math.round(x.area * 100) / 100), x.x == null ? "" : +fmt(x.x), x.y == null ? "" : +fmt(x.y)])); if (r.total != null) rows.push(["total", "", "", fmt(Math.round(r.total * 100) / 100), "", ""]); return "\ufeff" + rows.map(a => a.map(q).join(",")).join("\r\n") + "\r\n"; }
  function plotCsv(s) { const rows = [["item", "value"], ["gross area (m2)", fmt(Math.round(s.gross * 100) / 100)], ["area taken by side streets (m2)", fmt(Math.round(s.streets * 100) / 100)], ["net area (m2)", fmt(Math.round(s.net * 100) / 100)], ["number of plots", s.lots], ["each plot L (m)", fmt(s.lotL)], ["each plot W (m)", fmt(s.lotW)], ["area of each plot (m2)", fmt(Math.round(s.lotArea * 100) / 100)], ["note", "equal plots only; no setbacks or regulations applied"]]; return "\ufeff" + rows.map(a => a.map(q).join(",")).join("\r\n") + "\r\n"; }
  return { autoPlace, roomsCsv, plotCsv, CODES, DEFAULT_CODE, codeById, selectable, parseRooms, plotSplit, checklist, sample, unitF };
})();
if (typeof module !== "undefined") module.exports = PROJ;
