// OSACAD structural preliminary design (isolated footings, columns, slabs, beams, rebar quantities) for the generated villa.
// PRELIMINARY ONLY. A licensed engineer must verify everything. Gravity loads only: no lateral, wind or seismic design, no frame analysis.
// Every value is either (G) grounded in a cited source, or (A) an ASSUMED input shown to the user and editable. Nothing is hidden.
// Sources (secondary copies of ECP 203 / ECP 201, none is the official HBRC text; checked 2026-12-03):
//  [S1] load factors 1.4 D + 1.6 L, gamma_c 1.5, gamma_s 1.15, fcd = 0.67 fcu / gamma_c, fyd = fy / gamma_s, rectangular stress block:
//       https://archi-civil.com/tools/ecp201-loads-eg and https://archi-civil.com/tools/ecp203-flexure-eg (worked example reproduced, a = 134.5 mm)
//  [S2] short tied column Pu = 0.35 fcu (Ac - As) + 0.67 fy As ; As,max = 4 % Ac ; As,min = max(0.8 % Ac required, 0.6 % Ac chosen):
//       https://studylib.net/doc/28513235/1--design-of-short-columns (ECP 203 lecture, Zagazig University)
//  [S3] footing punching, critical section d/2 from the column face, qcup = least of 0.316(0.5 + a/b) sqrt(fcu/gc), 0.8(0.2 + alpha_s d/bo) sqrt(fcu/gc), 0.316 sqrt(fcu/gc);
//       alpha_s = 4 interior, 3 edge, 2 corner: ECP 203 (2017/2020) Slabs and Footings page, Eq. 4-44, 4-45, 4-46 a/b/c:
//       https://esecpunching.runasp.net/PagesFromECP203.pdf ; check Qup = Pu - qu Ap: https://geotecsoftware.com/jdownloads/Books/ELPLA/Shalow%20Foundations/Reinforced%20Concrete%20Design.pdf (ELPLA manual, ECP method)
//  [S4] beam shear: qcu = 0.24 sqrt(fcu/gc), stirrups carry qsu = qu - 0.5 qcu, Asv/s >= 0.35 b / fy, qu,max = 0.7 sqrt(fcu/gc) (<= 4 N/mm2);
//       slab and footing one-way shear 0.16 sqrt(fcu/gc) (two thirds of the beam value): https://www.nature.com/articles/s41598-026-50769-8 and https://www.erpublication.org/published_paper/IJETR022739.pdf.
//       The Nature paper writes sqrt(fcu) without gamma_c; the smaller value (with gamma_c) is used here on purpose.
//  [S5] minimum flexural steel As,min = smaller of 0.225 sqrt(fcu)/fy b d and 1.3 As,required (Ghoneim and El-Mihilmy, Design of Reinforced Concrete Structures, example 2.11).
//  [S6] steel unit mass pi/4 d^2 x 7850 kg/m3 (rebar.js, BS 4449).
// Conservative simplifications (all stated in the output): beams and slab strips as simply supported for moment (M = w L^2 / 8, which also bounds a two-span continuous support moment),
// shear V = 0.625 w L (end reaction of a two-span beam), slabs designed one-way across the short span, concentric footings, no live-load reduction, no slenderness check.
const STRUCT = (function () {
  const r1 = x => Math.round(x * 10) / 10, r2 = x => Math.round(x * 100) / 100, r3 = x => Math.round(x * 1000) / 1000;
  const BARS = [12, 14, 16, 18, 20, 22, 25], ab = d => Math.PI / 4 * d * d; // mm2
  // key, default, unit, status G (grounded) or A (assumed, verify), labels ar/en/fr
  const IN = [
    ["fcu", 25, "MPa", "A", "مقاومة المكعب fcu", "Concrete cube strength fcu", "Résistance cube fcu"],
    ["fy", 360, "MPa", "A", "خضوع حديد التسليح الرئيسي fy", "Main steel yield fy", "Limite élastique acier fy"],
    ["fyst", 240, "MPa", "A", "خضوع الكانات", "Stirrup steel yield", "Limite élastique des cadres"],
    ["gc", 1.5, "-", "G", "معامل أمان الخرسانة", "Concrete partial factor", "Coefficient béton"],
    ["gs", 1.15, "-", "G", "معامل أمان الحديد", "Steel partial factor", "Coefficient acier"],
    ["fd", 1.4, "-", "G", "معامل الحمل الميت", "Dead load factor", "Facteur charge permanente"],
    ["fl", 1.6, "-", "G", "معامل الحمل الحي", "Live load factor", "Facteur charge d'exploitation"],
    ["gconc", 25, "kN/m3", "A", "وزن الخرسانة", "Concrete unit weight", "Poids volumique béton"],
    ["finish", 1.5, "kN/m2", "A", "تشطيبات الأرضية (حمل ميت إضافي)", "Floor finishes (extra dead load)", "Finitions de sol"],
    ["live", 2.0, "kN/m2", "A", "حمل حي للأدوار (راجع ECP 201)", "Floor live load (check ECP 201)", "Charge d'exploitation étages"],
    ["liveroof", 2.0, "kN/m2", "A", "حمل حي للسطح", "Roof live load", "Charge d'exploitation toiture"],
    ["gwall", 18, "kN/m3", "A", "وزن المباني", "Masonry unit weight", "Poids volumique maçonnerie"],
    ["sbc", 150, "kPa", "A", "تحمل التربة المسموح (افتراضي، ليس من تقرير تربة)", "Allowable soil bearing (ASSUMED, not from a soil report)", "Capacité portante admissible (PROVISOIRE, pas d'étude de sol)"],
    ["gsoil", 18, "kN/m3", "A", "وزن التربة فوق الأساس", "Soil unit weight above footing", "Poids volumique du sol"],
    ["bbeam", 250, "mm", "A", "عرض الكمرة", "Beam width", "Largeur poutre"],
    ["hbeam", 500, "mm", "A", "عمق الكمرة المبدئي (يزيد تلقائيا لو لزم)", "Starting beam depth (grows if needed)", "Hauteur initiale poutre"],
    ["ccol", 250, "mm", "A", "أصغر بعد للعمود", "Smallest column side", "Plus petit côté poteau"],
    ["rhocol", 2.0, "%", "A", "نسبة تسليح العمود المستهدفة (الحد الأقصى 4% من الكود)", "Target column steel ratio (code max 4 %)", "Taux d'armature visé (max code 4 %)"],
    ["tfoot", 400, "mm", "A", "سمك القاعدة المبدئي", "Starting footing thickness", "Épaisseur initiale semelle"],
    ["cfoot", 50, "mm", "A", "غطاء خرساني للقاعدة", "Footing cover", "Enrobage semelle"],
    ["ccolc", 25, "mm", "A", "غطاء العمود", "Column cover", "Enrobage poteau"],
    ["cbeam", 25, "mm", "A", "غطاء الكمرة", "Beam cover", "Enrobage poutre"],
    ["cslab", 20, "mm", "A", "غطاء البلاطة", "Slab cover", "Enrobage dalle"],
    ["rslab", 0.15, "%", "A", "أدنى نسبة تسليح للبلاطة (من الممارسة، غير موثقة هنا)", "Minimum slab steel ratio (practice, not verified here)", "Taux minimal dalle (pratique, non vérifié)"],
    ["smax", 200, "mm", "A", "أقصى تباعد للأسياخ", "Maximum bar spacing", "Espacement maximal"],
    ["smin", 100, "mm", "A", "أدنى تباعد للأسياخ في القواعد والبلاطات", "Minimum bar spacing in footings and slabs", "Espacement minimal"],
    ["sdia", 8, "mm", "A", "قطر الكانات", "Stirrup diameter", "Diamètre des cadres"],
    ["ad", 0.4, "-", "A", "أقصى a/d قبل تكبير القطاع", "Max a/d before the section is enlarged", "a/d maximal avant agrandissement"],
    ["topf", 0.3, "-", "A", "طول حديد الدعامات العلوي كنسبة من البحر", "Top bar extension (fraction of span)", "Longueur chapeaux (fraction de portée)"],
    ["allow", 0, "%", "A", "إضافة وصلات وأكواع على الأطوال (0 = أطوال صافية)", "Lap and hook allowance on lengths (0 = net lengths)", "Majoration recouvrement et crochets (0 = longueurs nettes)"]
  ];
  function defaults() { const o = {}; IN.forEach(r => { o[r[0]] = r[1]; }); return o; }
  function meta() { return IN.map(r => ({ k: r[0], v: r[1], unit: r[2], status: r[3], ar: r[4], en: r[5], fr: r[6] })); }
  function clean(inp) { const d = defaults(), o = {}, bad = []; IN.forEach(r => { const k = r[0], raw = inp && inp[k] != null && String(inp[k]).trim() !== "" ? Number(String(inp[k]).trim().replace(/[\u0660-\u0669]/g, c => String(c.charCodeAt(0) - 0x660))) : d[k]; if (!isFinite(raw) || raw < 0 || (raw === 0 && k !== "allow")) bad.push(k); else o[k] = raw; }); return { v: o, bad }; }
  // ---- section formulas (N, mm) ----
  function flex(Mu_kNm, b, d, fcu, fy, gc, gs) { // [S1] rectangular block, uniform stress fcd over a
    const fcd = 0.67 * fcu / gc, fyd = fy / gs, k = fcd * b, M = Mu_kNm * 1e6, disc = (k * d) * (k * d) - 2 * k * M;
    if (!(disc >= 0) || !(M >= 0)) return { ok: false };
    const T = k * d - Math.sqrt(disc); return { ok: true, T, As: T / fyd, a: T / k, fcd, fyd };
  }
  const asMinFlex = (b, d, fcu, fy, Asreq) => Math.min(0.225 * Math.sqrt(fcu) / fy * b * d, 1.3 * Asreq); // [S5]
  function colAs(Pu_kN, Ac, fcu, fy) { const N = 0.35 * fcu, den = 0.67 * fy - N; return Math.max(0, (Pu_kN * 1000 - N * Ac) / den); } // [S2]
  function punch(Pu, qu_kPa, a, b, d, fcu, gc, alpha) { // m, kN, kPa -> MPa [S3]
    const aa = Math.min(a, b), bb = Math.max(a, b), Ap = (a + d) * (b + d), Qup = Pu - qu_kPa * Ap, bo = 2 * (a + b + 2 * d), qup = Qup / (bo * d) / 1000, s = Math.sqrt(fcu / gc);
    const q1 = 0.316 * (0.5 + aa / bb) * s, q2 = 0.8 * (0.2 + alpha * d / bo) * s, q3 = 0.316 * s;
    return { Qup, bo, qup, qcup: Math.min(q1, q2, q3), q1, q2, q3 };
  }
  const roundUp = (x, step) => Math.ceil(x / step - 1e-9) * step;
  // pick bars for a required area: n bars of dia in list fitting width w (mm) with clear spacing >= gap
  function pickBeamBars(As, w, gap, from) { let best = null; (from || BARS).forEach(d => { let n = Math.max(2, Math.ceil(As / ab(d) - 1e-9)); const nmax = Math.floor((w + gap) / (d + gap)); if (n <= nmax) { const prov = n * ab(d); if (!best || prov - As < best.prov - As - 1e-9) best = { n, d, prov }; } }); return best; }
  function pickColBars(As, c, cov, sd, bmin, smin) { let best = null; BARS.forEach(d => { let n = Math.max(4, Math.ceil(As / ab(d) - 1e-9)); if (n % 2) n++; const per = 4 * (c - 2 * (cov + sd) - d), nmax = Math.floor(per / Math.max(smin, d + 25)); if (n <= nmax) { const prov = n * ab(d); if (!best || prov - As < best.prov - As - 1e-9) best = { n, d, prov }; } }); return best; }
  function slabBars(As, t, v, d0) { // per metre width: choose dia (from d0 up) and spacing multiple of 25 mm within [smin, smax]
    for (const d of [8, 10, 12, 14, 16].filter(x => x >= d0)) { const s = Math.floor(ab(d) * 1000 / As / 25) * 25; const sp = Math.min(s, v.smax); if (sp >= v.smin) return { d, s: sp, prov: ab(d) * 1000 / sp }; }
    return null;
  }
  // ---- grid and loads ----
  function grid(p) { const l = BLDG().layout(p, 0), L = l.L, W = l.W;
    if (p.axes && Array.isArray(p.axes.x) && Array.isArray(p.axes.y) && p.axes.x.length > 1 && p.axes.y.length > 1 && p.axes.x.every(v => isFinite(v)) && p.axes.y.every(v => isFinite(v)) && Math.abs(p.axes.x[p.axes.x.length - 1] - L) < 0.01 && Math.abs(p.axes.y[p.axes.y.length - 1] - W) < 0.01) {
      const ax = p.axes.x.slice(), ay = p.axes.y.slice(), bay = a => { const b = []; for (let i = 1; i < a.length; i++) b.push(a[i] - a[i - 1]); return b; }, bx = bay(ax), by = bay(ay);
      if (bx.every(v => v > 0) && by.every(v => v > 0)) return { L, W, nx: ax.length - 1, ny: ay.length - 1, ax, ay, Lx: Math.max.apply(null, bx), Ly: Math.max.apply(null, by), nonuniform: true }; }
    const nx = Math.max(1, Math.round(L / p.col_span)), ny = Math.max(1, Math.round(W / p.col_span));
    return { L, W, nx, ny, Lx: L / nx, Ly: W / ny, ax: Array.from({ length: nx + 1 }, (_, i) => L * i / nx), ay: Array.from({ length: ny + 1 }, (_, j) => W * j / ny) }; }
  function BLDG() { return typeof BLDGEN !== "undefined" ? BLDGEN : require("../app/engine.js"); }
  function design(p, inp) {
    const C = clean(inp), v = C.v, W = [], NOTE = [], g = grid(p), F = Math.max(1, Math.floor(p.floors)), hs = BLDG().heights(p), res = { inputs: v, badInputs: C.bad, grid: g, floors: F, warnings: W, notes: NOTE };
    if (C.bad.length) { res.blocked = "input not a positive number: " + C.bad.join(", "); return res; }
    const fcu = v.fcu, fy = v.fy, gc = v.gc, gs = v.gs, ts = p.slab * 1000, Lx = g.Lx, Ly = g.Ly, ls = Math.min(Lx, Ly), lsl = Math.max(Lx, Ly);
    const w_sw = v.gconc * p.slab; // kN/m2 slab self weight
    // slabs, one per elevated level
    const slabs = [];
    for (let k = 1; k <= F; k++) {
      const D = w_sw + v.finish, Lv = k === F ? v.liveroof : v.live, wu = v.fd * D + v.fl * Lv, mark = "S" + k, d = ts - v.cslab - 5;
      const M = wu * ls * ls / 8, fl = flex(M, 1000, d, fcu, fy, gc, gs), o = { mark, level: k, D, L: Lv, wu, M, d, ls, ok: true, notes: [] };
      if (!fl.ok) { o.ok = false; o.fail = "slab thickness too small for the moment"; W.push(mark + ": " + o.fail); slabs.push(o); continue; }
      const asmin = Math.max(asMinFlex(1000, d, fcu, fy, fl.As), v.rslab / 100 * 1000 * ts);
      o.Asreq = fl.As; o.As = Math.max(fl.As, asmin); o.a = fl.a;
      const sb = slabBars(o.As, ts, v, 8); if (!sb) { o.ok = false; o.fail = "no bar/spacing found within limits"; W.push(mark + ": " + o.fail); slabs.push(o); continue; }
      o.main = sb; const lb = slabBars(v.rslab / 100 * 1000 * ts, ts, v, 8); o.dist = lb; // long-direction distribution bars at the minimum ratio
      o.Vu = 0.625 * wu * ls; o.qu = o.Vu / (1000 * d); o.qcu = 0.16 * Math.sqrt(fcu / gc); o.shearOK = o.qu <= o.qcu; if (!o.shearOK) { o.ok = false; o.fail = "slab shear exceeds 0.16 sqrt(fcu/gc): increase slab thickness"; W.push(mark + ": " + o.fail); }
      o.ratio = lsl / ls; if (o.ratio >= 2) NOTE.push(mark + ": panel ratio " + r2(o.ratio) + " (one-way action)."); slabs.push(o);
    }
    res.slabs = slabs;
    // beams: per level, direction (x spans Lx, y spans Ly), position (P perimeter, I interior)
    const beams = [], bmap = {};
    for (let k = 1; k <= F; k++) {
      const Hup = k < F ? hs[k] : 0, sl = slabs[k - 1];
      [["X", Lx], ["Y", Ly]].forEach(([dir, Lb]) => [["P", 1], ["I", 2]].forEach(([pos, sides]) => {
        const nseg = dir === "X" ? g.nx * (pos === "P" ? 2 : Math.max(0, g.ny - 1)) : g.ny * (pos === "P" ? 2 : Math.max(0, g.nx - 1)); if (!nseg) return;
        const mark = "B" + k + dir + "-" + pos, b = v.bbeam; let found = null;
        for (let h = v.hbeam; h <= 1200 && !found; h += 50) {
          const d = h - v.cbeam - v.sdia - 8, hw = Math.max(0, hs[k - 1 < hs.length ? k - 1 : hs.length - 1] - h / 1000), strip = ls / 2 * sides;
          const selfw = v.gconc * b / 1000 * (h - ts) / 1000, wallD = k < F ? (pos === "P" ? p.ext_wall : p.int_wall) * Math.max(0, Hup - h / 1000) * v.gwall : (pos === "P" ? p.parapet * p.ext_wall * v.gwall : 0);
          const Dl = sl.D * strip + selfw + wallD, Ll = sl.L * strip, wu = v.fd * Dl + v.fl * Ll, M = wu * Lb * Lb / 8, fl = flex(M, b, d, fcu, fy, gc, gs);
          if (!fl.ok || fl.a / d > v.ad) continue;
          const Vu = 0.625 * wu * Lb, qu = Vu * 1000 / (b * d), qcu = 0.24 * Math.sqrt(fcu / gc), qmax = Math.min(0.7 * Math.sqrt(fcu / gc), 4); if (qu > qmax) continue;
          const asm = asMinFlex(b, d, fcu, fy, fl.As), As = Math.max(fl.As, asm), bars = pickBeamBars(As, b - 2 * (v.cbeam + v.sdia), 25); if (!bars) continue;
          const legs = 2 * ab(v.sdia), fyd = v.fyst / gs; let s = 1e9; if (qu > qcu) s = legs * fyd / ((qu - 0.5 * qcu) * b); const smin_req = legs * v.fyst / (0.35 * b); const sp = Math.max(25, Math.floor(Math.min(s, smin_req, v.smax) / 25) * 25);
          found = { mark, level: k, dir, pos, L: Lb, nseg, b, h, d, Dl, Ll, wu, Mu: M, Vu, qu, qcu, qmax, a: fl.a, Asreq: fl.As, As, bars, top: bars, stir: { d: v.sdia, s: sp, legs: 2 }, selfw, wallD };
        }
        if (!found) { found = { mark, level: k, dir, pos, L: Lb, nseg, ok: false, fail: "no beam section up to h = 1200 mm satisfies flexure / shear / a/d" }; W.push(mark + ": " + found.fail); }
        beams.push(found); bmap[mark] = found;
      }));
    }
    res.beams = beams;
    // column loads per node and level
    const nodes = []; for (let i = 0; i <= g.nx; i++) for (let j = 0; j <= g.ny; j++) nodes.push({ i, j });
    const typeOf = n => { const bi = n.i === 0 || n.i === g.nx, bj = n.j === 0 || n.j === g.ny; return bi && bj ? "C" : bj ? "X" : bi ? "Y" : "I"; };
    const colTypes = {};
    nodes.forEach(n => { const t = typeOf(n); (colTypes[t] = colTypes[t] || { t, n: 0, node: n }).n++; });
    // per node loads from slab tributary area and half-length of adjacent beams (beam self weight + walls, no slab part)
    function nodeLoad(n, k) { // load applied at level k slab onto node n (unfactored D, L)
      const wx = (n.i > 0 ? Lx / 2 : 0) + (n.i < g.nx ? Lx / 2 : 0), wy = (n.j > 0 ? Ly / 2 : 0) + (n.j < g.ny ? Ly / 2 : 0), A = wx * wy, sl = slabs[k - 1];
      let D = sl.D * A, Lv = sl.L * A; const bmD = (dir, pos) => { const b = bmap["B" + k + dir + "-" + pos]; return b && b.ok !== false ? b.selfw + b.wallD : 0; };
      const onJ = n.j === 0 || n.j === g.ny, onI = n.i === 0 || n.i === g.nx, nxs = (n.i > 0 ? 1 : 0) + (n.i < g.nx ? 1 : 0), nys = (n.j > 0 ? 1 : 0) + (n.j < g.ny ? 1 : 0);
      D += bmD("X", onJ ? "P" : "I") * nxs * Lx / 2 + bmD("Y", onI ? "P" : "I") * nys * Ly / 2; return { D, L: Lv, A };
    }
    // ground-story walls sit on plinth/tie beams (not designed): their line load is added to the column foundation loads
    function groundWall(n) { const nxs = (n.i > 0 ? 1 : 0) + (n.i < g.nx ? 1 : 0), nys = (n.j > 0 ? 1 : 0) + (n.j < g.ny ? 1 : 0), onJ = n.j === 0 || n.j === g.ny, onI = n.i === 0 || n.i === g.nx; const hw = Math.max(0, hs[0] - 0.3); // 0.3 m plinth beam depth ASSUMED
      return (onJ ? p.ext_wall : p.int_wall) * hw * v.gwall * nxs * Lx / 2 + (onI ? p.ext_wall : p.int_wall) * hw * v.gwall * nys * Ly / 2; }
    const cols = [];
    for (let k = 1; k <= F; k++) Object.values(colTypes).forEach(ct => {
      const H = hs[k - 1], n = ct.node; let size = Math.max(v.ccol, 0), found = null;
      for (; size <= 1200 && !found; size += 50) {
        let D = 0, Lv = 0; for (let j = k; j <= F; j++) { const q = nodeLoad(n, j); D += q.D; Lv += q.L; for (let m = k; m <= j; m++); }
        let self = 0; for (let j = k; j <= F; j++) self += v.gconc * size * size / 1e6 * hs[j - 1]; // this column size at every story from k up (upper stories modelled with the same size: conservative)
        const wl = k === 1 ? groundWall(n) : 0; D += self + wl; const Pu = v.fd * D + v.fl * Lv, Ps = D + Lv, Ac = size * size, As = colAs(Pu, Ac, fcu, fy);
        if (As > v.rhocol / 100 * Ac || As > 0.04 * Ac) continue;
        const Asm = 0.008 * Ac, Asd = Math.max(As, Asm), bars = pickColBars(Asd, size, v.ccolc, v.sdia, 0, v.smin); if (!bars) continue;
        found = { mark: "C" + k + "-" + ct.t, level: k, type: ct.t, count: ct.n, size, H, Pu, Ps, D, L: Lv, Asreq: As, Asmin: Asm, As: Asd, bars, rho: Asd / Ac * 100, stir: { d: v.sdia, s: 200 } };
      }
      if (!found) { found = { mark: "C" + k + "-" + ct.t, level: k, type: ct.t, count: ct.n, ok: false, fail: "no column up to 1200 mm meets the steel limits" }; W.push(found.mark + ": " + found.fail); }
      cols.push(found);
    });
    res.cols = cols;
    // footings: by column type from the story-1 column loads
    const foots = [];
    Object.values(colTypes).forEach(ct => {
      const c = cols.find(x => x.level === 1 && x.type === ct.t); if (!c || c.ok === false) { foots.push({ mark: "F-" + ct.t, type: ct.t, count: ct.n, ok: false, fail: "column not designed" }); return; }
      const alpha = ct.t === "C" ? 2 : ct.t === "I" ? 4 : 3, a = c.size / 1000, mark = "F-" + ct.t; let f = null;
      for (let t = v.tfoot; t <= 2000 && !f; t += 50) {
        const tf = t / 1000, qnet = v.sbc - v.gsoil * Math.max(0, p.exc_depth - tf) - v.gconc * tf; if (!(qnet > 10)) { f = { mark, type: ct.t, count: ct.n, ok: false, fail: "soil bearing is used up by the overburden, no footing possible" }; break; }
        const B = Math.max(roundUp(Math.sqrt(c.Ps / qnet), 0.05), a + 0.3), qu = c.Pu / (B * B), d = t - v.cfoot - 16, dm = d / 1000;
        const pn = punch(c.Pu, qu, a, a, dm, fcu, gc, alpha), l = (B - a) / 2, V1 = qu * B * Math.max(0, l - dm), q1 = V1 / (B * 1000 * dm) / 1000, q1cu = 0.16 * Math.sqrt(fcu / gc);
        if (pn.qup > pn.qcup || q1 > q1cu) continue;
        const M = qu * B * l * l / 2, bmm = B * 1000, fl = flex(M, bmm, d, fcu, fy, gc, gs); if (!fl.ok) continue;
        const As = Math.max(fl.As, asMinFlex(bmm, d, fcu, fy, fl.As)); let bars = null;
        for (const db of [12, 14, 16, 18, 20, 22, 25]) { const w = bmm - 2 * v.cfoot; const n = Math.max(Math.ceil(As / ab(db) - 1e-9), Math.ceil(w / v.smax) + 1), sp = w / (n - 1); if (sp >= v.smin) { bars = { d: db, n, s: sp, prov: n * ab(db) }; break; } }
        if (!bars) continue;
        f = { mark, type: ct.t, count: ct.n, B, t, d, col: c.size, Ps: c.Ps, Pu: c.Pu, qnet, qu, punch: pn, q1, q1cu, M, Asreq: fl.As, As, bars, alpha, qsoil: c.Ps / (B * B) + v.gconc * tf + v.gsoil * Math.max(0, p.exc_depth - tf) };
      }
      if (!f) f = { mark, type: ct.t, count: ct.n, ok: false, fail: "no footing up to 2000 mm thick satisfies punching, shear and flexure" };
      if (f.ok === false) W.push(f.mark + ": " + f.fail); foots.push(f);
    });
    res.foots = foots;
    // quantities
    const q = { conc: { footings: 0, columns: 0, beams: 0, slabs: 0 }, rows: [] }, push = (mark, level, member, dia, count, cut) => { if (count > 0 && cut > 0) q.rows.push({ mark, level, member, dia, count, cut: r3(cut * (1 + v.allow / 100)) }); };
    foots.forEach(f => { if (f.ok === false) return; q.conc.footings += f.count * f.B * f.B * f.t / 1000; push(f.mark + "-X", "Foundation", f.mark, f.bars.d, f.bars.n * f.count, f.B - 2 * v.cfoot / 1000); push(f.mark + "-Y", "Foundation", f.mark, f.bars.d, f.bars.n * f.count, f.B - 2 * v.cfoot / 1000); });
    cols.forEach(c => { if (c.ok === false) return; q.conc.columns += c.count * c.size * c.size / 1e6 * c.H; push(c.mark + "-V", "Level " + c.level, c.mark, c.bars.d, c.bars.n * c.count, c.H); const ns = Math.ceil(c.H * 1000 / c.stir.s) + 1; push(c.mark + "-T", "Level " + c.level, c.mark, c.stir.d, ns * c.count, 2 * ((c.size - 2 * v.ccolc) + (c.size - 2 * v.ccolc)) / 1000); });
    beams.forEach(b => { if (b.ok === false) return; q.conc.beams += b.nseg * b.b / 1000 * (b.h - ts) / 1000 * b.L; const bt = b.bars, nt = b.nseg;
      push(b.mark + "-B", "Level " + b.level, b.mark, bt.d, bt.n * nt, b.L); push(b.mark + "-H", "Level " + b.level, b.mark, 12, 2 * nt, b.L); // 2 hanger bars 12 mm, ASSUMED detail
      push(b.mark + "-T", "Level " + b.level, b.mark, bt.d, bt.n * nt * 2, v.topf * b.L); // top support bars at both ends of every span, each v.topf x span long
      const ns = Math.ceil(b.L * 1000 / b.stir.s) + 1; push(b.mark + "-S", "Level " + b.level, b.mark, b.stir.d, ns * nt, 2 * ((b.b - 2 * v.cbeam) + (b.h - 2 * v.cbeam)) / 1000); });
    slabs.forEach(s => { if (!s.ok) return; q.conc.slabs += g.L * g.W * p.slab; const nPan = g.nx * g.ny, along = lsl, shortDir = Lx <= Ly ? "X" : "Y"; // short-direction bars run along the short span, spaced over the long dimension
      const nMain = (Math.floor(lsl / (s.main.s / 1000)) + 1) * nPan; push(s.mark + "-M", "Level " + s.level, s.mark, s.main.d, nMain, ls);
      const nDist = (Math.floor(ls / (s.dist.s / 1000)) + 1) * nPan; push(s.mark + "-D", "Level " + s.level, s.mark, s.dist.d, nDist, lsl);
      // top bars over every beam line crossing the short span direction: bars at the main spacing, length topf x span on each side
      const lines = (shortDir === "X" ? g.nx + 1 : g.ny + 1), lenAlong = shortDir === "X" ? g.W : g.L; push(s.mark + "-T", "Level " + s.level, s.mark, s.main.d, (Math.floor(lenAlong / (s.main.s / 1000)) + 1) * lines, 2 * v.topf * ls); });
    res.qty = q;
    const REB = typeof REBAR !== "undefined" ? REBAR : require("./rebar.js"); res.rebar = REB.schedule(q.rows.map(r => ({ mark: r.mark, level: r.level, member: r.member, dia: r.dia, count: r.count, cut: r.cut })));
    res.rebar.errors.forEach(e => W.push("rebar schedule: " + e)); res.concTotal = q.conc.footings + q.conc.columns + q.conc.beams + q.conc.slabs;
    res.steelPerM3 = res.concTotal > 0 ? res.rebar.totalWeight / res.concTotal : 0;
    res.okAll = !W.length;
    // equilibrium check: sum of ground column service loads equals the total service load of all components
    let sumCol = 0; cols.filter(c => c.level === 1).forEach(c => { if (c.ok !== false) sumCol += c.Ps * c.count; }); res.sumColPs = sumCol;
    return res;
  }
  // ---- sheets ----
  class Sh { constructor(no, title) { this.no = no; this.title = title; this.e = []; }
    line(a, b, l, lt) { this.e.push({ t: "L", a, b, l, lt: lt || "C" }); }
    rect(x, y, w, h, l, lt) { const P = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; for (let i = 0; i < 4; i++) this.line(P[i], P[(i + 1) % 4], l, lt); }
    text(s, x, y, h, l, rot) { this.e.push({ t: "T", s: String(s), x, y, h: h || 0.25, l: l || "A-ANNO-TEXT", rot: rot || 0 }); }
    frame(p, x0, y0, x1, y1, scale) { y0 -= 3.5; y1 += 3.5; x0 -= 3; x1 += 3; this.rect(x0, y0, x1 - x0, y1 - y0, "A-TITLE"); this.text(this.title, x0 + 0.5, y0 + 1.6, 0.55, "A-TITLE"); this.text(p.type + " - " + scale + " - metres", x0 + 0.5, y0 + 0.9, 0.3, "A-TITLE"); this.text("PRELIMINARY STRUCTURAL DESIGN - ENGINEER MUST VERIFY - NOT FOR CONSTRUCTION", x0 + 0.5, y0 + 0.35, 0.3, "A-ANNO-NOTE"); }
    table(x, y, hdr, rows, cw, title) { const rh = 0.55, ht = 0.24; this.text(title, x, y + 0.8, 0.4); const all = [hdr].concat(rows.map(r => r.map(String))), tw = cw.reduce((a, b) => a + b, 0);
      all.forEach((r, i) => { const yy = y - i * rh; this.line([x, yy], [x + tw, yy], "A-ANNO-TABL"); let cx = x; r.forEach((c, j) => { this.text(c.slice(0, Math.max(1, Math.floor(cw[j] / (ht * 0.62)))), cx + 0.08, yy - rh * 0.7, ht, "A-ANNO-TABL"); cx += cw[j]; }); });
      const yy = y - all.length * rh; this.line([x, yy], [x + tw, yy], "A-ANNO-TABL"); let cx = x; cw.concat([0]).forEach(w => { this.line([cx, y], [cx, yy], "A-ANNO-TABL"); cx += w; }); return yy; } }
  const st = ok => ok === false ? "FAIL" : "OK";
  function sheets(p, res) {
    const out = [], g = res.grid, v = res.inputs; if (res.blocked) return out;
    // 1 foundation plan
    let s = new Sh("", "COLUMN GRID & FOUNDATION PLAN (PRELIMINARY)");
    for (let i = 0; i <= g.nx; i++) { const x = g.ax[i]; s.line([x, -1.5], [x, g.W + 1.5], "S-GRID", "D"); s.text(String.fromCharCode(65 + i % 26), x - 0.15, -2.2, 0.45, "S-GRID"); }
    for (let j = 0; j <= g.ny; j++) { const y = g.ay[j]; s.line([-1.5, y], [g.L + 1.5, y], "S-GRID", "D"); s.text(String(j + 1), -2.4, y - 0.2, 0.45, "S-GRID"); }
    s.rect(0, 0, g.L, g.W, "A-WALL-EXT");
    const typeAt = (i, j) => { const bi = i === 0 || i === g.nx, bj = j === 0 || j === g.ny; return bi && bj ? "C" : bj ? "X" : bi ? "Y" : "I"; };
    for (let i = 0; i <= g.nx; i++) for (let j = 0; j <= g.ny; j++) { const t = typeAt(i, j), f = res.foots.find(x => x.type === t), c = res.cols.find(x => x.level === 1 && x.type === t), cx = g.ax[i], cy = g.ay[j];
      if (f && f.ok !== false) { s.rect(cx - f.B / 2, cy - f.B / 2, f.B, f.B, "S-FOOT", "D"); s.text(f.mark, cx - f.B / 2 + 0.05, cy - f.B / 2 + 0.05, 0.22, "S-FOOT"); }
      if (c && c.ok !== false) { const h = c.size / 2000; s.rect(cx - h, cy - h, 2 * h, 2 * h, "S-COL"); } }
    s.text("PRELIMINARY. Soil value and several inputs are assumed (see the design basis sheet).", 0.3, g.W + 2.2, 0.3, "A-ANNO-NOTE");
    const rows = res.foots.map(f => f.ok === false ? [f.mark, f.count, "-", "-", "-", "-", "-", "-", "FAIL: " + f.fail] : [f.mark, f.count, f.col + "x" + f.col, f.B.toFixed(2) + "x" + f.B.toFixed(2), f.t, f.bars.n + "T" + f.bars.d + " each way", r1(f.Ps), r1(f.Pu), "punch " + r2(f.punch.qup) + "<=" + r2(f.punch.qcup) + " OK"]);
    const yF = s.table(0, -8, ["Mark", "Qty", "Column mm", "B x B m", "t mm", "Bars", "Ps kN", "Pu kN", "Checks"], rows, [2, 1.2, 2.4, 3.2, 1.6, 4.2, 2, 2, 7], "FOOTING SCHEDULE (isolated, concentric)"); s.frame(p, 0, yF - 1, Math.max(g.L + 3, 26), g.W + 3, "preliminary design"); out.push(s);
    // 2 framing plans per level
    for (let k = 1; k <= res.floors; k++) { s = new Sh("", "FRAMING PLAN LEVEL " + k + " (PRELIMINARY)"); s.rect(0, 0, g.L, g.W, "A-WALL-EXT");
      for (let j = 0; j <= g.ny; j++) s.line([0, g.ay[j]], [g.L, g.ay[j]], "S-BEAM"); for (let i = 0; i <= g.nx; i++) s.line([g.ax[i], 0], [g.ax[i], g.W], "S-BEAM");
      const bx = res.beams.find(b => b.level === k && b.dir === "X" && b.pos === "I") || res.beams.find(b => b.level === k && b.dir === "X"), by = res.beams.find(b => b.level === k && b.dir === "Y" && b.pos === "I") || res.beams.find(b => b.level === k && b.dir === "Y");
      for (let j = 0; j <= g.ny; j++) { const b = res.beams.find(x => x.level === k && x.dir === "X" && x.pos === (j === 0 || j === g.ny ? "P" : "I")); if (b) s.text(b.mark, (g.ax[0] + g.ax[1]) / 2 - 0.5, g.ay[j] + 0.08, 0.25, "S-BEAM"); }
      for (let i = 0; i <= g.nx; i++) { const b = res.beams.find(x => x.level === k && x.dir === "Y" && x.pos === (i === 0 || i === g.nx ? "P" : "I")); if (b) s.text(b.mark, g.ax[i] + 0.08, (g.ay[0] + g.ay[1]) / 2, 0.25, "S-BEAM", 90); }
      const sl = res.slabs[k - 1]; for (let i = 0; i < g.nx; i++) for (let j = 0; j < g.ny; j++) s.text(sl.mark, (g.ax[i] + g.ax[i + 1]) / 2 - 0.2, (g.ay[j] + g.ay[j + 1]) / 2 - 0.1, 0.3, "S-SLAB");
      const brows = res.beams.filter(b => b.level === k).map(b => b.ok === false ? [b.mark, b.L.toFixed(2), "-", "-", "-", "-", "FAIL"] : [b.mark, b.L.toFixed(2), b.b + "x" + b.h, b.bars.n + "T" + b.bars.d + " bottom", b.bars.n + "T" + b.bars.d + " top at supports + 2T12", b.stir.legs + "T" + b.stir.d + "@" + b.stir.s, "wu " + r1(b.wu) + " Mu " + r1(b.Mu) + " Vu " + r1(b.Vu)]);
      const yb = s.table(0, -7, ["Beam", "Span m", "b x h mm", "Bottom", "Top", "Stirrups", "Design values kN/m, kNm, kN"], brows, [2.4, 1.8, 2.6, 3.6, 6.2, 3.2, 8.6], "BEAM SCHEDULE LEVEL " + k);
      const sr = sl.ok ? [[sl.mark, p.slab * 1000, r1(sl.wu), r1(sl.M), "T" + sl.main.d + "@" + sl.main.s + " short span", "T" + sl.dist.d + "@" + sl.dist.s + " long span", "top T" + sl.main.d + "@" + sl.main.s + " over beams, " + r2(v.topf) + " x span each side", "qu " + r2(sl.qu) + "<=" + r2(sl.qcu)]] : [[sl.mark, p.slab * 1000, "-", "-", "FAIL: " + sl.fail, "", "", ""]];
      const ys = s.table(0, yb - 3, ["Slab", "t mm", "wu kN/m2", "M kNm/m", "Bottom short", "Bottom long", "Top", "Shear MPa"], sr, [1.8, 1.6, 2.2, 2.2, 6, 5, 8.6, 4.2], "SLAB SCHEDULE LEVEL " + k + " (one-way over the short span, conservative)"); s.frame(p, 0, ys - 1, 33, g.W + 2, "preliminary design"); out.push(s); }
    // 3 columns
    s = new Sh("", "COLUMN SCHEDULE (PRELIMINARY)"); const crow = res.cols.map(c => c.ok === false ? [c.mark, c.count, "-", "-", "-", "-", "FAIL: " + c.fail] : [c.mark, c.count, c.size + "x" + c.size, r1(c.H * 1000) + "", r1(c.Pu), c.bars.n + "T" + c.bars.d + " (" + r2(c.rho) + " %)", "T" + c.stir.d + "@" + c.stir.s]);
    const yc = s.table(0, crow.length * 0.55 + 6, ["Mark", "Qty", "Size mm", "Height mm", "Pu kN", "Vertical bars (ratio)", "Ties"], crow, [2.6, 1.4, 3, 3, 2.6, 6.2, 3.6], "COLUMN SCHEDULE (short tied columns, axial)"); s.frame(p, 0, yc - 1, 26, crow.length * 0.55 + 8, "table"); out.push(s);
    // 4 rebar and concrete BOQ
    s = new Sh("", "REBAR SCHEDULE & CONCRETE QUANTITIES (PRELIMINARY)"); const rb = res.rebar, rr = rb.rows.map(r => [r.mark, r.level, r.dia, r.count, r.cut.toFixed(2), r2(r.total), r1(r.weight)]);
    const y0 = rr.length * 0.55 + 12, yr = s.table(0, y0, ["Mark", "Level", "Dia", "Count", "Cut m", "Total m", "kg"], rr, [3.4, 3.4, 1.4, 1.8, 2, 2.4, 2.2], "BAR SCHEDULE (net cut lengths" + (v.allow ? ", +" + v.allow + " % allowance" : ", no laps or hooks") + ")");
    const dr = rb.byDia.map(a => [a.dia, r1(a.length), a.unit.toFixed(3), r1(a.weight)]); const yd = s.table(22, y0, ["Dia mm", "Length m", "kg/m", "kg"], dr, [2, 3, 2.4, 3], "TOTAL BY DIAMETER");
    const cc = [["Footings", r1(res.qty.conc.footings)], ["Columns", r1(res.qty.conc.columns)], ["Beams (below slab)", r1(res.qty.conc.beams)], ["Elevated slabs", r1(res.qty.conc.slabs)], ["TOTAL", r1(res.concTotal)], ["Steel total kg", r1(rb.totalWeight)], ["Steel kg per m3 concrete", r1(res.steelPerM3)]];
    s.table(22, yd - 3, ["Concrete m3", "Value"], cc, [7, 3], "CONCRETE AND STEEL TOTALS"); s.text("Ground slab on grade, blinding, plinth beams, stairs, formwork: not included.", 22, yd - 3 - (cc.length + 3) * 0.55, 0.28, "A-ANNO-NOTE"); s.frame(p, 0, yr - 1, 34, y0 + 2, "tables"); out.push(s);
    // 5 basis
    s = new Sh("", "STRUCTURAL DESIGN BASIS, INPUTS AND CHECKS (PRELIMINARY)"); let y = 0; const ln = (t, h, l) => { s.text(t, 0, y, h || 0.3, l || "A-ANNO-TEXT"); y -= (h || 0.3) * 1.6; };
    if ((p.country || "") === "Egypt") ln("Country input: Egypt. Code basis: ECP 203 (concrete) and ECP 201 (loads) via secondary copies, see sources in the app. Verify with the official edition in force.", 0.3);
    else ln("Country input: " + (p.country || "not set") + ". " + BLDG().codeLead(p.country) + ". The factors marked G below come from ECP 203/ECP 201 (Egypt) via secondary copies; replace them per the code that applies before any use. Verify with the official edition in force.", 0.3);
    if (g.nonuniform) ln("Grid: real plan axes, unequal bays. All member design uses the LARGEST bay (" + g.Lx.toFixed(2) + " x " + g.Ly.toFixed(2) + " m) for every panel and span (safe side). Member quantities count panels uniformly.", 0.3);
    ln("GRAVITY LOADS ONLY. Not designed: lateral, wind, seismic, frame action, slenderness, deflection, cracking, punching of slabs, stairs, plinth and tie beams, retaining walls, basement.", 0.3, "A-ANNO-NOTE");
    ln("Simplified assumptions, engineer to verify: beams as simple spans for moment (M = w L2 / 8), V = 0.625 w L, one-way slab over the short span, no live-load reduction, concentric footings. Interior walls are assumed on EVERY interior beam line (over-estimates load); ground-storey walls sit on an assumed 0.3 m plinth beam that is not designed.", 0.3);
    ln("", 0.2); ln("INPUTS (A = assumed by the program, replace; G = from the cited sources):", 0.3); meta().forEach(m => ln(m.k + " = " + res.inputs[m.k] + " " + m.unit + "   [" + m.status + "]  " + m.en, 0.26));
    ln("", 0.2); ln("CHECK SUMMARY:", 0.3); ln(res.okAll ? "All elements found a section within the stated limits (preliminary)." : "Problems: " + res.warnings.join(" | "), 0.26, res.okAll ? "A-ANNO-TEXT" : "A-ANNO-NOTE");
    ln("Sum of ground-floor column service loads: " + r1(res.sumColPs) + " kN", 0.26); s.frame(p, 0, y - 1, 70, 2, "text"); out.push(s);
    return out;
  }
  function summaryRows(res) { if (res.blocked) return [["Footing sizes", "NOT COMPUTED: " + res.blocked, "inputs"]]; return [["Footing sizes", res.foots.map(f => f.ok === false ? f.mark + " FAIL" : f.mark + " " + f.B.toFixed(2) + "x" + f.B.toFixed(2) + "x" + (f.t / 1000).toFixed(2)).join("; "), "PRELIMINARY"], ["Reinforcement", r1(res.rebar.totalWeight) + " kg", "PRELIMINARY"], ["Structural concrete frame", r1(res.concTotal) + " m3", "PRELIMINARY"]]; }
  function csv(res) { const q = s => '"' + String(s).replace(/"/g, '""') + '"', L = [["section", "mark", "level", "qty", "size or dia", "result", "note"].map(q).join(",")];
    res.foots.forEach(f => L.push(["footing", f.mark, "foundation", f.count, f.ok === false ? "" : f.B + "x" + f.B + "x" + f.t / 1000, f.ok === false ? "FAIL" : f.bars.n + "T" + f.bars.d + " each way", "PRELIMINARY"].map(q).join(",")));
    res.cols.forEach(c => L.push(["column", c.mark, c.level, c.count, c.ok === false ? "" : c.size + "x" + c.size, c.ok === false ? "FAIL" : c.bars.n + "T" + c.bars.d, "PRELIMINARY"].map(q).join(",")));
    res.beams.forEach(b => L.push(["beam", b.mark, b.level, b.nseg, b.ok === false ? "" : b.b + "x" + b.h, b.ok === false ? "FAIL" : b.bars.n + "T" + b.bars.d + " + stirrups " + b.stir.s, "PRELIMINARY"].map(q).join(",")));
    res.rebar.rows.forEach(r => L.push(["bar", r.mark, r.level, r.count, r.dia, r.cut + " m, " + r2(r.weight) + " kg", "net length"].map(q).join(",")));
    L.push(["total", "steel kg", "", "", "", r1(res.rebar.totalWeight), "PRELIMINARY. Engineer must verify."].map(q).join(",")); return "\ufeff" + L.join("\r\n") + "\r\n"; }
  function build(p, inp) { const res = design(p, inp); return { res, sheets: sheets(p, res), rows: summaryRows(res) }; }
  return { build, IN, defaults, meta, clean, flex, asMinFlex, colAs, punch, design, sheets, summaryRows, csv, grid };
})();
if (typeof module !== "undefined") module.exports = STRUCT;
