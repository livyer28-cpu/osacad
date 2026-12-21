// OSACAD trade workspaces: carpenter (timber/form quantities and layouts) and surveyor (point checks, distances, areas, closures, stakeout, deviation).
// RULES: no value is ever supplied by the program. Every dimension, spacing, thickness, tolerance, unit and threshold is typed by the user.
// A missing or invalid required input is listed as MISSING and every output that depends on it is BLOCKED (not computed).
// Derived values are returned separately from inputs, each with its method. NO structural or temporary-works design: no load, capacity,
// spacing or section checks. Spacings typed here are taken as the user's reviewed values and are only used for geometry and counts.
const TRADES = (function () {
  const r2 = x => Math.round(x * 100) / 100, r3 = x => Math.round(x * 1000) / 1000, r4 = x => Math.round(x * 10000) / 10000;
  const dig = s => String(s == null ? "" : s).trim().replace(/[\u0660-\u0669]/g, c => String(c.charCodeAt(0) - 0x660)).replace(/[\u06F0-\u06F9]/g, c => String(c.charCodeAt(0) - 0x6F0)).replace(/\u066B/g, ".").replace(/\u066C/g, "");
  const num = v => { if (typeof v === "number") return isFinite(v) ? v : NaN; const t = dig(v); return /^\d+(\.\d+)?$/.test(t) ? +t : NaN; }; // unsigned
  const snum = v => { if (typeof v === "number") return isFinite(v) ? v : NaN; const t = dig(v); return /^[-+]?\d+(\.\d+)?$/.test(t) ? +t : NaN; }; // signed
  const pos = (v, max) => { const x = num(v); return x > 0 && x <= (max || 1e6) ? x : NaN; };
  const cnt = v => { const x = num(v); return Number.isInteger(x) && x >= 1 && x <= 100000 ? x : NaN; };
  const split = line => String(line).split(/[,;\t]/).map(s => s.trim());
  const guard = v => { v = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  // ---------- carpenter ----------
  // Catalogue text, one line each: T,label,width_mm,thickness_mm,stock_length_m   (timber section)   B,label,width_mm,height_mm,thickness_mm   (form board / panel)
  function parseCatalogue(text) {
    const timber = [], board = [], errors = [], seen = new Set();
    String(text || "").split(/\r?\n/).forEach((ln, i) => {
      if (!ln.trim()) return; const p = split(ln), k = (p[0] || "").toUpperCase(), tag = "line " + (i + 1);
      if (k !== "T" && k !== "B") { errors.push(tag + ": must start with T (timber) or B (board)"); return; }
      const lb = p[1]; if (!lb) { errors.push(tag + ": label missing"); return; } if (seen.has(lb.toLowerCase())) { errors.push(tag + ": duplicate label " + lb); return; }
      if (k === "T") { const w = pos(p[2], 2000), t = pos(p[3], 2000), s = pos(p[4], 30); const bad = []; if (!(w > 0)) bad.push("width mm"); if (!(t > 0)) bad.push("thickness mm"); if (!(s > 0)) bad.push("stock length m"); if (bad.length) { errors.push(tag + " (" + lb + "): missing or invalid " + bad.join(", ")); return; } seen.add(lb.toLowerCase()); timber.push({ label: lb, w, t, stock: s }); }
      else { const w = pos(p[2], 10000), h = pos(p[3], 10000), t = pos(p[4], 500); const bad = []; if (!(w > 0)) bad.push("width mm"); if (!(h > 0)) bad.push("height mm"); if (!(t > 0)) bad.push("thickness mm"); if (bad.length) { errors.push(tag + " (" + lb + "): missing or invalid " + bad.join(", ")); return; } seen.add(lb.toLowerCase()); board.push({ label: lb, w, h, t }); }
    });
    return { timber, board, errors };
  }
  const find = (arr, lb) => arr.find(x => x.label.toLowerCase() === String(lb || "").trim().toLowerCase());
  const edges = (span, s) => { const n = Math.ceil(span / s - 1e-9); return { lines: n + 1, actual: span / n }; }; // equal spacing, never above the typed spacing, line at both ends
  // pieces cut from stock: perStock = floor(stock/len); stocks = ceil(n/perStock). One cut length per stock piece, no offcut sharing between different lengths.
  function stockFor(len_m, n, stock) { const per = Math.floor(stock / len_m + 1e-9); return per < 1 ? null : { per, stocks: Math.ceil(n / per) }; }
  function tl(timber, len_m, n, role) { const s = stockFor(len_m, n, timber.stock); return { role, timber: timber.label, len: len_m, n, cutOK: !!s, per: s && s.per, stocks: s && s.stocks }; }
  // Each result: {mark,type,inputs:{}, derived:[{k,v,u,m}], blocked:[{out,missing:[]}], concrete(m3)|null, formArea(m2)|null, boardPieces|null, boardLabel, timberLines:[]}
  // Round column: geometry only from the typed diameter and height. Boards, battens and straps are NOT computed (round forms are not board-built here).
  function roundColDerive(m) {
    const R = { mark: String(m.mark || "").trim(), type: "column", shape: "round", derived: [], blocked: [], concrete: null, formArea: null, boardPieces: null, boardLabel: "", timberLines: [], warnings: [] };
    const c = cnt(m.count), d = pos(m.d, 5000), H = pos(m.height, 30000), miss = [];
    if (!R.mark) miss.push("mark"); if (!(c > 0)) miss.push("count"); if (!(d > 0)) miss.push("d (mm)"); if (!(H > 0)) miss.push("height (mm)");
    if (miss.length) { R.blocked.push({ out: "all", missing: miss }); return R; }
    R.concrete = c * Math.PI * d * d / 4 * H / 1e9; R.derived.push({ k: "concrete", v: r3(R.concrete), u: "m3", m: "count x pi x d^2 / 4 x height" });
    R.formArea = c * Math.PI * d * H / 1e6; R.derived.push({ k: "formArea", v: r2(R.formArea), u: "m2", m: "count x pi x d x height, at concrete size, no deductions" });
    R.derived.push({ k: "circumference", v: r2(Math.PI * d), u: "mm", m: "pi x d" });
    R.blocked.push({ out: "boards, battens, straps", missing: ["not computed for round columns: use the form maker's size and count"] });
    return R;
  }
  function colDerive(m, cat) {
    if (m && m.shape === "round") return roundColDerive(m);
    const R = { mark: String(m.mark || "").trim(), type: "column", derived: [], blocked: [], concrete: null, formArea: null, boardPieces: null, boardLabel: "", timberLines: [], warnings: [] };
    const c = cnt(m.count), b = pos(m.b, 5000), h = pos(m.h, 5000), H = pos(m.height, 30000), miss = [];
    if (!R.mark) miss.push("mark"); if (!(c > 0)) miss.push("count"); if (!(b > 0)) miss.push("b (mm)"); if (!(h > 0)) miss.push("h (mm)"); if (!(H > 0)) miss.push("height (mm)");
    if (miss.length) { R.blocked.push({ out: "all", missing: miss }); return R; }
    R.concrete = c * b * h * H / 1e9; R.derived.push({ k: "concrete", v: r3(R.concrete), u: "m3", m: "count x b x h x height" });
    const bd = find(cat.board, m.board), ori = m.orient === "w" || m.orient === "h" ? m.orient : "", bm = [];
    if (!bd) bm.push("form board (label from the catalogue)"); if (!ori) bm.push("board orientation (w = board width across the face, h = board height across the face)");
    if (bm.length) R.blocked.push({ out: "form area, boards, outer size, battens", missing: bm });
    else {
      R.formArea = c * 2 * (b + h) * H / 1e6; R.boardLabel = bd.label; R.derived.push({ k: "formArea", v: r2(R.formArea), u: "m2", m: "count x 2(b+h) x height, faces at concrete size, no corner overlap, no deductions" });
      const across = f => Math.ceil(f / (ori === "w" ? bd.w : bd.h) - 1e-9), up = Math.ceil(H / (ori === "w" ? bd.h : bd.w) - 1e-9);
      R.boardPieces = c * (2 * across(b) * up + 2 * across(h) * up); R.derived.push({ k: "boardPieces", v: R.boardPieces, u: "pcs", m: "per face: ceil(face width / board across) x ceil(height / board up); whole boards, no offcut reuse" });
      R.derived.push({ k: "outerBoards", v: (b + 2 * bd.t) + " x " + (h + 2 * bd.t), u: "mm", m: "b + 2 x board thickness, h + 2 x board thickness (outside size of the box with face boards only)" });
      const tm = find(cat.timber, m.batten), rad = m.radial === "w" || m.radial === "t" ? m.radial : "", sp = pos(m.spacing, 30000), btm = [];
      if (!tm) btm.push("batten timber (label)"); if (!rad) btm.push("batten depth direction (w or t of the section, perpendicular to the face)"); if (!(sp > 0)) btm.push("batten spacing (mm)");
      if (btm.length) R.blocked.push({ out: "battens and outer size with battens", missing: btm });
      else {
        const e = edges(H, sp), d = rad === "w" ? tm.w : tm.t; R.derived.push({ k: "battenLines", v: e.lines, u: "per face", m: "ceil(height / typed spacing) + 1 lines, end lines included" }, { k: "battenActual", v: r2(e.actual), u: "mm", m: "height / ceil(height / typed spacing): equal spacing, never above the typed value" }, { k: "outerBattens", v: (b + 2 * bd.t + 2 * d) + " x " + (h + 2 * bd.t + 2 * d), u: "mm", m: "outer boards size + 2 x batten depth" });
        const l1 = (b + 2 * bd.t) / 1000, l2 = (h + 2 * bd.t) / 1000; R.timberLines.push(tl(tm, l1, c * 2 * e.lines, "batten (b faces)"), tl(tm, l2, c * 2 * e.lines, "batten (h faces)"));
        R.derived.push({ k: "battenNote", v: "one batten per face per line, length = outer board width of that face", u: "", m: "stated convention, yokes and clamps are not drawn or sized" });
      }
    }
    return R;
  }
  function slabDerive(m, cat) {
    const R = { mark: String(m.mark || "").trim(), type: "slab", derived: [], blocked: [], concrete: null, formArea: null, boardPieces: null, boardLabel: "", timberLines: [], props: null, warnings: [], layout: null };
    const L = pos(m.L, 200000), W = pos(m.W, 200000), T = pos(m.thk, 5000), miss = [];
    if (!R.mark) miss.push("mark"); if (!(L > 0)) miss.push("L (mm)"); if (!(W > 0)) miss.push("W (mm)"); if (!(T > 0)) miss.push("slab thickness (mm)");
    if (miss.length) { R.blocked.push({ out: "all", missing: miss }); return R; }
    const oRaw = String(m.openings == null ? "" : m.openings).trim(), ops = [];
    if (oRaw !== "") {
      const bad = []; oRaw.split(/\r?\n/).map((x, i) => ({ t: x.trim(), n: i + 1 })).filter(x => x.t).forEach((ent, k) => { const ln = ent.t, i = ent.n - 1;
        const p = ln.split(/[,;\t]/).map(x => x.trim()), v = p.map(x => (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(x) ? Number(x) : NaN));
        if (p.length !== 4 || v.some(x => !isFinite(x)) || !(v[2] > 0) || !(v[3] > 0) || v[0] < 0 || v[1] < 0 || v[0] + v[2] > L + 1e-9 || v[1] + v[3] > W + 1e-9) bad.push("opening line " + (i + 1) + ": x,y,w,h in mm, w and h above 0, fully inside the slab");
        else ops.push({ x: v[0], y: v[1], w: v[2], h: v[3], n: i + 1 });
      });
      for (let i = 0; i < ops.length && !bad.length; i++) for (let j = i + 1; j < ops.length; j++) if (ops[i].x < ops[j].x + ops[j].w && ops[j].x < ops[i].x + ops[i].w && ops[i].y < ops[j].y + ops[j].h && ops[j].y < ops[i].y + ops[i].h) bad.push("openings " + ops[i].n + " and " + ops[j].n + " overlap: type them as separate, non-overlapping rectangles");
      if (bad.length) { R.blocked.push({ out: "all", missing: bad }); return R; }
    }
    const oA = ops.reduce((a, o) => a + o.w * o.h, 0);
    R.concrete = (L * W - oA) * T / 1e9; R.derived.push({ k: "concrete", v: r3(R.concrete), u: "m3", m: ops.length ? "(L x W minus the typed openings) x thickness; opening edges, drops and beams not included" : "L x W x thickness (rectangular slab, no openings or drops)" });
    if (ops.length) {
      R.derived.push({ k: "openingArea", v: r3(oA / 1e6), u: "m2", m: ops.length + " typed rectangular opening(s), summed" });
      const bd0 = find(cat.board, m.board), ori0 = m.orient === "w" || m.orient === "h" ? m.orient : "";
      if (bd0 && ori0) { R.formArea = (L * W - oA) / 1e6; R.boardLabel = bd0.label; R.derived.push({ k: "formArea", v: r2(R.formArea), u: "m2", m: "L x W minus the typed openings (soffit); opening edge forms not included" }); }
      else R.blocked.push({ out: "soffit area", missing: ["form board (label)", "board orientation (w = board width along L)"] });
      R.blocked.push({ out: "boards, joists, bearers, props and layout drawing", missing: ["not computed when openings are typed: board, joist and prop counts would be guesses, count them from the drawing"] });
      return R;
    }
    const bd = find(cat.board, m.board), ori = m.orient === "w" || m.orient === "h" ? m.orient : "", bm = [];
    if (!bd) bm.push("form board (label)"); if (!ori) bm.push("board orientation (w = board width along L)");
    if (bm.length) R.blocked.push({ out: "soffit area and boards", missing: bm });
    else {
      R.formArea = L * W / 1e6; R.boardLabel = bd.label; R.derived.push({ k: "formArea", v: r2(R.formArea), u: "m2", m: "L x W (soffit)" });
      R.boardPieces = Math.ceil(L / (ori === "w" ? bd.w : bd.h) - 1e-9) * Math.ceil(W / (ori === "w" ? bd.h : bd.w) - 1e-9); R.derived.push({ k: "boardPieces", v: R.boardPieces, u: "pcs", m: "ceil(L / board along L) x ceil(W / board along W); whole boards, no offcut reuse" });
      R.derived.push({ k: "levelUnderBoards", v: T + " + " + bd.t, u: "mm", m: "slab thickness + board thickness (info only)" });
    }
    const jt = find(cat.timber, m.joist), bt = find(cat.timber, m.bearer), dir = m.jdir === "L" || m.jdir === "W" ? m.jdir : "", js = pos(m.jsp, 100000), bs = pos(m.bsp, 100000), ps = pos(m.psp, 100000), lm = [];
    if (!jt) lm.push("joist timber (label)"); if (!bt) lm.push("bearer timber (label)"); if (!dir) lm.push("joist direction (L or W)"); if (!(js > 0)) lm.push("joist spacing (mm)"); if (!(bs > 0)) lm.push("bearer spacing (mm)"); if (!(ps > 0)) lm.push("prop spacing along bearer (mm)");
    if (lm.length) R.blocked.push({ out: "joists, bearers, props and layout", missing: lm });
    else {
      const run = dir === "L" ? L : W, across = dir === "L" ? W : L; // joists run along `run`, spread across `across`; bearers run along `across`
      const ej = edges(across, js), eb = edges(run, bs), ep = edges(across, ps);
      R.derived.push({ k: "joists", v: ej.lines + " x " + r3(run / 1000) + " m", u: "", m: "ceil(across / typed spacing) + 1 lines; length = run" }, { k: "joistActual", v: r2(ej.actual), u: "mm", m: "equal spacing, never above the typed value" },
        { k: "bearers", v: eb.lines + " x " + r3(across / 1000) + " m", u: "", m: "ceil(run / typed spacing) + 1 lines; length = across" }, { k: "bearerActual", v: r2(eb.actual), u: "mm", m: "equal spacing" },
        { k: "props", v: eb.lines * ep.lines, u: "pcs", m: "bearer lines x (ceil(bearer length / typed spacing) + 1)" }, { k: "propActual", v: r2(ep.actual), u: "mm", m: "equal spacing along each bearer" });
      R.props = eb.lines * ep.lines; R.timberLines.push(tl(jt, run / 1000, ej.lines, "joist"), tl(bt, across / 1000, eb.lines, "bearer"));
      R.layout = { L, W, dir, jl: ej.lines, bl: eb.lines, pl: ep.lines };
    }
    R.timberLines.forEach(x => { if (!x.cutOK) R.warnings.push(x.role + ": cut length " + r3(x.len) + " m is longer than the stock length of " + x.timber + ": stock count blocked (no splicing is assumed)"); });
    return R;
  }
  function beamDerive(m, cat) {
    const R = { mark: String(m.mark || "").trim(), type: "beam", derived: [], blocked: [], concrete: null, formArea: null, boardPieces: null, boardLabel: "", timberLines: [], props: null, warnings: [] };
    const c = cnt(m.count), b = pos(m.b, 5000), h = pos(m.h, 5000), L = pos(m.L, 200000), miss = [];
    if (!R.mark) miss.push("mark"); if (!(c > 0)) miss.push("count"); if (!(b > 0)) miss.push("beam b (mm)"); if (!(h > 0)) miss.push("beam h (mm)"); if (!(L > 0)) miss.push("beam L (mm)");
    if (miss.length) { R.blocked.push({ out: "all", missing: miss }); return R; }
    const dRaw = String(m.deduct == null ? "" : m.deduct).trim(), d = dRaw === "" ? 0 : num(dRaw);
    if (dRaw !== "" && !(d >= 0 && d < h)) { R.blocked.push({ out: "all", missing: ["slab thickness deducted (blank = none, otherwise 0 to less than h)"] }); return R; }
    R.concrete = c * b * h * L / 1e9; R.derived.push({ k: "concrete", v: r3(R.concrete), u: "m3", m: "count x b x h x L (full rectangular section, slab part not separated)" });
    const side = h - d; R.derived.push({ k: "sideDepth", v: r2(side), u: "mm", m: dRaw === "" ? "h (no slab deduction typed)" : "h minus the typed slab thickness" });
    const bd = find(cat.board, m.board), ori = m.orient === "w" || m.orient === "h" ? m.orient : "", bm = [];
    if (!bd) bm.push("form board (label)"); if (!ori) bm.push("board orientation (w = board width along the beam length)");
    if (bm.length) R.blocked.push({ out: "form area and boards", missing: bm });
    else {
      R.formArea = c * (b + 2 * side) * L / 1e6; R.boardLabel = bd.label; R.derived.push({ k: "formArea", v: r2(R.formArea), u: "m2", m: "count x (b + 2 x side depth) x L: soffit and two sides, end faces not included" });
      const al = Math.ceil(L / (ori === "w" ? bd.w : bd.h) - 1e-9), ac = f => Math.ceil(f / (ori === "w" ? bd.h : bd.w) - 1e-9);
      R.boardPieces = c * al * (ac(b) + 2 * ac(side)); R.derived.push({ k: "boardPieces", v: R.boardPieces, u: "pcs", m: "per beam: ceil(L / board along L) x (ceil(b / board across) + 2 x ceil(side depth / board across)); whole boards, no offcut reuse" });
    }
    if (bd && ori) R.layout = { kind: "beam", L, H: side, a: ori === "w" ? bd.w : bd.h, u: ori === "w" ? bd.h : bd.w, px: null, py: null };
    const ps = pos(m.psp, 100000);
    if (!(ps > 0)) R.blocked.push({ out: "props", missing: ["prop spacing under the beam (mm)"] });
    else { const e = edges(L, ps); if (R.layout) R.layout.px = Array.from({ length: e.lines }, (_, i) => L * i / (e.lines - 1)); R.props = c * e.lines; R.derived.push({ k: "props", v: R.props, u: "pcs", m: "count x (ceil(L / typed spacing) + 1)" }, { k: "propActual", v: r2(e.actual), u: "mm", m: "equal spacing along each beam" }); }
    return R;
  }
  function wallDerive(m, cat) {
    const R = { mark: String(m.mark || "").trim(), type: "wall", derived: [], blocked: [], concrete: null, formArea: null, boardPieces: null, boardLabel: "", timberLines: [], props: null, warnings: [] };
    const c = cnt(m.count), L = pos(m.L, 500000), t = pos(m.t, 5000), H = pos(m.height, 30000), miss = [];
    if (!R.mark) miss.push("mark"); if (!(c > 0)) miss.push("count"); if (!(L > 0)) miss.push("wall L (mm)"); if (!(t > 0)) miss.push("wall thickness (mm)"); if (!(H > 0)) miss.push("height (mm)");
    if (miss.length) { R.blocked.push({ out: "all", missing: miss }); return R; }
    R.concrete = c * L * t * H / 1e9; R.derived.push({ k: "concrete", v: r3(R.concrete), u: "m3", m: "count x L x thickness x height (no openings)" });
    const bd = find(cat.board, m.board), ori = m.orient === "w" || m.orient === "h" ? m.orient : "", bm = [];
    if (!bd) bm.push("form board (label)"); if (!ori) bm.push("board orientation (w = board width along the wall length)");
    if (bm.length) R.blocked.push({ out: "form area and boards", missing: bm });
    else {
      R.formArea = c * 2 * L * H / 1e6; R.boardLabel = bd.label; R.derived.push({ k: "formArea", v: r2(R.formArea), u: "m2", m: "count x 2 x L x height: two faces, stop ends and openings not included" });
      const al = Math.ceil(L / (ori === "w" ? bd.w : bd.h) - 1e-9), up = Math.ceil(H / (ori === "w" ? bd.h : bd.w) - 1e-9);
      R.boardPieces = c * 2 * al * up; R.derived.push({ k: "boardPieces", v: R.boardPieces, u: "pcs", m: "per face: ceil(L / board along L) x ceil(height / board up); whole boards, no offcut reuse" });
    }
    if (bd && ori) R.layout = { kind: "wall", L, H, a: ori === "w" ? bd.w : bd.h, u: ori === "w" ? bd.h : bd.w, px: null, py: null };
    const sh = pos(m.tieH, 100000), sv = pos(m.tieV, 100000), tm = [];
    if (!(sh > 0)) tm.push("tie spacing along the wall (mm)"); if (!(sv > 0)) tm.push("tie spacing vertical (mm)");
    if (tm.length) R.blocked.push({ out: "tie positions", missing: tm });
    else { const eh = edges(L, sh), ev = edges(H, sv); if (R.layout) { R.layout.px = Array.from({ length: eh.lines }, (_, i) => L * i / (eh.lines - 1)); R.layout.py = Array.from({ length: ev.lines }, (_, i) => H * i / (ev.lines - 1)); } R.derived.push({ k: "ties", v: c * eh.lines * ev.lines, u: "positions", m: "count x (ceil(L / typed spacing) + 1) x (ceil(height / typed spacing) + 1); positions only, no tie or waler capacity" }, { k: "tieActual", v: r2(eh.actual) + " x " + r2(ev.actual), u: "mm", m: "equal spacing, never above the typed values" }); }
    return R;
  }
  function footingDerive(m) {
    const R = { mark: String(m.mark || "").trim(), type: "footing", derived: [], blocked: [], concrete: null, formArea: null, boardPieces: null, boardLabel: "", timberLines: [], warnings: [] };
    const c = cnt(m.count), L = pos(m.L, 50000), B = pos(m.B, 50000), D = pos(m.D, 10000), miss = [];
    if (!R.mark) miss.push("mark"); if (!(c > 0)) miss.push("count"); if (!(L > 0)) miss.push("footing L (mm)"); if (!(B > 0)) miss.push("footing B (mm)"); if (!(D > 0)) miss.push("footing depth D (mm)");
    const tR = String(m.blindT == null ? "" : m.blindT).trim(), pR = String(m.blindP == null ? "" : m.blindP).trim(); let bt = 0, bp = 0;
    if (tR !== "" || pR !== "") { bt = pos(tR, 2000); bp = pos(pR, 5000); if (!(bt > 0)) miss.push("blinding thickness (mm, blank with projection blank = none)"); if (!(bp > 0)) miss.push("blinding projection each side (mm)"); }
    const exR = String(m.exD == null ? "" : m.exD).trim(), ewR = String(m.exW == null ? "" : m.exW).trim(); let ex = 0, ew = 0;
    if (exR !== "" || ewR !== "") { ex = pos(exR, 20000); ew = ewR === "" ? NaN : num(ewR); if (ewR !== "" && !(ew >= 0 && ew <= 5000)) ew = NaN; }
    if (miss.length) { R.blocked.push({ out: "all", missing: miss }); return R; }
    R.concrete = c * L * B * D / 1e9; R.derived.push({ k: "concrete", v: r3(R.concrete), u: "m3", m: "count x L x B x D (plain rectangular footing, no steps or stub column)" });
    R.formArea = c * 2 * (L + B) * D / 1e6; R.derived.push({ k: "formArea", v: r2(R.formArea), u: "m2", m: "count x 2 x (L + B) x D: four side faces" });
    if (bt > 0) R.derived.push({ k: "blinding", v: r3(c * (L + 2 * bp) * (B + 2 * bp) * bt / 1e9), u: "m3", m: "count x (L + 2 projection) x (B + 2 projection) x blinding thickness" });
    if (exR !== "" || ewR !== "") { if (!(ex > 0) || !(ew >= 0 && ewR !== "")) { R.blocked.push({ out: "excavation", missing: ["excavation depth (mm) and working space each side (mm, 0 if none): both are needed"] }); R.blocked.push({ out: "steel, boards", missing: ["not computed for footings: no bar or board data typed"] }); return R; }
      R.derived.push({ k: "excavation", v: r3(c * (L + 2 * ew) * (B + 2 * ew) * ex / 1e9), u: "m3", m: "count x (L + 2 working space) x (B + 2 working space) x excavation depth (straight sides, no slope or bulking)" }); if (bt > 0 && bp > ew) R.warnings.push("blinding-over-space " + bp + " " + ew); R.blocked.push({ out: "steel, boards", missing: ["not computed for footings: no bar or board data typed"] }); return R; }
    R.blocked.push({ out: "excavation, steel, boards", missing: ["not computed for footings: no soil, bar or board data typed"] });
    return R;
  }
  function stairDerive(m) {
    const R = { mark: String(m.mark || "").trim(), type: "stair", derived: [], blocked: [], concrete: null, formArea: null, boardPieces: null, boardLabel: "", timberLines: [], warnings: [] };
    const c = cnt(m.count), b = pos(m.b, 10000), n = cnt(m.n), r = pos(m.r, 1000), g = pos(m.g, 2000), k = cnt(m.m), t = pos(m.t, 1000), miss = [];
    if (!R.mark) miss.push("mark"); if (!(c > 0)) miss.push("count of flights"); if (!(b > 0)) miss.push("flight width (mm)"); if (!(n > 0)) miss.push("risers (whole number)"); if (!(r > 0)) miss.push("rise (mm)"); if (!(g > 0)) miss.push("going (mm)"); if (!(k > 0)) miss.push("goings along the waist (whole number)"); if (!(t > 0)) miss.push("waist thickness (mm)");
    const lR = [m.lL, m.lW, m.lT].map(x => String(x == null ? "" : x).trim()); let lc = 0;
    if (lR.some(x => x !== "")) { const [a1, a2, a3] = lR.map(x => pos(x, 50000)); if (!(a1 > 0) || !(a2 > 0) || !(a3 > 0)) miss.push("landing L, W and thickness (all three or none)"); else lc = a1 * a2 * a3 / 1e9; }
    if (miss.length) { R.blocked.push({ out: "all", missing: miss }); return R; }
    const sl = k * Math.sqrt(r * r + g * g), prof = k * 0.5 * r * g + t * sl; // mm2 side profile (step triangles = goings, not risers)
    R.concrete = c * (b * prof / 1e9 + lc); R.derived.push({ k: "concrete", v: r3(R.concrete), u: "m3", m: "flights x (width x (goings x rise x going / 2 + waist thickness x slope length) + landing); a flight with N risers has N-1 goings; end blocks not included" });
    R.derived.push({ k: "totalRise", v: r3(n * r / 1000), u: "m", m: "risers x rise" }); R.derived.push({ k: "totalRun", v: r3(k * g / 1000), u: "m", m: "goings x going" });
    if (k !== n - 1) R.warnings.push("goings-mismatch " + n + " " + k);
    R.derived.push({ k: "slopeLength", v: r3(sl / 1000), u: "m", m: "goings along the waist x sqrt(rise^2 + going^2)" });
    R.formArea = c * (b * sl + 2 * prof + n * r * b) / 1e6; R.derived.push({ k: "formArea", v: r2(R.formArea), u: "m2", m: "flights x (soffit + 2 side profiles + riser faces); landing forms not included" });
    R.blocked.push({ out: "boards, props, steel", missing: ["not computed for stairs: no board, prop or bar data typed"] });
    return R;
  }
  function derive(tool, m, cat) { return tool === "footing" ? footingDerive(m) : tool === "stair" ? stairDerive(m) : tool === "column" ? colDerive(m, cat) : tool === "beam" ? beamDerive(m, cat) : tool === "wall" ? wallDerive(m, cat) : slabDerive(m, cat); }
  // Layout primitives for a slab, in mm from (0,0) of the slab corner. toDoc() scales to drawing units and offsets to the typed origin.
  function slabPrims(R) {
    if (!R || !R.layout) return null; const { L, W, dir, jl, bl, pl } = R.layout, out = [];
    out.push({ layer: "TMB_BOARD", t: "RECT", a: [0, 0], b: [L, W] });
    const run = dir === "L" ? L : W, across = dir === "L" ? W : L, mk = (u, v) => dir === "L" ? [u, v] : [v, u]; // u along run, v across
    for (let i = 0; i < jl; i++) { const v = across * i / (jl - 1); out.push({ layer: "TMB_JOIST", t: "LINE", a: mk(0, v), b: mk(run, v) }); }
    for (let i = 0; i < bl; i++) { const u = run * i / (bl - 1); out.push({ layer: "TMB_BEARER", t: "LINE", a: mk(u, 0), b: mk(u, across) });
      for (let j = 0; j < pl; j++) { const v = across * j / (pl - 1); out.push({ layer: "TMB_PROP", t: "MARK", c: mk(u, v) }); } }
    return out;
  }
  // Elevation of ONE face (beam side or wall face), mm from its lower left corner. Seams are whole boards from the left and bottom. Marks only where a spacing was typed.
  function elevPrims(R) {
    if (!R || !R.layout || !R.layout.kind) return null; const { kind, L, H, a, u, px, py } = R.layout, out = [];
    out.push({ layer: "TMB_BOARD", t: "RECT", a: [0, 0], b: [L, H] });
    for (let x = a; x < L - 1e-6; x += a) out.push({ layer: "TMB_SEAM", t: "LINE", a: [x, 0], b: [x, H] });
    for (let y = u; y < H - 1e-6; y += u) out.push({ layer: "TMB_SEAM", t: "LINE", a: [0, y], b: [L, y] });
    if (kind === "beam" && px) px.forEach(x => out.push({ layer: "TMB_PROP", t: "MARK", c: [x, 0] }));
    if (kind === "wall" && px && py) py.forEach(y => px.forEach(x => out.push({ layer: "TMB_PROP", t: "MARK", c: [x, y] })));
    return out;
  }
  function summary(items) {
    const conc = [], timber = {}, boards = {}; let totC = 0, totF = 0, props = 0; const blocked = [], warn = [];
    items.forEach(R => { if (R.concrete != null) { conc.push({ mark: R.mark, type: R.type, v: R.concrete }); totC += R.concrete; } else blocked.push(R.mark + ": concrete blocked"); if (R.formArea != null) totF += R.formArea;
      if (R.boardPieces != null) { boards[R.boardLabel] = (boards[R.boardLabel] || 0) + R.boardPieces; } if (R.props) props += R.props;
      R.timberLines.forEach(x => { const a = timber[x.timber] || (timber[x.timber] = { timber: x.timber, len: 0, stocks: 0, bad: false }); a.len += x.len * x.n; if (x.cutOK) a.stocks += x.stocks; else a.bad = true; });
      R.blocked.forEach(b => blocked.push((R.mark || "?") + ": " + b.out + " blocked, missing " + b.missing.join(", "))); R.warnings.forEach(w => warn.push((R.mark || "?") + ": " + w)); });
    let totE = 0; items.forEach(R => { const e = R.derived.find(d => d.k === "excavation"); if (e) totE += e.v; });
    return { totalExcavation: r3(totE), concrete: conc, totalConcrete: totC, totalForm: totF, boards, timber: Object.values(timber), props, blocked, warnings: warn, note: "Quantities and geometry from typed inputs only. Counts are whole stock pieces per cut length, no offcut sharing. NOT a shuttering design: prop and joist capacity, spacing adequacy, bracing, striking times and loads are not checked and must come from a qualified engineer." };
  }
  function summaryCsv(s, items) {
    const L = ["Mark,Type,Concrete m3"]; s.concrete.forEach(c => L.push([c.mark, c.type, r3(c.v)].map(guard).join(","))); L.push("TOTAL CONCRETE,," + r3(s.totalConcrete), "", "Form contact area m2," + r2(s.totalForm), ...(s.totalExcavation > 0 ? ["", "Excavation m3," + s.totalExcavation] : []), "", "Board,Pieces"); Object.keys(s.boards).forEach(k => L.push([k, s.boards[k]].map(guard).join(",")));
    L.push("", "Timber,Total length m,Stock pieces"); s.timber.forEach(x => L.push([x.timber, r2(x.len), x.bad ? "BLOCKED" : x.stocks].map(guard).join(","))); L.push("", "Props," + s.props); if (s.blocked.length) { L.push("", "BLOCKED (missing inputs)"); s.blocked.forEach(b => L.push(guard(b))); } L.push("", guard(s.note)); return L.join("\n");
  }
  // ---------- surveyor ----------
  // Points text: ID,E(x),N(y)[,Z]. Signed decimals. The coordinate unit is typed by the user and only labelled, never converted. No CRS or datum is assumed.
  function parsePoints(text) {
    const pts = [], errors = [], warnings = []; let rows = 0;
    let extra = false;
    String(text || "").replace(/^\uFEFF/, "").split(/\r?\n/).forEach((ln, i) => {
      if (!ln.trim()) return; const tag = "line " + (i + 1); rows++;
      // delimiter per line: tab, else semicolon (then a comma is a decimal comma), else comma, else runs of spaces
      let p; if (/\t/.test(ln)) p = ln.split("\t").map(x => x.trim()); else if (/;/.test(ln)) p = ln.split(";").map(x => x.trim().replace(/^([-+]?[\d\u0660-\u0669\u06F0-\u06F9]+),([\d\u0660-\u0669\u06F0-\u06F9]+)$/, "$1.$2")); else if (/,/.test(ln)) p = ln.split(",").map(x => x.trim()); else p = ln.trim().split(/\s+/);
      if (p.length > 4 && !(i === 0 && !isFinite(snum(p[1])))) extra = true;
      if (i === 0 && !isFinite(snum(p[1]))) { warnings.push("line 1 treated as a header"); return; }
      const id = p[0], x = snum(p[1]), y = snum(p[2]), z = p.length > 3 && p[3] !== "" ? snum(p[3]) : null;
      if (!id) { errors.push(tag + ": point ID missing"); return; } if (!isFinite(x) || !isFinite(y)) { errors.push(tag + " (" + id + "): E or N missing or not a number"); return; }
      if (z != null && !isFinite(z)) { errors.push(tag + " (" + id + "): Z is not a number"); return; } pts.push({ id, x, y, z, line: i + 1 });
    });
    if (extra) warnings.push("some lines have more than 4 fields: everything after Z is ignored");
    return { pts, errors, warnings, rows };
  }
  const byId = pts => { const m = {}; pts.forEach(p => { if (!(p.id in m)) m[p.id] = p; }); return m; };
  const d2 = (a, b) => Math.hypot(b.x - a.x, b.y - a.y), brg = (a, b) => { let d = Math.atan2(b.x - a.x, b.y - a.y) * 180 / Math.PI; if (d < 0) d += 360; return d; }; // azimuth clockwise from +N(y)
  const dms = d => { let s = Math.round(d * 3600); const D = Math.floor(s / 3600); s -= D * 3600; const M = Math.floor(s / 60); return D + "\u00b0" + String(M).padStart(2, "0") + "'" + String(s - M * 60).padStart(2, "0") + '"'; };
  // checks: duplicate IDs always; coincident points need a tolerance, isolated points need a threshold (both typed). Without them that check is NOT RUN.
  function checkPoints(pts, tolRaw, thrRaw) {
    const out = { dupIds: [], coincident: [], isolated: [], notRun: [] }, seen = {};
    pts.forEach(p => { if (seen[p.id]) out.dupIds.push(p.id + " (lines " + seen[p.id] + " and " + p.line + ")"); else seen[p.id] = p.line; });
    const tol = pos(tolRaw, 1e9), thr = pos(thrRaw, 1e9);
    if (!(tol > 0)) out.notRun.push("coincident points: tolerance missing"); else for (let i = 0; i < pts.length; i++) for (let j = i + 1; j < pts.length; j++) if (d2(pts[i], pts[j]) <= tol) out.coincident.push(pts[i].id + " / " + pts[j].id + " (" + r4(d2(pts[i], pts[j])) + ")");
    if (!(thr > 0)) out.notRun.push("isolated points: threshold missing"); else pts.forEach((p, i) => { let best = Infinity; pts.forEach((q, j) => { if (i !== j) best = Math.min(best, d2(p, q)); }); if (pts.length > 1 && best > thr) out.isolated.push(p.id + " (nearest " + r3(best) + ")"); });
    return out;
  }
  function between(pts, ida, idb) { const m = byId(pts), a = m[String(ida).trim()], b = m[String(idb).trim()]; const miss = []; if (!a) miss.push("point A"); if (!b) miss.push("point B"); if (miss.length) return { missing: miss };
    const h = d2(a, b), r = { horiz: h, bearing: brg(a, b), bearingDMS: dms(brg(a, b)) }; if (a.z != null && b.z != null) { r.dz = b.z - a.z; r.slope3d = Math.hypot(h, r.dz); r.gradePct = h > 0 ? r.dz / h * 100 : null; } return r; }
  function areaOf(pts, ids) { const m = byId(pts), list = String(ids || "").split(/[,;\s]+/).filter(Boolean), miss = list.filter(i => !m[i]); if (list.length < 3) return { missing: ["at least 3 point IDs in order"] }; if (miss.length) return { missing: ["unknown IDs: " + miss.join(", ")] };
    const P = list.map(i => m[i]); let s = 0, per = 0; for (let i = 0; i < P.length; i++) { const a = P[i], b = P[(i + 1) % P.length]; s += a.x * b.y - b.x * a.y; per += d2(a, b); } return { area: Math.abs(s) / 2, perimeter: per, n: P.length, note: "shoelace on the listed order; a self-crossing order gives a meaningless area" }; }
  // Traverse legs text: one per line  distance,bearing_deg   (bearing = azimuth clockwise from north, decimal degrees). Start point and closing point typed.
  function traverse(legsText, startE, startN, endE, endN, bowditch) {
    const miss = [], legs = []; String(legsText || "").split(/\r?\n/).forEach((ln, i) => { if (!ln.trim()) return; const p = split(ln), d = pos(p[0], 1e9), b = snum(p[1]); if (!(d > 0) || !isFinite(b) || b < 0 || b >= 360) miss.push("leg " + (i + 1) + ": distance > 0 and bearing 0 to <360 required"); else legs.push({ d, b }); });
    const sE = snum(startE), sN = snum(startN), eE = snum(endE), eN = snum(endN); if (!isFinite(sE) || !isFinite(sN)) miss.push("start E and N"); if (!isFinite(eE) || !isFinite(eN)) miss.push("closing point E and N (type the start again for a closed loop)"); if (legs.length < 2) miss.push("at least 2 legs");
    if (miss.length) return { missing: miss };
    let E = sE, N = sN, per = 0; legs.forEach(l => { E += l.d * Math.sin(l.b * Math.PI / 180); N += l.d * Math.cos(l.b * Math.PI / 180); per += l.d; });
    const dE = E - eE, dN = N - eN, mis = Math.hypot(dE, dN), r = { misE: dE, misN: dN, linear: mis, perimeter: per, relative: mis > 0 ? per / mis : Infinity, computedEnd: [E, N] };
    if (bowditch) { let cE = sE, cN = sN, run = 0; r.points = [[cE, cN]]; legs.forEach(l => { cE += l.d * Math.sin(l.b * Math.PI / 180); cN += l.d * Math.cos(l.b * Math.PI / 180); run += l.d; r.points.push([cE - dE * run / per, cN - dN * run / per]); }); r.note = "Bowditch (compass rule): each point shifted by the misclosure x (distance so far / perimeter). Applied only because you asked for it."; }
    return r;
  }
  // Levelling readings: one per line  BS,FS (either may be empty on the first/last line); rise & fall. Start RL typed; closing RL and tolerance typed (optional: no tolerance = not judged).
  function levelling(text, startRL, endRL, tolRaw, corrRaw) {
    const miss = [], rows = []; String(text || "").split(/\r?\n/).forEach((ln, i) => { if (!ln.trim()) return; const p = split(ln), bs = p[0] === "" || p[0] == null ? null : snum(p[0]), fs = p[1] === "" || p[1] == null ? null : snum(p[1]); if ((bs != null && !isFinite(bs)) || (fs != null && !isFinite(fs)) || (bs == null && fs == null)) miss.push("line " + (i + 1) + ": BS and FS must be numbers (one may be empty)"); else rows.push({ bs, fs }); });
    const s = snum(startRL); if (!isFinite(s)) miss.push("start RL"); if (rows.length < 2) miss.push("at least 2 lines"); if (miss.length) return { missing: miss };
    const sumBS = rows.reduce((a, r) => a + (r.bs || 0), 0), sumFS = rows.reduce((a, r) => a + (r.fs || 0), 0), rise = sumBS - sumFS, r = { sumBS, sumFS, net: rise, endRL: s + rise };
    const e = snum(endRL); if (isFinite(e)) { r.misclosure = r.endRL - e; const tol = pos(tolRaw, 1e9); if (tol > 0) r.withinTolerance = Math.abs(r.misclosure) <= tol; else r.toleranceNote = "tolerance not typed, misclosure not judged"; } else r.closureNote = "closing RL not typed, no misclosure computed";
    const cr = String(corrRaw == null ? "" : corrRaw).trim().toLowerCase();
    if (cr !== "") {
      if (cr !== "yes") r.corrBlocked = "correction not applied: type yes to ask for it";
      else if (r.misclosure == null) r.corrBlocked = "correction not applied: closing RL not typed";
      else { let cur = s; r.adjusted = rows.map((x, i) => { cur += (x.bs || 0) - (x.fs || 0); const corr = -r.misclosure * (i + 1) / rows.length; return { line: i + 1, raw: cur, corr, rl: cur + corr }; }); r.corrNote = "Equal share of the misclosure per row, applied only because you asked."; }
    }
    return r;
  }
  // Stakeout card: station and backsight IDs from the imported points; angle turned from backsight to target (clockwise) and horizontal distance.
  function stakeout(pts, sId, bId, tIds) {
    const m = byId(pts), S = m[String(sId).trim()], B = m[String(bId).trim()], ids = String(tIds || "").split(/[,;\s]+/).filter(Boolean), miss = [];
    if (!S) miss.push("station ID"); if (!B) miss.push("backsight ID"); if (!ids.length) miss.push("target IDs"); const unk = ids.filter(i => !m[i]); if (unk.length) miss.push("unknown targets: " + unk.join(", ")); if (miss.length) return { missing: miss };
    const bb = brg(S, B), rows = ids.map(i => { const T = m[i], bt = brg(S, T); let a = bt - bb; if (a < 0) a += 360; return { id: i, bearing: bt, angle: a, dist: d2(S, T), dz: S.z != null && T.z != null ? T.z - S.z : null }; });
    return { rows, bsBearing: bb, note: "Angle = clockwise from the backsight direction to the target. Instrument and target heights are not included." };
  }
  // Deviation design vs survey: matched by ID, user tolerance (typed). Status needs the tolerance; without it only the numbers are shown.
  function deviation(designPts, surveyPts, tolRaw, zTolRaw) {
    const D = byId(designPts), S = byId(surveyPts), tol = pos(tolRaw, 1e9), ztol = pos(zTolRaw, 1e9), rows = [], unmatched = []; 
    designPts.forEach(d => { const s = S[d.id]; if (!s) { unmatched.push(d.id); return; } const h = d2(d, s), dz = d.z != null && s.z != null ? s.z - d.z : null; rows.push({ id: d.id, dE: s.x - d.x, dN: s.y - d.y, h, dz, ok: tol > 0 ? (h <= tol && (dz == null || !(ztol > 0) || Math.abs(dz) <= ztol)) : null }); });
    const extra = surveyPts.filter(s => !D[s.id]).map(s => s.id); return { rows, unmatched, extra, judged: tol > 0, note: tol > 0 ? "Status uses only the tolerance you typed" + (ztol > 0 ? " (height tolerance too)" : " (no height tolerance typed, height not judged)") : "No tolerance typed: deviations shown, no pass/fail." };
  }

  // Drawing primitives for a deviation result, in the coordinates of the points (no unit conversion, no exaggeration of the deviation).
  // Layers: SURV_DEV_OK (within the typed tolerance), SURV_DEV_OUT (outside), SURV_DEV_NJ (not judged: no tolerance typed). Needs a typed marker size.
  function devPrims(designPts, surveyPts, dv, sizeRaw) {
    const sz = pos(sizeRaw, 1e9); if (!(sz > 0)) return { blocked: ["marker size"], prims: [] };
    const D = byId(designPts), S = byId(surveyPts), prims = [];
    dv.rows.forEach(r => { const d = D[r.id], s = S[r.id], layer = r.ok == null ? "SURV_DEV_NJ" : r.ok ? "SURV_DEV_OK" : "SURV_DEV_OUT";
      prims.push({ layer, t: "LINE", a: [d.x, d.y], b: [s.x, s.y] }, { layer, t: "LINE", a: [s.x - sz, s.y], b: [s.x + sz, s.y] }, { layer, t: "LINE", a: [s.x, s.y - sz], b: [s.x, s.y + sz] },
        { layer, t: "TEXT", p: [s.x + sz * 1.2, s.y + sz * 0.3], h: sz, s: r.id + " " + r4(r.h) }); });
    return { blocked: [], prims, colours: { SURV_DEV_OK: 3, SURV_DEV_OUT: 1, SURV_DEV_NJ: 8 } };
  }
  // ---------- export ----------
  const asc = (v, w) => { const t = String(v == null ? "" : v); const o = t.replace(/[^\x20-\x7e]/g, "?"); if (o !== t && w) w.n++; return o; };
  const dmsA = d => dms(d).replace(/\u00b0/, "d");
  const ctx = c => ["Units: " + (String(c.unit || "").trim() || "NOT STATED"), "Reference (CRS / datum / local grid): " + (String(c.ref || "").trim() || "NOT STATED"), "Coordinates: E = x, N = y, bearings clockwise from north (+y)"];
  function pointsCsv(pts, c) { const L = ["# " + ctx(c).join(" | ").replace(/,/g, ";"), "ID,E,N,Z"]; pts.forEach(p => L.push([p.id, p.x, p.y, p.z == null ? "" : p.z].map(guard).join(","))); return L.join("\n"); }
  function stakeoutCsv(so, c) { const L = ["# " + ctx(c).join(" | ").replace(/,/g, ";"), "# " + so.note, "Target,Angle from backsight (deg),Angle DMS,Bearing from station (deg),Horizontal distance,dZ"]; so.rows.forEach(r => L.push([r.id, r4(r.angle), dms(r.angle), r4(r.bearing), r4(r.dist), r.dz == null ? "" : r4(r.dz)].map(guard).join(","))); return L.join("\n"); }
  function deviationCsv(dv, c) { const L = ["# " + ctx(c).join(" | ").replace(/,/g, ";"), "# " + dv.note, "ID,dE,dN,Horizontal,dZ,Status"]; dv.rows.forEach(r => L.push([r.id, r4(r.dE), r4(r.dN), r4(r.h), r.dz == null ? "" : r4(r.dz), r.ok == null ? "not judged" : r.ok ? "within" : "OUTSIDE"].map(guard).join(","))); if (dv.unmatched.length) L.push("", "In design, not surveyed," + guard(dv.unmatched.join(" "))); if (dv.extra.length) L.push("Surveyed, not in design," + guard(dv.extra.join(" "))); return L.join("\n"); }
  // Minimal PDF (A4, Courier, ASCII only; non-ASCII text is refused, see above). pages: [[line,...],...]; long lines are wrapped. Returns {text, warnings}.
  // PDF cannot carry non-ASCII text here (no embedded font), so an export that would change any character is REFUSED, never substituted: {text:null, blocked:true, offending:[...]}.
  /* RC183 (Osama's rule: the Arabic in a document must print, not be refused): the survey PDFs used Courier/WinAnsi
     only, so an Arabic point id or note made the export refuse itself. A line with Arabic is now drawn with the
     embedded Arabic font that ships for the quantity table (pdfar.js), and an ASCII line keeps Courier and its
     fixed columns. Nothing is substituted: a character the font has no glyph for is the only thing that is refused. */
  function pdf(title, pages, warnings) {
    const AF = (typeof window !== "undefined" && window.PDFAR) || null;
    const bad = [];
    /* a row of cells carries its text inside cells, so the refusal scan reads those too: without the Arabic font an
       Arabic cell is refused, never quietly dropped */
    const flat = l => (l && typeof l === "object" && Array.isArray(l.cells)) ? l.cells.map(x => String(x == null ? "" : x)).join(" ") : String(l == null ? "" : l);
    if (!AF) pages.forEach(pg => pg.forEach(l => { const t = flat(l); const m = t.match(/[^\x20-\x7e]+/g); if (m) m.forEach(x => { if (bad.length < 20 && !bad.includes(x)) bad.push(x); }); }));
    if (bad.length) return { text: null, blocked: true, offending: bad, replaced: 0 };
    const w = { n: 0 }, objs = [], add = s => { objs.push(s); return objs.length; }, W = 595, H = 842, M = 40, LH = 13, MAXC = 85, per = Math.floor((H - 2 * M) / LH);
    const lines = []; pages.forEach(pg => { const cur = []; pg.forEach(l => { if (l && typeof l === "object" && Array.isArray(l.cells)) { cur.push(l); return; } let t = AF ? String(l == null ? "" : l) : asc(l, w); while (t.length > MAXC) { let k = t.lastIndexOf(" ", MAXC); if (k < 20) k = MAXC; cur.push(t.slice(0, k)); t = t.slice(k).replace(/^ /, ""); } cur.push(t); }); for (let i = 0; i < cur.length || i === 0; i += per) lines.push(cur.slice(i, i + per)); });
    add("<< /Type /Catalog /Pages 2 0 R >>"); add(""); add("<< /Type /Font /Subtype /Type1 /BaseFont /Courier /Encoding /WinAnsiEncoding >>");
    let fAr = 0;   /* the font objects are written after every line is encoded, so its glyph map covers them all */
    const esc = x => String(x).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)");
    const drawAt = (txt, x, y) => {
      const t = String(txt == null ? "" : txt);
      if (AF && /[^\x20-\x7e]/.test(t)) { const e = AF.enc(t); return "BT /F2 10 Tf 1 0 0 1 " + x + " " + y + " Tm <" + e.hex + "> Tj ET"; }
      return "BT /F1 10 Tf 1 0 0 1 " + x + " " + y + " Tm (" + esc(t) + ") Tj ET";
    };
    /* a row of cells keeps its columns: each cell is drawn at its own x, and a cell with Arabic is drawn with the
       Arabic font while the numbers around it stay in Courier, so no cell mixes the two and nothing shifts */
    const drawCells = (cells, widths, y) => { let x = M; const out = []; for (let i = 0; i < cells.length; i++) { out.push(drawAt(cells[i], x, y)); x += widths[i] || 80; } return out.join(" "); };
    const draw = (txt, y) => {
      const t = String(txt == null ? "" : txt);
      if (AF && /[^\x20-\x7e]/.test(t)) { const e = AF.enc(t); return "BT /F2 10 Tf 1 0 0 1 " + M + " " + y + " Tm <" + e.hex + "> Tj ET"; }
      return "BT /F1 10 Tf 1 0 0 1 " + M + " " + y + " Tm (" + esc(t) + ") Tj ET";
    };
    const kids = [], streams = [];
    lines.forEach((pg, i) => {
      const st = []; let y = H - M;
      pg.forEach(l => { if (l && typeof l === "object" && Array.isArray(l.cells)) st.push(drawCells(l.cells, l.w || [], y)); else st.push(draw(l, y)); y -= LH; });
      st.push(draw("OSACAD " + String(title || "") + " - page " + (i + 1) + "/" + lines.length, y));
      if (typeof window !== "undefined" && window.__TRIAL) { y -= LH; st.push(draw("OSACAD TRIAL - evaluation copy, not for site use", y)); }
      streams.push(st.join("\n"));
    });
    if (AF) fAr = AF.addFont(objs);
    streams.forEach(cs => {
      const cid = add("<< /Length " + cs.length + " >>\nstream\n" + cs + "\nendstream");
      const pid = add("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + W + " " + H + "] /Resources << /Font << /F1 3 0 R" + (fAr ? " /F2 " + fAr + " 0 R" : "") + " >> >> /Contents " + cid + " 0 R >>");
      kids.push(pid + " 0 R");
    });
    objs[1] = "<< /Type /Pages /Count " + kids.length + " /Kids [" + kids.join(" ") + "] >>";
    let out = "%PDF-1.4\n", offs = []; objs.forEach((o, i) => { offs.push(out.length); out += (i + 1) + " 0 obj\n" + o + "\nendobj\n"; });
    const xr = out.length; out += "xref\n0 " + (objs.length + 1) + "\n0000000000 65535 f \n"; offs.forEach(o => { out += String(o).padStart(10, "0") + " 00000 n \n"; }); out += "trailer\n<< /Size " + (objs.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xr + "\n%%EOF\n";
    if (warnings) warnings.n = w.n; return { text: out, replaced: w.n };
  }
  function stakeoutPdf(so, stationId, bsId, c) { const L = ["STAKEOUT CARD", ""].concat(ctx(c), ["Station: " + stationId + "   Backsight: " + bsId + "   Backsight bearing: " + r4(so.bsBearing) + " deg (" + dmsA(so.bsBearing) + ")", so.note, "", "-".repeat(84)]);
    const RW = [110, 90, 95, 95, 80, 45];
    L.push({ cells: ["Target", "Angle(deg)", "Angle d m s", "Bearing(deg)", "Distance", "dZ"], w: RW });
    so.rows.forEach(r => L.push({ cells: [String(r.id).slice(0, 14), String(r4(r.angle)), dmsA(r.angle), String(r4(r.bearing)), String(r4(r.dist)), (r.dz == null ? "-" : r4(r.dz))], w: RW })); L.push("", "Computed from typed/imported coordinates only. Not field-verified. No instrument connection."); return pdf("stakeout", [L]); }
  function reviewPdf(pts, chk, c, extra) { const L = ["SURVEY REVIEW REPORT", ""].concat(ctx(c), ["", "Points imported: " + pts.length, "Duplicate IDs: " + (chk.dupIds.length ? chk.dupIds.join("; ") : "none")]);
    L.push("Coincident points: " + (chk.coincident.length ? chk.coincident.join("; ") : "none found")); L.push("Isolated points: " + (chk.isolated.length ? chk.isolated.join("; ") : "none found")); chk.notRun.forEach(x => L.push("NOT RUN: " + x)); (extra || []).forEach(x => L.push(x)); L.push("", "Review aid only. A check that is not run is not a pass."); return pdf("review", [L]); }
  // ---------- decor: paint and floor tiles (quantities from typed inputs only) ----------
  function parseOpenings(text) { const rows = [], errors = []; let area = 0;
    String(text || "").split(/\r?\n/).forEach((ln, i) => { if (!ln.trim()) return; const p = ln.split(/[,;]/).map(x => x.trim()), w = pos(p[0], 100000), h = pos(p[1], 100000), c = cnt(p[2]);
      if (!(w > 0) || !(h > 0) || !(c >= 1) || p.length !== 3) { errors.push("line " + (i + 1) + ": width, height (mm) and count needed, like 900,2100,2"); return; } rows.push({ w, h, c }); area += w * h * c / 1e6; });
    return { rows, errors, area }; }
  function decorDerive(tool, m) {
    const R = { type: tool, mark: String(m.mark || "").trim(), derived: [], blocked: [], notes: [] }, miss = [];
    const L = pos(m.L, 1e6), W = pos(m.W, 1e6);
    if (!R.mark) miss.push("mark"); if (!(L > 0)) miss.push("room length L (mm)"); if (!(W > 0)) miss.push("room width W (mm)");
    if (tool === "paint") {
      const H = pos(m.H, 100000); if (!(H > 0)) miss.push("wall height (mm)");
      if (miss.length) { R.blocked.push({ out: "all", missing: miss }); return R; }
      const op = parseOpenings(m.openings); if (op.errors.length) { R.blocked.push({ out: "all", missing: ["openings: " + op.errors[0]] }); return R; }
      if (op.rows.some(o => o.h > H)) { R.blocked.push({ out: "all", missing: ["an opening is taller than the wall height"] }); return R; }
      const gross = 2 * (L + W) * H / 1e6; if (op.area > gross) { R.blocked.push({ out: "all", missing: ["openings are larger than the wall area"] }); return R; }
      const net = gross - op.area, cw = String(m.ceiling == null ? "" : m.ceiling).trim().toLowerCase(), ceil = cw === "yes" ? L * W / 1e6 : 0;
      R.echo = op.rows.map(o => ({ k: "echoOpening", t: o.w + " x " + o.h + " x " + o.c }));
      R.derived.push({ k: "wallGross", v: r3(gross), u: "m2" }, { k: "openingArea", v: r3(op.area), u: "m2" }, { k: "wallNet", v: r3(net), u: "m2" });
      if (cw !== "" && cw !== "yes" && cw !== "no") { R.blocked.push({ out: "ceiling", missing: ["ceiling (yes, no or blank)"] }); return R; }
      if (ceil) R.derived.push({ k: "ceilingArea", v: r3(ceil), u: "m2" });
      const area = net + ceil; R.derived.push({ k: "paintArea", v: r3(area), u: "m2" }); R.paintArea = area;
      const coats = cnt(m.coats), cov = pos(m.coverage, 1000), pm = []; if (!(coats >= 1)) pm.push("coats (whole number)"); if (!(cov > 0)) pm.push("coverage (m2 per litre per coat, from the paint can)");
      if (pm.length) R.blocked.push({ out: "paint litres", missing: pm }); else { R.litres = area * coats / cov; R.derived.push({ k: "litres", v: r2(R.litres), u: "L" }); }
      const pcR = String(m.primerCov == null ? "" : m.primerCov).trim(), pkR = String(m.primerCoats == null ? "" : m.primerCoats).trim();
      if (pcR !== "" || pkR !== "") { const pc = pos(pcR, 1000), pk = cnt(pkR), qm = []; if (!(pc > 0)) qm.push("primer coverage (m2 per litre per coat, from the primer can)"); if (!(pk >= 1)) qm.push("primer coats (whole number)");
        if (qm.length) R.blocked.push({ out: "primer litres", missing: qm }); else { R.primer = area * pk / pc; R.derived.push({ k: "primerL", v: r2(R.primer), u: "L" }); } }
      return R; }
    if (tool === "skirt") {
      if (miss.length) { R.blocked.push({ out: "all", missing: miss }); return R; }
      let dw = 0; R.echo = []; const dl = String(m.doors || "").split(/\r?\n/).filter(x => x.trim()); for (let i = 0; i < dl.length; i++) { const p = dl[i].split(/[,;]/).map(x => x.trim()), w = pos(p[0], 100000), c = cnt(p[1]); if (!(w > 0) || !(c >= 1) || p.length !== 2) { R.blocked.push({ out: "all", missing: ["doors line " + (i + 1) + ": width (mm) and count needed, like 900,2"] }); return R; } dw += w * c; R.echo.push({ k: "echoDoor", t: w + " x " + c }); }
      const per = 2 * (L + W); if (dw >= per) { R.blocked.push({ out: "all", missing: ["door widths are not smaller than the room perimeter"] }); return R; }
      const len = per - dw; R.derived.push({ k: "perimeter", v: r3(per / 1000), u: "m" }, { k: "doorWidths", v: r3(dw / 1000), u: "m" }, { k: "skirtLen", v: r3(len / 1000), u: "m" }); R.skirtLen = len / 1000;
      const pl = pos(m.pieceLen, 20000), wRaw = String(m.waste == null ? "" : m.waste).trim(), wv = wRaw === "" ? 0 : num(wRaw), pm = [];
      if (!(pl > 0)) pm.push("piece length (mm)"); if (wRaw !== "" && !(wv >= 0 && wv <= 100)) pm.push("waste % (blank = none, otherwise 0 to 100)");
      if (pm.length) R.blocked.push({ out: "skirting pieces", missing: pm }); else { R.pieces = Math.ceil(len * (1 + wv / 100) / pl - 1e-9); R.derived.push({ k: "skirtPieces", v: R.pieces, u: "pcs", w: wRaw === "" ? "none" : wv + " %" }); }
      return R; }
    // tiles
    const tw = pos(m.tw, 5000), th = pos(m.th, 5000), j = num(String(m.joint == null ? "" : m.joint).trim() === "" ? NaN : m.joint);
    if (!(tw > 0)) miss.push("tile width (mm)"); if (!(th > 0)) miss.push("tile height (mm)"); if (!(j >= 0 && j < 100)) miss.push("joint width (mm, 0 allowed)");
    if (miss.length) { R.blocked.push({ out: "all", missing: miss }); return R; }
    const nx = Math.ceil(L / (tw + j) - 1e-9), ny = Math.ceil(W / (th + j) - 1e-9), grid = nx * ny;
    R.derived.push({ k: "floorArea", v: r3(L * W / 1e6), u: "m2" }, { k: "tileCols", v: nx, u: "pcs" }, { k: "tileRows", v: ny, u: "pcs" }, { k: "tilesGrid", v: grid, u: "pcs" }); R.tilesGrid = grid;
    const wRaw = String(m.waste == null ? "" : m.waste).trim(), wv = wRaw === "" ? 0 : num(wRaw);
    if (wRaw !== "" && !(wv >= 0 && wv <= 100)) { R.blocked.push({ out: "tiles with waste", missing: ["waste % (blank = none, otherwise 0 to 100)"] }); return R; }
    const tot = Math.ceil(grid * (1 + wv / 100) - 1e-9); R.derived.push({ k: "tilesWaste", v: tot, u: "pcs", w: wRaw === "" ? "none" : wv + " %" }); R.tilesTotal = tot;
    const bRaw = String(m.perBox == null ? "" : m.perBox).trim(); if (bRaw !== "") { const pb = cnt(bRaw); if (!(pb >= 1)) R.blocked.push({ out: "boxes", missing: ["tiles per box (whole number, blank = not asked)"] }); else R.derived.push({ k: "boxes", v: Math.ceil(tot / pb - 1e-9), u: "boxes" }); }
    return R; }
  return { decorDerive, parseOpenings, devPrims, pointsCsv, stakeoutCsv, deviationCsv, pdf, stakeoutPdf, reviewPdf, num, snum, parseCatalogue, derive, slabPrims, elevPrims, summary, summaryCsv, parsePoints, checkPoints, between, areaOf, traverse, levelling, stakeout, deviation, dms, find };
})();
if (typeof module !== "undefined") module.exports = TRADES;
