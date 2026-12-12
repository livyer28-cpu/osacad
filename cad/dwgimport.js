// DWG import (read only): maps a decoded DWG database into a CAD.Doc. DXF is the only save format.
// Input: db as produced by the DWG decoder (entities, tables, header). Pure function, no I/O.
const DWGIMPORT = (function () {
  const getC = () => (typeof CAD !== "undefined" ? CAD : require("./cadcore.js"));
  const DEG = 180 / Math.PI, LIM = 1e9;
  const UNITS = { 0: "not stated", 1: "inches", 2: "feet", 3: "miles", 4: "millimetres", 5: "centimetres", 6: "metres", 7: "kilometres", 8: "microinches", 9: "mils", 10: "yards", 11: "angstroms", 12: "nanometres", 13: "microns", 14: "decimetres", 15: "decametres", 16: "hectometres", 17: "gigametres", 18: "astronomical units", 19: "light years", 20: "parsecs" };
  const ERRN = [[1, "wrong CRC"], [2, "not yet supported feature"], [4, "unhandled object class"], [8, "invalid object type"], [16, "invalid handle"], [32, "invalid extended data"], [64, "value out of bounds"], [128, "classes not found"], [256, "section not found"], [512, "page not found"], [1024, "internal error"], [2048, "invalid DWG"], [4096, "I/O error"], [8192, "out of memory"]];
  const FATAL = 128 | 256 | 512 | 1024 | 2048 | 4096 | 8192;
  const fin = v => typeof v === "number" && isFinite(v) && Math.abs(v) <= LIM;
  const pt = p => p && typeof p === "object" && fin(p.x) && fin(p.y) && (p.z == null || fin(p.z));
  const errNames = c => ERRN.filter(([b]) => c & b).map(([b, n]) => n + " (" + b + ")");
  function isHeader(b) { // b: Uint8Array of the file start
    if (!b || b.length < 6) return false; let s = ""; for (let i = 0; i < 6; i++) s += String.fromCharCode(b[i]);
    return /^AC10(1[2-9]|2[0-9]|3[0-9])$/.test(s) ? s : false; }
  // Cubic interpolating spline through fit points with unit end tangents, chord-length parameters, knots = [0,0,0,0, t1..t(n-2), L,L,L,L].
  // This is the construction found in AutoCAD-written DXF files for fit-point splines (verified numerically against the control points in public sample DXFs, see test_dwgimport.js).
  function splineFit(Q, D0, D1) {
    const n = Q.length, m = n + 2, t = [0]; for (let i = 1; i < n; i++) { const d = Math.hypot(Q[i][0] - Q[i - 1][0], Q[i][1] - Q[i - 1][1]); if (!(d > 1e-9)) return null; t.push(t[i - 1] + d); }
    const L = t[n - 1], K = [0, 0, 0, 0]; for (let i = 1; i <= n - 2; i++) K.push(t[i]); K.push(L, L, L, L);
    const basis = (u) => { let sp = 3; while (sp < m - 1 && u >= K[sp + 1]) sp++; const N = [1], le = [], ri = []; for (let j = 1; j <= 3; j++) { le[j] = u - K[sp + 1 - j]; ri[j] = K[sp + j] - u; let sv = 0; const nn = []; for (let r = 0; r < j; r++) { const tmp = N[r] / (ri[r + 1] + le[j - r]); nn[r] = sv + ri[r + 1] * tmp; sv = le[j - r] * tmp; } nn[j] = sv; for (let r = 0; r <= j; r++) N[r] = nn[r]; } const row = new Array(m).fill(0); for (let r = 0; r <= 3; r++) row[sp - 3 + r] = N[r]; return row; };
    const A = [], B = []; const e = (j) => { const r = new Array(m).fill(0); r[j] = 1; return r; };
    A.push(e(0)); B.push([Q[0][0], Q[0][1]]);
    { const r = new Array(m).fill(0); r[1] = 1; r[0] = -1; A.push(r); B.push([D0[0] * K[4] / 3, D0[1] * K[4] / 3]); }
    for (let i = 1; i <= n - 2; i++) { A.push(basis(t[i])); B.push([Q[i][0], Q[i][1]]); }
    { const r = new Array(m).fill(0); r[m - 1] = 1; r[m - 2] = -1; A.push(r); B.push([D1[0] * (L - K[m - 1]) / 3, D1[1] * (L - K[m - 1]) / 3]); }
    A.push(e(m - 1)); B.push([Q[n - 1][0], Q[n - 1][1]]);
    for (let c = 0; c < m; c++) { let pv = c; for (let r = c + 1; r < m; r++) if (Math.abs(A[r][c]) > Math.abs(A[pv][c])) pv = r; if (Math.abs(A[pv][c]) < 1e-12) return null; [A[c], A[pv]] = [A[pv], A[c]]; [B[c], B[pv]] = [B[pv], B[c]];
      for (let r = c + 1; r < m; r++) { const f = A[r][c] / A[c][c]; if (f) { for (let k = c; k < m; k++) A[r][k] -= f * A[c][k]; B[r][0] -= f * B[c][0]; B[r][1] -= f * B[c][1]; } } }
    const X = new Array(m); for (let r = m - 1; r >= 0; r--) { let a = B[r][0], b = B[r][1]; for (let k = r + 1; k < m; k++) { a -= A[r][k] * X[k][0]; b -= A[r][k] * X[k][1]; } X[r] = [a / A[r][r], b / A[r][r]]; }
    if (!X.every(q => fin(q[0]) && fin(q[1]))) return null; return { knots: K, ctrl: X };
  }
  // Exact (no tolerance) simple-polygon test for the HATCH boundary: no two non-adjacent edges touch or cross, no edge doubles back on its neighbour.
  function simplePoly(P) { const n = P.length, ori = (a, b, c) => (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const inBox = (a, b, c) => Math.min(a[0], b[0]) <= c[0] && c[0] <= Math.max(a[0], b[0]) && Math.min(a[1], b[1]) <= c[1] && c[1] <= Math.max(a[1], b[1]);
    const hit = (a, b, c, d) => { const o1 = ori(a, b, c), o2 = ori(a, b, d), o3 = ori(c, d, a), o4 = ori(c, d, b); if (((o1 > 0 && o2 < 0) || (o1 < 0 && o2 > 0)) && ((o3 > 0 && o4 < 0) || (o3 < 0 && o4 > 0))) return true; return (o1 === 0 && inBox(a, b, c)) || (o2 === 0 && inBox(a, b, d)) || (o3 === 0 && inBox(c, d, a)) || (o4 === 0 && inBox(c, d, b)); };
    for (let i = 0; i < n; i++) { const a = P[i], b = P[(i + 1) % n], c = P[(i + 2) % n]; if (ori(a, b, c) === 0 && (a[0] - b[0]) * (c[0] - b[0]) + (a[1] - b[1]) * (c[1] - b[1]) > 0) return false; }
    for (let i = 0; i < n; i++) for (let j = i + 2; j < n; j++) { if (i === 0 && j === n - 1) continue; if (hit(P[i], P[(i + 1) % n], P[j], P[(j + 1) % n])) return false; }
    return true; }
  const fnum = v => { let s = String(v); if (/e/i.test(s)) s = v.toFixed(15); return s; };
  // DIMSTYLE variables carried (DXF group codes cross-checked against ezdxf in test_dimension.js). Anything the decoder exposes that is not listed here is reported as not carried.
  const DS_NUM = { DIMSCALE: 40, DIMASZ: 41, DIMEXO: 42, DIMDLI: 43, DIMEXE: 44, DIMRND: 45, DIMDLE: 46, DIMTP: 47, DIMTM: 48, DIMFXL: 49, DIMJOGANG: 50, DIMTXT: 140, DIMCEN: 141, DIMTSZ: 142, DIMALTF: 143, DIMLFAC: 144, DIMTVP: 145, DIMTFAC: 146, DIMGAP: 147, DIMALTRND: 148 };
  const DS_INT = { DIMTFILL: 69, DIMTOL: 71, DIMLIM: 72, DIMTIH: 73, DIMTOH: 74, DIMSE1: 75, DIMSE2: 76, DIMTAD: 77, DIMZIN: 78, DIMAZIN: 79, DIMARCSYM: 90, DIMALT: 170, DIMALTD: 171, DIMTOFL: 172, DIMSAH: 173, DIMTIX: 174, DIMSOXD: 175, DIMADEC: 179, DIMDEC: 271, DIMTDEC: 272, DIMALTU: 273, DIMALTTD: 274, DIMAUNIT: 275, DIMFRAC: 276, DIMLUNIT: 277, DIMTMOVE: 279, DIMJUST: 280, DIMSD1: 281, DIMSD2: 282, DIMTOLJ: 283, DIMTZIN: 284, DIMALTZ: 285, DIMALTTZ: 286, DIMUPT: 288, DIMATFIT: 289, DIMFXLON: 290 };
  const DS_CLR = { DIMTFILLCLR: 70, DIMCLRD: 176, DIMCLRE: 177, DIMCLRT: 178 };
  const DS_STR = { DIMPOST: 3, DIMAPOST: 4 };
  const DS_SKIP = new Set(["handle", "ownerHandle", "name", "DIMBLK", "DIMBLK1", "DIMBLK2", "DIMFIT", "DIMUNIT", "DIMTXSTY", "DIMDSEP"]);
  // Builds the DXF DIMSTYLE table record (without handle). Returns { P, notCarried:[names], textStyleOk }.
  function dimstylePairs(ds, styleName) {
    const P = [[100, "AcDbSymbolTableRecord"], [100, "AcDbDimStyleTableRecord"], [2, ds.name], [70, 0]], nc = [];
    for (const k in DS_STR) if (typeof ds[k] === "string" && ds[k] !== "") P.push([DS_STR[k], ds[k]]);
    for (const k in DS_NUM) if (ds[k] != null) { if (!fin(ds[k])) return { bad: "bad number in " + k }; const v = k === "DIMJOGANG" ? ds[k] * DEG : ds[k]; P.push([DS_NUM[k], fnum(v)]); }
    for (const k in DS_INT) if (ds[k] != null) { if (!Number.isInteger(ds[k])) return { bad: "bad integer in " + k }; P.push([DS_INT[k], ds[k]]); }
    for (const k in DS_CLR) if (ds[k] != null) { const c = ds[k]; if (!c || typeof c !== "object" || !Number.isInteger(c.index) || c.index < 0 || c.index > 256 || (c.flag | 0) !== 0) { nc.push(k + " (not a plain colour index)"); continue; } P.push([DS_CLR[k], c.index]); }
    if (typeof ds.DIMDSEP === "string" && ds.DIMDSEP.length === 1) P.push([278, ds.DIMDSEP.charCodeAt(0)]);
    ["DIMBLK", "DIMBLK1", "DIMBLK2"].forEach(k => { if (ds[k]) nc.push(k + " (custom arrowhead block " + ds[k] + ")"); });
    Object.keys(ds).forEach(k => { if (!(k in DS_NUM) && !(k in DS_INT) && !(k in DS_CLR) && !(k in DS_STR) && !DS_SKIP.has(k)) nc.push(k); });
    return { P, notCarried: nc };
  }
  // MTEXT (model space or inside a dimension block) as raw DXF pairs. A tilted drawing plane is kept with the record (extrusion written), not dropped. Returns { why } or { P, ly, tilted }.
  function mtextPairs(s, rawH, inDim) {
    const d = s.direction; let tilt = null; { const x = s.extrusionDirection; if (x && !(x.x === 0 && x.y === 0 && x.z === 0) && !(Math.abs(x.x) < 1e-9 && Math.abs(x.y) < 1e-9 && Math.abs(x.z - 1) < 1e-9)) { if (![x.x, x.y, x.z].every(fin) || Math.abs(Math.hypot(x.x, x.y, x.z) - 1) > 1e-6) return { why: "unusual extrusion vector" }; tilt = [x.x, x.y, x.z]; } }
    if (!pt(s.insertionPoint) || !(fin(s.textHeight) && s.textHeight > 0) || typeof s.text !== "string" || !fin(s.rectWidth) || !fin(s.lineSpacing)) return { why: "bad coordinates, height or text" };
    if (s.text.length > 250) return { why: "text longer than 250 characters" };
    if (!d || !fin(d.x) || !fin(d.y) || (d.z || 0) !== 0) return { why: "rotated text direction" };
    const dl = Math.hypot(d.x, d.y); if (Math.abs(dl - 1) > 1e-9) return { why: "text direction is not a unit vector" };
    const flat = d.x === 1 && d.y === 0;
    if (s.rotation) { if (!fin(s.rotation)) return { why: "rotated text direction" }; const a = Math.atan2(d.y, d.x), r = s.rotation; const df = Math.abs(((a - r) % (2 * Math.PI) + 3 * Math.PI) % (2 * Math.PI) - Math.PI); if (df > 1e-6) return { why: "text rotation and direction disagree" }; }
    if (s.backgroundFill || s.columnType) return { why: "background fill or columns" };
    if (!Number.isInteger(s.attachmentPoint) || s.attachmentPoint < 1 || s.attachmentPoint > 9 || !Number.isInteger(s.drawingDirection) || !Number.isInteger(s.lineSpacingStyle)) return { why: "unusual attachment or spacing values" };
    const ly = s.layer || "0"; const P = [[0, "MTEXT"]]; rawH(s, P);
    P.push([100, "AcDbEntity"], [8, ly], [100, "AcDbMText"], [10, fnum(s.insertionPoint.x)], [20, fnum(s.insertionPoint.y)], [30, "0.0"], [40, fnum(s.textHeight)], [41, fnum(s.rectWidth)], [71, s.attachmentPoint], [72, s.drawingDirection], [1, s.text], [73, s.lineSpacingStyle], [44, fnum(s.lineSpacing)]);
    if (!flat) P.push([11, fnum(d.x)], [21, fnum(d.y)], [31, "0.0"]);
    if (tilt) P.push([210, fnum(tilt[0])], [220, fnum(tilt[1])], [230, fnum(tilt[2])]);
    return { P, ly, tilted: !!tilt };
  }
  // Tilted INSERT as raw DXF pairs: block, plane and transform preserved, not drawn. Returns { why } or { P, ly }.
  function insertPairs(s, rawH) {
    if (Array.isArray(s.attribs) && s.attribs.length) return { why: "attributes on a tilted insert" };
    const nm = String(s.name || ""); if (!nm) return { why: "bad block name" };
    const ip = s.insertionPoint; if (!pt(ip) || !fin(ip.z || 0)) return { why: "bad coordinates" };
    const xs = s.xScale, ys = s.yScale, zs = s.zScale, rot = s.rotation == null ? 0 : s.rotation;
    if (![xs, ys, zs].every(fin) || !fin(rot)) return { why: "bad numbers" };
    const x = s.extrusionDirection; if (!x || ![x.x, x.y, x.z].every(fin) || Math.abs(Math.hypot(x.x, x.y, x.z) - 1) > 1e-6) return { why: "unusual extrusion vector" };
    const ly = s.layer || "0"; const P = [[0, "INSERT"]]; rawH(s, P);
    P.push([100, "AcDbEntity"], [8, ly], [100, "AcDbBlockReference"], [2, nm], [10, fnum(ip.x)], [20, fnum(ip.y)], [30, fnum(ip.z || 0)], [41, fnum(xs)], [42, fnum(ys)], [43, fnum(zs)]);
    if (rot) P.push([50, fnum(rot * DEG)]);
    P.push([210, fnum(x.x)], [220, fnum(x.y)], [230, fnum(x.z)]);
    return { P, ly };
  }
  // B-spline given by control points and knots (no fit points). Only non-rational, non-weighted, non-periodic ones, and only when the native structure confirmed that.
  function ctrlSplinePairs(s, rawH) {
    const ns = s.nativeSpline; if (!ns) return { why: "rational or periodic state not available from the decoder" };
    if (ns.rational || ns.weighted) return { why: "rational (weighted) spline" }; if (ns.periodic) return { why: "periodic spline" };
    const C = s.controlPoints, K = s.knots, dg = s.degree; if (!Number.isInteger(dg) || dg < 1 || dg > 9) return { why: "degree not 1 to 9" };
    if (!Array.isArray(C) || !Array.isArray(K) || C.length !== (s.numberOfControlPoints | 0) || K.length !== (s.numberOfKnots | 0)) return { why: "control points or knots missing or unreadable" };
    if (C.length < dg + 1 || C.length > 20000 || K.length !== C.length + dg + 1) return { why: "knot count does not fit degree and control point count" };
    if (!C.every(q => pt(q) && !q.z) || !K.every(fin)) return { why: "bad or non-planar data" }; for (let i = 1; i < K.length; i++) if (K[i] < K[i - 1]) return { why: "knots not non-decreasing" }; if (!(K[K.length - 1] > K[0])) return { why: "knot range is empty" };
    const x = s.extrusionDirection; if (x && !(Math.abs(x.x || 0) < 1e-9 && Math.abs(x.y || 0) < 1e-9 && Math.abs((x.z == null ? 1 : x.z) - 1) < 1e-9)) return { why: "tilted drawing plane (extrusion not 0,0,1)" };
    const ly = s.layer || "0"; const P = [[0, "SPLINE"]]; rawH(s, P);
    P.push([100, "AcDbEntity"], [8, ly], [100, "AcDbSpline"], [210, "0.0"], [220, "0.0"], [230, "1.0"], [70, 8 | (ns.closed ? 1 : 0)], [71, dg], [72, K.length], [73, C.length], [74, 0], [42, fnum(fin(s.knotTolerance) ? s.knotTolerance : 1e-7)], [43, fnum(fin(s.controlTolerance) ? s.controlTolerance : 1e-7)]);
    K.forEach(k => P.push([40, fnum(k)])); C.forEach(c => P.push([10, fnum(c.x)], [20, fnum(c.y)], [30, "0.0"]));
    return { P, ly }; }
  // Exact affine map of a block's plain geometry (non-uniform scale, rotation, mirror by extrusion -1), for LINE, straight PLINE, HATCH and CIRCLE (becomes an ELLIPSE). Anything else: { why }.
  function affineExpand(d, sx, sy, rot, mx, ix, iy, insLayer) {
    if (!d || !Array.isArray(d.ents) || !d.ents.length) return { why: "empty block" }; if (d.raw && d.raw.length) return { why: "the block holds " + d.raw[0].type + " (a raw record), which is not expanded here" };
    const c = Math.cos(rot), sn = Math.sin(rot), bx = d.base[0], by = d.base[1];
    // world = Mx * (ins + R * S * (p - base)); A = Mx*R*S
    const A = [[mx * c * sx, mx * -sn * sy], [sn * sx, c * sy]], T = [mx * ix, iy];
    const f = p => { const u = p[0] - bx, v = p[1] - by; return [A[0][0] * u + A[0][1] * v + T[0], A[1][0] * u + A[1][1] * v + T[1]]; };
    const out = [];
    for (const e of d.ents) { const lay = (e.layer === "0" || !e.layer) ? insLayer : e.layer; let n;
      if (e.t === "LINE") n = { t: "LINE", a: f(e.a), b: f(e.b) };
      else if (e.t === "PLINE") { if (e.bul && e.bul.some(b => Math.abs(b) > 1e-12)) return { why: "the block holds a polyline with arc segments" }; n = { t: "PLINE", pts: e.pts.map(f), closed: !!e.closed }; }
      else if (e.t === "HATCH") n = { t: "HATCH", pts: e.pts.map(f) };
      else if (e.t === "CIRCLE") { const a = A[0][0], b = A[0][1], cc = A[1][0], dd = A[1][1], E = (a + dd) / 2, F = (a - dd) / 2, G = (cc + b) / 2, H = (cc - b) / 2, Q = Math.hypot(E, H), R = Math.hypot(F, G), s1 = Q + R, s2 = Math.abs(Q - R);
        if (!(s1 > 0) || !(s2 > 1e-9 * s1)) return { why: "a circle would become a degenerate ellipse" }; const ang = (Math.atan2(H, E) + Math.atan2(G, F)) / 2;
        n = { t: "ELLIPSE", c: f(e.c), m: [e.r * s1 * Math.cos(ang), e.r * s1 * Math.sin(ang)], ratio: s2 / s1, p0: 0, p1: 2 * Math.PI }; }
      else return { why: "the block holds " + e.t + ", which is not expanded here" };
      n.layer = lay; out.push(n); }
    return { ents: out }; }
  // Solid HATCH with several boundary paths (outer boundary plus islands), style "normal". Kept as raw DXF HATCH (polyline paths), drawn view-only. Returns { why } or { P, ly }.
  function hatchMultiPairs(s, rawH) {
    const bp = s.boundaryPaths; if (!Array.isArray(bp) || bp.length < 2) return { why: "boundary missing or unreadable" };
    if (bp.length > 500) return { why: "more than 500 boundary paths" };
    if (s.hatchStyle !== 0) return { why: "hatch style other than normal (islands)" };
    const x = s.extrusionDirection; if (x && !(Math.abs(x.x || 0) < 1e-9 && Math.abs(x.y || 0) < 1e-9 && Math.abs((x.z == null ? 1 : x.z) - 1) < 1e-9)) return { why: "tilted drawing plane (extrusion not 0,0,1)" };
    const paths = []; let nv = 0;
    for (const P0 of bp) { let vs = null;
      if (!P0 || typeof P0 !== "object") return { why: "boundary missing or unreadable" };
      if ((P0.boundaryPathTypeFlag | 0) & 2) { const v = P0.vertices; if (!Array.isArray(v) || v.length < 3 || !v.every(q => pt(q) && fin(q.bulge || 0))) return { why: "bad polyline boundary" }; if (!P0.isClosed) return { why: "boundary polyline is not closed" }; vs = v.map(q => [q.x, q.y, q.bulge || 0]); }
      else { const E = P0.edges; if (!Array.isArray(E) || E.length < 3 || (P0.numberOfEdges | 0) !== E.length) return { why: "boundary edges missing or unreadable" }; if (!E.every(q => q && q.type === 1)) return { why: "boundary has arc, ellipse or spline edges (only straight edges are carried)" }; if (!E.every(q => pt(q.start) && pt(q.end))) return { why: "bad coordinates" };
        const tol = 1e-9 * Math.max(1, ...E.map(q => Math.max(Math.abs(q.start.x), Math.abs(q.start.y), Math.abs(q.end.x), Math.abs(q.end.y)))); const same = (a, b) => Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol;
        if (!E.every((q, i) => same(q.end, E[(i + 1) % E.length].start))) return { why: "boundary edges do not form a closed chain in file order (not reordered)" }; vs = E.map(q => [q.start.x, q.start.y, 0]); }
      if (vs.length > 2000 || (nv += vs.length) > 100000) return { why: "boundary has too many vertices" };
      const flatp = vs.map(q => [q[0], q[1]]); if (!simplePoly(flatp)) return { why: "boundary crosses or touches itself" };
      let a2 = 0; flatp.forEach((p, i) => { const q = flatp[(i + 1) % flatp.length]; a2 += p[0] * q[1] - q[0] * p[1]; }); if (!(Math.abs(a2) > 1e-12)) return { why: "boundary has zero area" };
      paths.push({ vs, fl: ((P0.boundaryPathTypeFlag | 0) & (1 | 4 | 16)) | 2 }); }
    const ly = s.layer || "0"; const P = [[0, "HATCH"]]; rawH(s, P);
    P.push([100, "AcDbEntity"], [8, ly], [100, "AcDbHatch"], [10, "0.0"], [20, "0.0"], [30, "0.0"], [210, "0.0"], [220, "0.0"], [230, "1.0"], [2, "SOLID"], [70, 1], [71, 0], [91, paths.length]);
    paths.forEach(q => { const hb = q.vs.some(v => v[2] !== 0); P.push([92, q.fl], [72, hb ? 1 : 0], [73, 1], [93, q.vs.length]); q.vs.forEach(v => { P.push([10, fnum(v[0])], [20, fnum(v[1])]); if (hb) P.push([42, fnum(v[2])]); }); P.push([97, 0]); });
    P.push([75, 0], [76, 1], [47, "1.0"], [98, 0]);
    return { P, ly, n: paths.length };
  }
  // The decoder's JSON conversion drops SOLID elevation. Read it from the decoder's own SOLID structures (field "elevation") and attach it to the converted SOLIDs,
  // matched by their four exact corner coordinates. A SOLID whose corners match several structures with different elevations, or none, gets no elevation (never guessed).
  const DWG_TYPE_SOLID = 31;
  function attachSolidElevations(lib, data, db) {
    const out = { structures: 0, attached: 0, unmatched: 0, ambiguous: 0 }; const key = c => { if (!c || ![c.corner1, c.corner2, c.corner3, c.corner4].every(p => p && typeof p.x === "number" && typeof p.y === "number")) return null; return [c.corner1, c.corner2, c.corner3, c.corner4].map(p => p.x + "," + p.y).join("|"); };
    const ptrs = lib.dwg_getall_entity_by_type(data, DWG_TYPE_SOLID) || []; const map = new Map();
    for (const p of ptrs) { const c = {}; let bad = false; for (const f of ["corner1", "corner2", "corner3", "corner4"]) { const v = lib.dwg_dynapi_entity_value(p, f); if (!v || !v.success || !v.data) { bad = true; break; } c[f] = v.data; } const el = lib.dwg_dynapi_entity_value(p, "elevation"); if (bad || !el || !el.success || !fin(el.data)) continue; const k = key(c); if (!k) continue; out.structures++; if (!map.has(k)) map.set(k, new Set()); map.get(k).add(el.data); }
    const all = []; (db.entities || []).forEach(e => all.push(e)); ((db.tables && db.tables.BLOCK_RECORD && db.tables.BLOCK_RECORD.entries) || []).forEach(b => (b.entities || []).forEach(e => all.push(e)));
    all.forEach(e => { if (!e || e.type !== "SOLID") return; const k = key(e), st = k && map.get(k); if (!st) { out.unmatched++; return; } if (st.size !== 1) { out.ambiguous++; return; } e.elevation = [...st][0]; out.attached++; });
    return out; }
  // Native 2-line angular dimension structures hold the four line points and the vertex that the JSON conversion leaves out (it keeps only two of them under other names).
  // Matched to each JSON angular dimension by text point, measurement and the three points both sides share; a JSON dimension with no or several different matches gets nothing attached.
  const DWG_TYPE_DIMENSION_ANG2LN = 24;
  function attachAngularInfo(lib, data, db) {
    const out = { structures: 0, attached: 0, unmatched: 0, ambiguous: 0 }; const gp = (p, f) => { const v = lib.dwg_dynapi_entity_value(p, f); return v && v.success && v.data && fin(v.data.x) && fin(v.data.y) ? { x: v.data.x, y: v.data.y, z: fin(v.data.z) ? v.data.z : 0 } : null; };
    const gn = (p, f) => { const v = lib.dwg_dynapi_entity_value(p, f); return v && v.success && fin(v.data) ? v.data : null; };
    const near = (a, b) => a && b && Math.abs(a.x - b.x) <= 1e-9 * Math.max(1, Math.abs(a.x)) && Math.abs(a.y - b.y) <= 1e-9 * Math.max(1, Math.abs(a.y));
    const L = []; for (const p of (lib.dwg_getall_entity_by_type(data, DWG_TYPE_DIMENSION_ANG2LN) || [])) { const o = { a: gp(p, "xline1start_pt"), b: gp(p, "xline1end_pt"), c: gp(p, "xline2start_pt"), d: gp(p, "xline2end_pt"), v: gp(p, "def_pt"), t: gp(p, "text_midpt"), m: gn(p, "act_measurement") }; if (o.a && o.b && o.c && o.d && o.v && o.t && o.m != null) L.push(o); } out.structures = L.length;
    const all = []; (db.entities || []).forEach(e => all.push(e));
    all.forEach(e => { if (!e || e.type !== "DIMENSION" || e.subclassMarker !== "AcDb2LineAngularDimension") return; const M = L.filter(o => near(o.t, e.textPoint) && Math.abs(o.m - e.measurement) <= 1e-9 && near(o.a, e.subDefinitionPoint1) && near(o.c, e.subDefinitionPoint2) && near(o.d, e.definitionPoint));
      if (!M.length) { out.unmatched++; return; } if (M.some(o => !near(o.b, M[0].b) || !near(o.v, M[0].v))) { out.ambiguous++; return; } e.nativeAng = { p13: M[0].a, p14: M[0].b, p15: M[0].c, p16: M[0].d, p10: M[0].v }; out.attached++; });
    return out; }
  // Native SPLINE structures hold what the JSON conversion drops: rational, weighted, periodic, closed. Attached to converted splines that have control points,
  // matched by (degree, control point count, knot count, fit point count). A group of structures with that key that disagree gets nothing attached (never guessed).
  const DWG_TYPE_SPLINE = 36;
  function attachSplineInfo(lib, data, db) {
    const out = { structures: 0, attached: 0, unmatched: 0, ambiguous: 0 }; const gv = (p, f) => { const v = lib.dwg_dynapi_entity_value(p, f); return v && v.success && fin(v.data) ? v.data : null; };
    const map = new Map(); const ptrs = lib.dwg_getall_entity_by_type(data, DWG_TYPE_SPLINE) || [];
    for (const p of ptrs) { const o = {}; let bad = false; for (const f of ["degree", "num_ctrl_pts", "num_knots", "num_fit_pts", "rational", "weighted", "periodic", "closed_b"]) { const v = gv(p, f); if (v == null) { bad = true; break; } o[f] = v; } if (bad) continue; out.structures++;
      const k = [o.degree, o.num_ctrl_pts, o.num_knots, o.num_fit_pts].join("|"), a = [o.rational, o.weighted, o.periodic, o.closed_b].join("|"); if (!map.has(k)) map.set(k, new Set()); map.get(k).add(a); }
    const all = []; (db.entities || []).forEach(e => all.push(e)); ((db.tables && db.tables.BLOCK_RECORD && db.tables.BLOCK_RECORD.entries) || []).forEach(b => (b.entities || []).forEach(e => all.push(e)));
    all.forEach(e => { if (!e || e.type !== "SPLINE") return; const k = [e.degree, e.numberOfControlPoints, e.numberOfKnots, e.numberOfFitPoints].join("|"), st = map.get(k); if (!st) { out.unmatched++; return; } if (st.size !== 1) { out.ambiguous++; return; } const a = [...st][0].split("|").map(Number); e.nativeSpline = { rational: a[0], weighted: a[1], periodic: a[2], closed: a[3] }; out.attached++; });
    return out; }
  function toDoc(db, readCode) {
    readCode = readCode | 0;
    const rep = { read: { code: readCode, names: errNames(readCode), fatal: !!(readCode & FATAL) }, version: null, units: null, total: 0, mapped: {}, notCarried: {}, loss: [], approximated: [] };
    if (!db || !Array.isArray(db.entities)) throw new Error("DWG: could not read the drawing");
    if (rep.read.fatal) throw new Error("DWG: file is damaged or not supported (read code " + readCode + ": " + errNames(readCode & FATAL).join(", ") + ")");
    if (db.entities.length === 0 && readCode) throw new Error("DWG: nothing could be read (read code " + readCode + ": " + errNames(readCode).join(", ") + ")");
    const doc = new (getC().Doc)(); doc.raw = []; const usedH = new Set(); const rawH = (s, P) => { const hh = String(s.handle || "").toUpperCase(); if (/^[0-9A-F]{1,8}$/.test(hh) && !usedH.has(parseInt(hh, 16))) { usedH.add(parseInt(hh, 16)); P.push([5, hh]); } }; doc.loss = []; doc.dwgNotCarried = {}; const lossSet = new Set();
    const AGG = { col: { n: 0, names: [], re: /^layer (.*): colour not an index 1-255, shown as 7$/ }, nol: { n: 0, names: [], re: /^layer (.*) is not in the layer table, created with colour 7$/ } }; // many layers with the same issue are counted, not repeated
    const loss = m => { for (const k in AGG) { const mm = AGG[k].re.exec(m); if (mm) { const a = AGG[k]; if (!a.names.includes(mm[1])) { a.n++; if (a.names.length < 3) a.names.push(mm[1]); } return; } }
      if (!lossSet.has(m)) { lossSet.add(m); doc.loss.push(m); rep.loss.push(m); } };
    const flushAgg = () => { const f = (a, txt) => { if (a.n) { const m = a.n + " layers: " + txt + " (first: " + a.names.join(", ") + ")"; if (!lossSet.has(m)) { lossSet.add(m); doc.loss.push(m); rep.loss.push(m); } a.n = 0; } }; f(AGG.col, "colour not an index 1-255, shown as 7"); f(AGG.nol, "not in the layer table, created with colour 7"); };
    const iu = db.header && Number.isFinite(+db.header.INSUNITS) ? +db.header.INSUNITS | 0 : 0; rep.units = { code: iu, name: UNITS[iu] || ("code " + iu), stated: iu !== 0 && !!UNITS[iu] };
    doc.insunits = rep.units.stated ? iu : 0;
    if (!rep.units.stated) loss("units are not stated in the DWG file (nothing assumed)");
    const L = (db.tables && db.tables.LAYER && db.tables.LAYER.entries) || [];
    const lyOk = {}; let trueN = 0;
    L.forEach(l => { if (typeof l.name !== "string" || !l.name) return; let c = Math.abs(+l.colorIndex), rgb = null; if (!(c >= 1 && c <= 255)) { c = 7; const k = l.color; if (Number.isInteger(k) && k > 0 && k < 0xFFFFFF) rgb = k; else loss("layer " + l.name + ": colour not an index 1-255, shown as 7"); }
      doc.layers[l.name] = { color: c }; if (rgb != null) { doc.layers[l.name].rgb = rgb; trueN++; } if (l.off || +l.colorIndex < 0) doc.layers[l.name].off = true; if (l.frozen) { doc.layers[l.name].off = true; loss("frozen layers are shown as off (frozen state not kept)"); } lyOk[l.name] = 1; });
    const BR = (db.tables && db.tables.BLOCK_RECORD && db.tables.BLOCK_RECORD.entries) || []; const ms = BR.find(b => /^\*model_space$/i.test(b.name || ""));
    const msH = ms ? ms.handle : null;
    const nc0 = (t, why) => { const k = why ? t + " (" + why + ")" : t; rep.notCarried[k] = (rep.notCarried[k] || 0) + 1; doc.dwgNotCarried[k] = rep.notCarried[k]; };
    const ok0 = (t) => { rep.mapped[t] = (rep.mapped[t] || 0) + 1; };
    const ext = e => { const x = e.extrusionDirection; if (!x) return true; if (x.x === 0 && x.y === 0 && x.z === 0) return "zero"; return Math.abs(x.x) < 1e-9 && Math.abs(x.y) < 1e-9 && Math.abs(x.z - 1) < 1e-9; };
    const base = e => { // returns false when the entity cannot be mapped
      if (!e.layer || typeof e.layer !== "string") e.layer = "0"; return true; };
    const nz = new Set();
    const put = (e, src, tgt) => { e.layer = src.layer || "0"; if (!tgt) e.id = doc.nid++; if (!doc.layers[e.layer]) { doc.layers[e.layer] = { color: 7 }; loss("layer " + e.layer + " is not in the layer table, created with colour 7"); }
      if (src.colorIndex != null && src.colorIndex !== 256) nz.add("colour"); const lt = (src.lineType || "").trim();
      if (lt && !/^(BYLAYER|CONTINUOUS)$/i.test(lt)) { if (/^(DASHED|HIDDEN|CENTER)$/i.test(lt)) e.lt = lt.toUpperCase(); else nz.add("linetype"); }
      if (src.lineweight != null && ![29, 30, 31].includes(src.lineweight)) nz.add("lineweight"); (tgt || doc.ents).push(e); };
    let zdrop = 0, zero = 0, solidN = 0, dimN = 0; const xr = { blocks: [], dimstyles: [] }; doc.xraw = xr; const dimLoss = new Set(), dimNC = new Set(); const DS = (db.tables && db.tables.DIMSTYLE && db.tables.DIMSTYLE.entries) || []; const BRn0 = {}; BR.forEach(b => { if (b && typeof b.name === "string") BRn0[b.name] = b; }); const BRn = BRn0;
    rep.notCarriedInBlocks = {}; const ncb = (blk, t, why) => { const k = "in block " + blk + ": " + t + (why ? " (" + why + ")" : ""); rep.notCarriedInBlocks[k] = (rep.notCarriedInBlocks[k] || 0) + 1; };
    /* RC78 (Telegram 95522023 follow-up): one entity of a dimension's drawing block -> DXF pairs. It is a
     * function so a block that a drawing block points at is written by exactly the same rules as the block
     * that holds it, and so a refusal names the type that caused it. INSERT and LWPOLYLINE are here because
     * his drawings carry the arrowheads that way (_Oblique is one LINE, _ArchTick one closed LWPOLYLINE):
     * 517 of 1,977 dimensions on file 2 and 4 of 25 on file 1 were refused for the INSERT alone. */
    const blkEnt = function (q, depth) {
      const tq = String(q.type || "?"), ly = q.layer || "0";
      const head = (ty, sub) => { const p = [[0, ty]]; rawH(q, p); p.push([100, "AcDbEntity"], [8, ly]); if (q.colorIndex != null && q.colorIndex !== 256) { if (!Number.isInteger(q.colorIndex) || q.colorIndex < 0 || q.colorIndex > 255) return null; p.push([62, q.colorIndex]); } if (q.lineweight === 30) p.push([370, -2]); else if (q.lineweight != null && ![29, 30, 31].includes(q.lineweight)) nz.add("lineweight"); const lt = (q.lineType || "").trim(); if (lt && !/^(BYLAYER|BYBLOCK|CONTINUOUS)$/i.test(lt)) nz.add("linetype"); else if (/^BYBLOCK$/i.test(lt)) p.push([6, "BYBLOCK"]); p.push([100, sub]); return p; };
      if (q.isVisible === false) return { why: "hidden entity" };
      let P = null;
      if (tq === "LINE") { if (!pt(q.startPoint) || !pt(q.endPoint)) return { why: "bad coordinates" }; P = head("LINE", "AcDbLine"); if (P) P.push([10, fnum(q.startPoint.x)], [20, fnum(q.startPoint.y)], [30, fnum(q.startPoint.z || 0)], [11, fnum(q.endPoint.x)], [21, fnum(q.endPoint.y)], [31, fnum(q.endPoint.z || 0)]); }
      else if (tq === "ARC") { if (!pt(q.center) || !(fin(q.radius) && q.radius > 0) || !fin(q.startAngle) || !fin(q.endAngle)) return { why: "bad coordinates" }; P = head("ARC", "AcDbCircle"); if (P) P.push([10, fnum(q.center.x)], [20, fnum(q.center.y)], [30, fnum(q.center.z || 0)], [40, fnum(q.radius)], [100, "AcDbArc"], [50, fnum(q.startAngle * DEG)], [51, fnum(q.endAngle * DEG)]); }
      else if (tq === "SOLID") { const cs = [q.corner1, q.corner2, q.corner3, q.corner4]; if (!cs.every(pt)) return { why: "bad coordinates" }; if (!fin(q.elevation)) return { why: "SOLID elevation is not available from the decoder" }; P = head("SOLID", "AcDbTrace"); if (P) { cs.forEach((c, i) => P.push([10 + i, fnum(c.x)], [20 + i, fnum(c.y)], [30 + i, fnum(q.elevation)])); } }
      else if (tq === "POINT") { if (!pt(q.position)) return { why: "bad coordinates" }; P = head("POINT", "AcDbPoint"); if (P) P.push([10, fnum(q.position.x)], [20, fnum(q.position.y)], [30, fnum(q.position.z || 0)]); }
      else if (tq === "MTEXT") { const R = mtextPairs(q, rawH, true); if (R.why) return { why: "MTEXT: " + R.why }; P = R.P; }
      else if (tq === "LWPOLYLINE") {
        const v = q.vertices;
        if (!Array.isArray(v) || v.length < 2 || !v.every(z => pt(z) && fin(z.bulge || 0))) return { why: "LWPOLYLINE with bad coordinates" };
        if (q.constantWidth) loss("LWPOLYLINE width not kept inside a dimension block");
        if (q.elevation) loss("LWPOLYLINE elevation not kept inside a dimension block");
        P = head("LWPOLYLINE", "AcDbPolyline"); if (P) { P.push([90, v.length], [70, (q.flag & 512) === 512 ? 1 : 0]); v.forEach(z => { P.push([10, fnum(z.x)], [20, fnum(z.y)]); if (Math.abs(z.bulge || 0) > 1e-12) P.push([42, fnum(z.bulge)]); }); }
      }
      else if (tq === "INSERT") {
        const nm = typeof q.name === "string" ? q.name : null;
        if (!nm) return { why: "INSERT with no block name" };
        if (Array.isArray(q.attribs) && q.attribs.length) return { why: "INSERT with attributes" };
        const cc = q.columnCount == null ? 1 : +q.columnCount, rc = q.rowCount == null ? 1 : +q.rowCount;
        if (!(cc === 1 && rc === 1)) return { why: "INSERT array (more than one row or column)" };
        if (!pt(q.insertionPoint)) return { why: "INSERT with a bad insertion point" };
        const sx = q.xScale == null ? 1 : +q.xScale, sy = q.yScale == null ? sx : +q.yScale, sz = q.zScale == null ? sx : +q.zScale;
        if (![sx, sy, sz].every(v => fin(v) && v > 0)) return { why: "INSERT with a scale that cannot be kept" };
        const rot = q.rotation == null ? 0 : +q.rotation; if (!fin(rot)) return { why: "INSERT with a rotation that cannot be kept" };
        const bad = ensureBlk(nm, (depth || 0) + 1); if (bad) return { why: "its block cannot be kept (" + bad + ")" };
        P = head("INSERT", "AcDbBlockReference"); if (P) { P.push([2, nm], [10, fnum(q.insertionPoint.x)], [20, fnum(q.insertionPoint.y)], [30, fnum(q.insertionPoint.z || 0)], [41, fnum(sx)], [42, fnum(sy)], [43, fnum(sz)]); if (rot) P.push([50, fnum(rot * DEG)]); }
      }
      else return { why: tq + " is not supported inside a dimension block" };
      if (!P) return { why: "colour value not carried" };
      return { type: tq, pairs: P };
    };
    /* RC78: the block an INSERT points at has to be in the same DXF, or the saved file carries a reference
     * with nothing behind it. Recursive, bounded, and it reports the reason rather than writing a broken
     * reference. The base point travels with the block so the INSERT places it the way the file meant. */
    const blkState = {};
    const ensureBlk = function (name, depth) {
      if (typeof name !== "string" || !name) return "the block name is missing";
      if (xr.blocks.some(b => b.name === name)) return null;
      if (blkState[name] === "ok") return null;
      if (blkState[name] === "reading") return "block " + name + " points at itself";
      if (blkState[name]) return blkState[name];
      if (depth > 3) return "blocks nested more than 3 deep";
      const b = BRn[name];
      if (!b || !Array.isArray(b.entities)) return "block " + name + " is not in the file";
      blkState[name] = "reading";
      const ents = [];
      for (const q of b.entities) { const R = blkEnt(q, depth); if (R.why) { const w = "block " + name + ": " + R.why; blkState[name] = w; return w; } ents.push({ type: R.type, pairs: R.pairs }); }
      const rec = { name, ents };
      try { const bp = b.basePoint; if (bp && fin(bp.x) && fin(bp.y)) rec.base = [bp.x, bp.y]; } catch (e) { }
      xr.blocks.push(rec); blkState[name] = "ok";
      return null;
    };
    const mapOne = (s, tgt, blk, rawTgt) => { const t = String(s.type || "?"); const keepRaw = (type, pairs) => { if (blk) { rawTgt.push({ type, pairs }); rep.rawInBlocks = (rep.rawInBlocks || 0) + 1; } else { doc.raw.push({ type, pairs }); doc.unsupported[type] = (doc.unsupported[type] || 0) + 1; } }; const ok = blk ? (() => { }) : ok0; const nc = blk ? ((tt, why) => ncb(blk, tt, why)) : nc0; const putT = (e, src) => put(e, src, tgt);
      const x = ext(s); if (x === "zero") zero++; else if (x !== true && /^(LINE|ARC|CIRCLE|ELLIPSE|TEXT|LWPOLYLINE|HATCH|POINT)$/.test(t)) { nc(t, "tilted drawing plane (extrusion not 0,0,1)"); return; }
      if (s.isVisible === false) { nc(t, "hidden entity"); return; }
      switch (t) {
        case "LINE": { if (!pt(s.startPoint) || !pt(s.endPoint)) { nc(t, "bad coordinates"); return; } if ((s.startPoint.z || 0) || (s.endPoint.z || 0)) zdrop++;
          putT({ t: "LINE", a: [s.startPoint.x, s.startPoint.y], b: [s.endPoint.x, s.endPoint.y] }, s); ok(t); return; }
        case "CIRCLE": { if (!pt(s.center) || !(fin(s.radius) && s.radius > 0)) { nc(t, "bad coordinates"); return; } if (s.center.z) zdrop++; putT({ t: "CIRCLE", c: [s.center.x, s.center.y], r: s.radius }, s); ok(t); return; }
        case "ARC": { if (!pt(s.center) || !(fin(s.radius) && s.radius > 0) || !fin(s.startAngle) || !fin(s.endAngle)) { nc(t, "bad coordinates"); return; } if (s.center.z) zdrop++;
          const n = a => { a = (a * DEG) % 360; return a < 0 ? a + 360 : a; }; putT({ t: "ARC", c: [s.center.x, s.center.y], r: s.radius, a0: n(s.startAngle), a1: n(s.endAngle) }, s); ok(t); return; }
        case "ELLIPSE": { const m = s.majorAxisEndPoint; if (!pt(s.center) || !pt(m) || !(s.axisRatio > 0 && s.axisRatio <= 1 + 1e-9) || !fin(s.startAngle) || !fin(s.endAngle) || Math.hypot(m.x, m.y) < 1e-6 || (m.z || 0) || s.center.z) { nc(t, "not a flat standard ellipse"); return; }
          const e = { t: "ELLIPSE", c: [s.center.x, s.center.y], m: [m.x, m.y], ratio: Math.min(1, s.axisRatio), p0: s.startAngle, p1: s.endAngle }; putT(e, s); ok(t); return; }
        case "TEXT": { if (!pt(s.startPoint) || !(fin(s.textHeight) && s.textHeight > 0) || typeof s.text !== "string") { nc(t, "bad coordinates or height"); return; }
          if (s.halign || s.valign || (s.xScale != null && Math.abs(s.xScale - 1) > 1e-9) || s.obliqueAngle) loss("TEXT alignment, width factor or oblique angle not kept (text placed at its start point)");
          const e = { t: "TEXT", p: [s.startPoint.x, s.startPoint.y], h: s.textHeight, s: s.text }; if (fin(s.rotation) && s.rotation) e.rot = s.rotation * DEG; putT(e, s); ok(t); return; }
        case "LWPOLYLINE": { const v = s.vertices; if (!Array.isArray(v) || v.length < 2 || !v.every(q => pt(q) && fin(q.bulge || 0))) { nc(t, "bad coordinates"); return; }
          const closed = (s.flag & 512) === 512; const bul = v.map(q => q.bulge || 0); const e = { t: "PLINE", pts: v.map(q => [q.x, q.y]), closed }; if (bul.some(b => Math.abs(b) > 1e-12)) e.bul = bul;
          if (s.constantWidth) loss("LWPOLYLINE width not kept"); if (s.elevation) loss("LWPOLYLINE elevation not kept"); putT(e, s); ok(t); return; }
        case "INSERT": {
          let sx = s.xScale, sy = s.yScale, sz = s.zScale; if (!pt(s.insertionPoint) || !fin(sx) || !fin(sy) || !fin(sz) || !fin(s.rotation || 0) || typeof s.name !== "string") { nc(t, "bad coordinates"); return; }
          const tol = 1e-9 * Math.max(1, Math.abs(sx)); if (!(Math.abs(sx) > 0) || !(Math.abs(sy) > 0) || !(Math.abs(sz) > 0)) { nc(t, "zero scale"); return; }
          if ((s.columnCount || 1) > 1 || (s.rowCount || 1) > 1) { nc(t, "array insert (rows or columns)"); return; }
          if (Math.abs(Math.abs(sx) - Math.abs(sy)) > tol || Math.abs(Math.abs(sx) - Math.abs(sz)) > tol) {
            // non-uniform scale: a block reference cannot hold it. Expand the block into plain geometry at the exact affine map, only for LINE, straight polyline, HATCH and CIRCLE contents.
            if (blk) { nc(t, "non-uniform scale inside a block"); return; }
            const ex2 = ext(s); const x2 = s.extrusionDirection; let mx = 1; if (ex2 !== true) { if (ex2 !== "zero" && x2 && Math.abs(x2.x) < 1e-9 && Math.abs(x2.y) < 1e-9 && Math.abs(x2.z + 1) < 1e-9) mx = -1; else { const R = insertPairs(s, rawH); if (R.why) { nc(t, "tilted drawing plane: " + R.why); return; } const rr = defBlock(s.name); if (rr !== "ok") { nc(t, "its block cannot be kept: " + rr); return; } if (!doc.layers[R.ly]) { doc.layers[R.ly] = { color: 7 }; loss("layer " + R.ly + " is not in the layer table, created with colour 7"); } if (s.colorIndex != null && s.colorIndex !== 256) nz.add("colour"); keepRaw("INSERT", R.P); ok("INSERT (tilted drawing plane: kept in the DXF with its block, plane and transform, not drawn or editable here)"); return; } }
            const r2 = defBlock(s.name); if (r2 !== "ok") { nc(t, "its block cannot be kept: " + r2); return; }
            const X = affineExpand(doc.blocks[s.name], sx, sy, s.rotation || 0, mx, s.insertionPoint.x, s.insertionPoint.y, s.layer || "0"); if (X.why) { nc(t, "non-uniform scale: " + X.why); return; }
            if (s.insertionPoint.z) zdrop++; X.ents.forEach(e => { const lay = e.layer; delete e.layer; putT(e, { layer: lay }); }); rep.expandedInserts = (rep.expandedInserts || 0) + 1; ok("INSERT (expanded: non-uniform scale, now plain geometry, block link lost)"); return; }
          // plane: (0,0,1) normal; (0,0,-1) is a mirror of the x axis (the arbitrary-axis rule); any other tilt cannot be shown in 2D
          const ex = ext(s); let ix = s.insertionPoint.x, iy = s.insertionPoint.y, rot = (s.rotation || 0) * DEG, sgx = Math.sign(sx), sgy = Math.sign(sy);
          if (ex !== true) { const x = s.extrusionDirection; if (ex !== "zero" && x && Math.abs(x.x) < 1e-9 && Math.abs(x.y) < 1e-9 && Math.abs(x.z + 1) < 1e-9) { ix = -ix; rot = -rot; sgx = -sgx; } else { if (blk) { nc(t, "tilted drawing plane inside a block"); return; } const R = insertPairs(s, rawH); if (R.why) { nc(t, "tilted drawing plane: " + R.why); return; } const rr = defBlock(s.name); if (rr !== "ok") { nc(t, "its block cannot be kept: " + rr); return; } if (!doc.layers[R.ly]) { doc.layers[R.ly] = { color: 7 }; loss("layer " + R.ly + " is not in the layer table, created with colour 7"); } if (s.colorIndex != null && s.colorIndex !== 256) nz.add("colour"); keepRaw("INSERT", R.P); ok("INSERT (tilted drawing plane: kept in the DXF with its block, plane and transform, not drawn or editable here)"); return; } }
          let mir = false; if (sgx < 0 && sgy < 0) rot += 180; else if (sgx < 0) mir = true; else if (sgy < 0) { mir = true; rot += 180; }
          rot = ((rot % 360) + 360) % 360; const k = Math.abs(sx);
          const r = defBlock(s.name); if (r !== "ok") { nc(t, "its block cannot be kept: " + r); return; }
          let nm = s.name; if (mir) { const m = mirBlock(s.name); if (typeof m !== "string" || m.charAt(0) === "\u0000") { nc(t, "mirrored insert of block " + s.name + ": " + m.slice(1)); return; } nm = m; }
          if (s.insertionPoint.z) zdrop++; if (Array.isArray(s.attribs) && s.attribs.length) attrN += s.attribs.length;
          const e = { t: "INSERT", name: nm, p: [ix, iy], s: k, rot }; putT(e, s); ok(t); return; }
        case "SPLINE": {
          const F = s.fitPoints || [], n = F.length, d0 = s.startTangent, d1 = s.endTangent;
          if ((s.numberOfControlPoints | 0) > 0 && n === 0) { const R = ctrlSplinePairs(s, rawH); if (R.why) { nc(t, "spline with control points: " + R.why); return; }
            const ly = R.ly; if (!doc.layers[ly]) { doc.layers[ly] = { color: 7 }; loss("layer " + ly + " is not in the layer table, created with colour 7"); }
            if (s.colorIndex != null && s.colorIndex !== 256) nz.add("colour"); const lt0 = (s.lineType || "").trim(); if (lt0 && !/^(BYLAYER|CONTINUOUS)$/i.test(lt0)) nz.add("linetype"); if (s.lineweight != null && ![29, 30, 31].includes(s.lineweight)) nz.add("lineweight");
            keepRaw("SPLINE", R.P); rep.ctrlSplines = (rep.ctrlSplines || 0) + 1; ok("SPLINE (kept in the DXF as a spline, not drawn until SPLINEFLAT with a tolerance you type)"); return; }
          if (s.flag !== 9 || s.degree !== 3 || (s.numberOfKnots | 0) !== 0 || (s.numberOfControlPoints | 0) !== 0 || n < 2 || n > 400) { nc(t, "spline variant not verified (only cubic fit-point splines with end tangents are mapped)"); return; }
          if (!F.every(q => pt(q) && !q.z) || !pt(d0) || !pt(d1) || d0.z || d1.z || Math.abs(Math.hypot(d0.x, d0.y) - 1) > 1e-6 || Math.abs(Math.hypot(d1.x, d1.y) - 1) > 1e-6 || !fin(s.knotTolerance) || !fin(s.controlTolerance) || !fin(s.fitTolerance)) { nc(t, "bad or non-planar data, or an end tangent that is missing or not a unit vector"); return; }
          const fit = splineFit(F.map(q => [q.x, q.y]), [d0.x, d0.y], [d1.x, d1.y]); if (!fit) { nc(t, "control points could not be computed"); return; }
          const ly = s.layer || "0"; if (!doc.layers[ly]) { doc.layers[ly] = { color: 7 }; loss("layer " + ly + " is not in the layer table, created with colour 7"); }
          if (s.colorIndex != null && s.colorIndex !== 256) nz.add("colour"); const lt = (s.lineType || "").trim(); if (lt && !/^(BYLAYER|CONTINUOUS)$/i.test(lt)) nz.add("linetype"); if (s.lineweight != null && ![29, 30, 31].includes(s.lineweight)) nz.add("lineweight");
          const P = []; if (/^[0-9A-Fa-f]{1,8}$/.test(String(s.handle || ""))) P.push([0, "SPLINE"], [5, String(s.handle).toUpperCase()]); else P.push([0, "SPLINE"]);
          P.push([100, "AcDbEntity"], [8, ly], [100, "AcDbSpline"], [210, "0.0"], [220, "0.0"], [230, "1.0"], [70, 1064], [71, 3], [72, fit.knots.length], [73, fit.ctrl.length], [74, n], [42, fnum(s.knotTolerance)], [43, fnum(s.controlTolerance)], [44, fnum(s.fitTolerance)],
            [12, fnum(d0.x)], [22, fnum(d0.y)], [32, "0.0"], [13, fnum(d1.x)], [23, fnum(d1.y)], [33, "0.0"]);
          fit.knots.forEach(k => P.push([40, fnum(k)])); fit.ctrl.forEach(c => P.push([10, fnum(c[0])], [20, fnum(c[1])], [30, "0.0"])); F.forEach(q => P.push([11, fnum(q.x)], [21, fnum(q.y)], [31, "0.0"]));
          keepRaw("SPLINE", P); ok("SPLINE (kept in the DXF as a spline, not drawn until SPLINEFLAT with a tolerance you type)"); return; }
        case "MTEXT": {
          const R = mtextPairs(s, rawH); if (R.why) { nc(t, R.why); return; }
          const ly = R.ly; if (!doc.layers[ly]) { doc.layers[ly] = { color: 7 }; loss("layer " + ly + " is not in the layer table, created with colour 7"); }
          if (s.colorIndex != null && s.colorIndex !== 256) nz.add("colour");
          if (s.insertionPoint.z) zdrop++; keepRaw("MTEXT", R.P);
          ok(R.tilted ? "MTEXT (tilted drawing plane: kept in the DXF with its plane, not drawn or editable here)" : "MTEXT (kept in the DXF as MTEXT with its formatting codes, not drawn or editable here)"); return; }
        case "HATCH": {
          if (s.gradientFlag === 1) { nc(t, "gradient fill"); return; }
          if (s.solidFill !== 1) { nc(t, "pattern fill, only solid fill is carried"); return; }
          const bp = s.boundaryPaths; if (!Array.isArray(bp) || (s.numberOfBoundaryPaths | 0) !== bp.length || bp.length < 1) { nc(t, "boundary missing or unreadable"); return; }
          if (bp.length > 1) {
            const R = hatchMultiPairs(s, rawH); if (R.why) { nc(t, "several boundary paths: " + R.why); return; }
            const ly = R.ly; if (!doc.layers[ly]) { doc.layers[ly] = { color: 7 }; loss("layer " + ly + " is not in the layer table, created with colour 7"); }
            if (s.colorIndex != null && s.colorIndex !== 256) nz.add("colour");
            loss("HATCH elevation is not exposed by the DWG decoder and is treated as 0 (not verified)");
            if (s.associativity) loss("HATCH association with its boundary objects is not kept (the fill is a plain solid hatch)");
            if (fin(s.transparency) && s.transparency) loss("HATCH transparency is not kept");
            keepRaw("HATCH", R.P); rep.islandHatches = (rep.islandHatches || 0) + 1;
            ok("HATCH (with islands, kept in the DXF with all its boundary paths, drawn view-only, not editable here)"); return; }
          const P0 = bp[0]; let pts = null, why = null;
          if (!P0 || typeof P0 !== "object") why = "boundary missing or unreadable";
          else if ((P0.boundaryPathTypeFlag | 0) & 2) { const v = P0.vertices;
            if (!Array.isArray(v) || v.length < 3 || !v.every(q => pt(q) && fin(q.bulge || 0))) why = "bad polyline boundary"; else if (v.some(q => Math.abs(q.bulge || 0) > 1e-12)) why = "boundary has arc segments (bulge)"; else if (!P0.isClosed) why = "boundary polyline is not closed"; else pts = v.map(q => [q.x, q.y]); }
          else { const E = P0.edges;
            if (!Array.isArray(E) || E.length < 3 || (P0.numberOfEdges | 0) !== E.length) why = "boundary edges missing or unreadable"; else if (!E.every(q => q && q.type === 1)) why = "boundary has arc, ellipse or spline edges (only straight edges are carried)"; else if (!E.every(q => pt(q.start) && pt(q.end))) why = "bad coordinates";
            else { const tol = 1e-9 * Math.max(1, ...E.map(q => Math.max(Math.abs(q.start.x), Math.abs(q.start.y), Math.abs(q.end.x), Math.abs(q.end.y))));
              const same = (a, b) => Math.abs(a.x - b.x) <= tol && Math.abs(a.y - b.y) <= tol; if (!E.every((q, i) => same(q.end, E[(i + 1) % E.length].start))) why = "boundary edges do not form a closed chain in file order (not reordered)"; else pts = E.map(q => [q.start.x, q.start.y]); } }
          if (!why && pts) { if (pts.length > 2000) why = "boundary has more than 2000 vertices"; else { if (!simplePoly(pts)) why = "boundary crosses or touches itself"; else { let a2 = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; a2 += p[0] * q[1] - q[0] * p[1]; }); if (!(Math.abs(a2) > 1e-12)) why = "boundary has zero area"; } } }
          if (why) { nc(t, why); return; }
          loss("HATCH elevation is not exposed by the DWG decoder and is treated as 0 (not verified)");
          if (s.associativity) loss("HATCH association with its boundary objects is not kept (the fill is a plain solid hatch)");
          if (fin(s.transparency) && s.transparency) loss("HATCH transparency is not kept");
          putT({ t: "HATCH", pts }, s); ok("HATCH (solid fill, one straight-edge boundary)"); return; }
        case "POINT": {
          const q = s.position; if (!pt(q) || !fin(q.z == null ? 0 : q.z) || !fin(s.thickness == null ? 0 : s.thickness) || !fin(s.angle == null ? 0 : s.angle)) { nc(t, "bad coordinates"); return; }
          if (s.angle) { nc(t, "point with a non-zero UCS angle (unit not verified)"); return; }
          const ly = s.layer || "0"; if (!doc.layers[ly]) { doc.layers[ly] = { color: 7 }; loss("layer " + ly + " is not in the layer table, created with colour 7"); }
          if (s.colorIndex != null && s.colorIndex !== 256) nz.add("colour"); const lt = (s.lineType || "").trim(); if (lt && !/^(BYLAYER|CONTINUOUS)$/i.test(lt)) nz.add("linetype"); if (s.lineweight != null && ![29, 30, 31].includes(s.lineweight)) nz.add("lineweight");
          const P = [[0, "POINT"]]; rawH(s, P);
          P.push([100, "AcDbEntity"], [8, ly], [100, "AcDbPoint"], [10, fnum(q.x)], [20, fnum(q.y)], [30, fnum(q.z || 0)]); if (s.thickness) P.push([39, fnum(s.thickness)]);
          loss("POINT entities are kept in the DXF as POINT records but are not drawn or edited here, and the point display style (PDMODE, PDSIZE) is not carried");
          keepRaw("POINT", P); ok("POINT (kept in the DXF as a POINT record with its Z, not drawn or editable here)"); return; }
        case "DIMENSION": { if (blk) { nc(t, "inside a block"); return; }
          const dt = s.dimensionType | 0, kind = dt & 7, sc = s.subclassMarker;
          const ordn = kind === 6 && sc === "AcDbOrdinateDimension", angl = kind === 2 && sc === "AcDb2LineAngularDimension";
          if (angl && !(s.nativeAng && [s.nativeAng.p13, s.nativeAng.p14, s.nativeAng.p15, s.nativeAng.p16, s.nativeAng.p10].every(pt))) { nc(t, "angular dimension whose line points could not be read from the decoder structures"); return; }
          if (!((kind === 0 && sc === "AcDbRotatedDimension") || (kind === 1 && sc === "AcDbAlignedDimension") || ordn || angl)) { nc(t, "only linear, aligned, ordinate and 2-line angular dimensions are carried (this is " + String(sc || "unknown type").replace(/^AcDb/, "") + ")"); return; }
          if (!ordn && (dt & 64)) { nc(t, "unusual dimension type flags"); return; }
          let xdatum = false;
          if (ordn) { const m = s.measurement, q = s.subDefinitionPoint1; if (!pt(q) || !fin(m)) { nc(t, "bad coordinates or numbers"); return; }
            const tl = 1e-6 * Math.max(1, Math.abs(m)), mx = Math.abs(m - q.x) <= tl, my = Math.abs(m - q.y) <= tl;
            if (mx === my) { nc(t, "ordinate dimension whose X or Y direction cannot be told from its measurement"); return; } xdatum = mx; }
          if (ext(s) !== true) { nc(t, "tilted drawing plane or unusual extrusion"); return; }
          if (!/^\*D\d+$/i.test(String(s.name || ""))) { nc(t, "its drawing block has an unexpected name"); return; }
          if (!pt(s.definitionPoint) || !pt(s.textPoint) || !pt(s.subDefinitionPoint1) || !pt(s.subDefinitionPoint2) || !fin(s.measurement) || !fin(s.rotationAngle == null ? 0 : s.rotationAngle) || !fin(s.obliqueAngle == null ? 0 : s.obliqueAngle) || !fin(s.textRotation == null ? 0 : s.textRotation)) { nc(t, "bad coordinates or numbers"); return; }
          if (typeof s.text !== "string" || s.text.length > 250) { nc(t, "dimension text missing or longer than 250 characters"); return; }
          if ((s.attachmentPoint != null && (!Number.isInteger(s.attachmentPoint) || s.attachmentPoint < 1 || s.attachmentPoint > 9)) || !Number.isInteger(s.textLineSpacingStyle) || !fin(s.textLineSpacingFactor)) { nc(t, "unusual text attachment or spacing values"); return; }
          if (s.textRotation) { nc(t, "dimension text with its own rotation"); return; }
          const blkRec = BRn[s.name], dsEnt = DS.find(d => d && d.name === s.styleName);
          if (!blkRec || !Array.isArray(blkRec.entities)) { nc(t, "its drawing block was not found"); return; }
          if (!dsEnt) { nc(t, "its dimension style was not found"); return; }
          const done = (xr.blocks.some(b => b.name === s.name)) ? null : { name: s.name, ents: [] };
          if (done) {
            for (const q of blkRec.entities) { const R = blkEnt(q, 0); if (R.why) { nc(t, "its drawing block cannot be kept (" + R.why + ")"); return; }
              const ly = q.layer || "0"; if (!doc.layers[ly]) { doc.layers[ly] = { color: 7 }; loss("layer " + ly + " is not in the layer table, created with colour 7"); }
              done.ents.push({ type: R.type, pairs: R.pairs }); } }
          let dsr = xr.dimstyles.find(d => d.name === dsEnt.name);
          if (!dsr) { const R = dimstylePairs(dsEnt); if (R.bad) { nc(t, "its dimension style cannot be kept (" + R.bad + ")"); return; }
            const tsName = ((db.tables && db.tables.STYLE && db.tables.STYLE.entries) || []).find(z => z && String(z.handle).toUpperCase() === (typeof dsEnt.DIMTXSTY === "number" ? dsEnt.DIMTXSTY.toString(16) : String(dsEnt.DIMTXSTY)).toUpperCase());
            /* A dimension is never drawn here: it is kept as a raw DXF record with its drawing block and
             * dimension style, which is what makes it visible at all. Its style's text style is only a
             * problem if a reference to it would be written into a saved file, so the check is on what the
             * save actually writes, not on the style name: toDXF emits the DIMSTYLE record and drops the
             * DIMTXSTY link (group 340), so no dangling handle is produced - the drawing that opens the
             * saved DXF uses its own default text style. That difference is declared below instead of the
             * dimension being refused. Do not turn this back into a refusal without first checking that
             * the export still writes the style name the dimension points at (group 3) and the DIMSTYLE
             * record it resolves to; if either can go missing, refuse there, not here. */
            if (!tsName || !/^standard$/i.test(tsName.name || "")) dimLoss.add("dimension style " + dsEnt.name + ": its text style is not carried, so a saved DXF uses the reader's default text style for these dimensions");
            R.notCarried.forEach(k => dimNC.add(dsEnt.name + ": " + k)); dsr = { name: dsEnt.name, pairs: R.P }; xr.dimstyles.push(dsr); }
          const ly = s.layer || "0"; if (!doc.layers[ly]) { doc.layers[ly] = { color: 7 }; loss("layer " + ly + " is not in the layer table, created with colour 7"); }
          if (s.colorIndex != null && s.colorIndex !== 256) nz.add("colour");
          if (done) { // all checks passed: commit the block now
            xr.blocks.push(done); }
          const P = [[0, "DIMENSION"]]; rawH(s, P);
          P.push([100, "AcDbEntity"], [8, ly], [100, "AcDbDimension"], [2, s.name], [10, fnum((angl ? s.nativeAng.p10 : s.definitionPoint).x)], [20, fnum((angl ? s.nativeAng.p10 : s.definitionPoint).y)], [30, fnum((angl ? s.nativeAng.p10 : s.definitionPoint).z || 0)], [11, fnum(s.textPoint.x)], [21, fnum(s.textPoint.y)], [31, fnum(s.textPoint.z || 0)], [70, ordn ? (dt & 32) | 6 | (xdatum ? 64 : 0) : dt], ...(s.attachmentPoint != null ? [[71, s.attachmentPoint]] : []), [72, s.textLineSpacingStyle], [41, fnum(s.textLineSpacingFactor)], [42, fnum(s.measurement)]);
          if (s.text) P.push([1, s.text]); P.push([3, s.styleName]);
          if (angl) { const g = s.nativeAng; P.push([100, "AcDb2LineAngularDimension"]); [[13, g.p13], [14, g.p14], [15, g.p15], [16, g.p16]].forEach(([c, q]) => P.push([c, fnum(q.x)], [c + 10, fnum(q.y)], [c + 20, fnum(q.z || 0)]));
            if (s.attachmentPoint == null) dimLoss.add("dimension text attachment point is not exposed by the DWG decoder and is not written (the program that opens the DXF applies its own default)"); dimN++; doc.raw.push({ type: "DIMENSION", pairs: P }); doc.unsupported.DIMENSION = (doc.unsupported.DIMENSION || 0) + 1;
            ok("DIMENSION (2-line angular, kept in the DXF with its drawing block and dimension style, not drawn or editable here)"); return; }
          if (ordn) { P.push([100, "AcDbOrdinateDimension"], [13, fnum(s.subDefinitionPoint1.x)], [23, fnum(s.subDefinitionPoint1.y)], [33, fnum(s.subDefinitionPoint1.z || 0)], [14, fnum(s.subDefinitionPoint2.x)], [24, fnum(s.subDefinitionPoint2.y)], [34, fnum(s.subDefinitionPoint2.z || 0)]);
            dimLoss.add("ordinate dimension: the X or Y direction is taken from its measurement (the decoder's type flag is not trusted) and the text-position flag is not written"); if (s.attachmentPoint == null) dimLoss.add("dimension text attachment point is not exposed by the DWG decoder and is not written (the program that opens the DXF applies its own default)"); dimN++; doc.raw.push({ type: "DIMENSION", pairs: P }); doc.unsupported.DIMENSION = (doc.unsupported.DIMENSION || 0) + 1;
            ok("DIMENSION (ordinate, kept in the DXF with its drawing block and dimension style, not drawn or editable here)"); return; }
          P.push([100, "AcDbAlignedDimension"]);
          if (s.insertionPoint && pt(s.insertionPoint) && (s.insertionPoint.x || s.insertionPoint.y)) P.push([12, fnum(s.insertionPoint.x)], [22, fnum(s.insertionPoint.y)], [32, "0.0"]);
          P.push([13, fnum(s.subDefinitionPoint1.x)], [23, fnum(s.subDefinitionPoint1.y)], [33, fnum(s.subDefinitionPoint1.z || 0)], [14, fnum(s.subDefinitionPoint2.x)], [24, fnum(s.subDefinitionPoint2.y)], [34, fnum(s.subDefinitionPoint2.z || 0)], [50, fnum((s.rotationAngle || 0) * DEG)]);
          if (s.obliqueAngle) P.push([52, fnum(s.obliqueAngle * DEG)]);
          if (kind === 0) P.push([100, "AcDbRotatedDimension"]);
          if (s.attachmentPoint == null) dimLoss.add("dimension text attachment point is not exposed by the DWG decoder and is not written (the program that opens the DXF applies its own default)"); dimN++; doc.raw.push({ type: "DIMENSION", pairs: P }); doc.unsupported.DIMENSION = (doc.unsupported.DIMENSION || 0) + 1;
          ok("DIMENSION (linear or aligned, kept in the DXF with its drawing block and dimension style, not drawn or editable here)"); return; }
        default: nc(t); }
    };
    const bdef = {}; let attrN = 0;
    const defBlock = name => { if (Object.prototype.hasOwnProperty.call(bdef, name)) return bdef[name] === "__busy" ? "block contains itself" : bdef[name]; bdef[name] = "__busy"; let r = "ok"; const b = BRn[name];
      if (!b) r = "definition not found"; else if (!getC().extBlockNameOk(name)) r = "name cannot be kept (1 to 255 characters, none of < > / \\ \" : ; ? * | , = ` and no leading or trailing space)"; else if (Object.keys(doc.blocks).some(k => k.toLowerCase() === name.toLowerCase())) r = "name differs only by letter case from another carried block"; else if (!pt(b.basePoint) || b.basePoint.z) r = "base point not flat";
      else { const arr = [], rawArr = []; (b.entities || []).forEach(e => { const tt = String(e.type || "?"); if (tt === "ATTDEF") { ncb(name, tt, "attribute definition"); return; } mapOne(e, arr, name, rawArr); }); if (!arr.length && !rawArr.length) r = "nothing in it can be carried"; else { doc.blocks[name] = { base: [b.basePoint.x, b.basePoint.y], ents: arr }; if (rawArr.length) doc.blocks[name].raw = rawArr; } }
      bdef[name] = r; return r; };
    const mirDone = {}; // mirrored copies of blocks (x axis flipped about the base point), made only for plain geometry
    const mirBlock = name => { if (mirDone[name] !== undefined) return mirDone[name]; const d = doc.blocks[name], nn = name + " [mirrored]"; let res = nn;
      if (!getC().extBlockNameOk(nn) || doc.blocks[nn] || Object.keys(doc.blocks).some(k => k.toLowerCase() === nn.toLowerCase())) res = "\u0000mirrored copy name not possible";
      else { const bx = d.base[0], fx = q => [2 * bx - q[0], q[1]], out = []; let why = d.raw && d.raw.length ? d.raw[0].type + " (kept as a raw record)" : null;
        if (!why) for (const e of d.ents) { const n = JSON.parse(JSON.stringify(e));
          if (e.t === "LINE") { n.a = fx(e.a); n.b = fx(e.b); }
          else if (e.t === "PLINE") { n.pts = e.pts.map(fx); if (e.bul) n.bul = e.bul.map(b => -b); }
          else if (e.t === "CIRCLE") n.c = fx(e.c);
          else if (e.t === "ARC") { n.c = fx(e.c); n.a0 = ((180 - e.a1) % 360 + 360) % 360; n.a1 = ((180 - e.a0) % 360 + 360) % 360; }
          else if (e.t === "ELLIPSE") { const c = fx(e.c); n.c = c; n.m = [-e.m[0], e.m[1]]; const sw = e.p1 - e.p0, T = 2 * Math.PI; n.p0 = ((-e.p1 % T) + T) % T; n.p1 = n.p0 + sw; }
          else if (e.t === "INSERT") { const m = mirBlock(e.name); if (m.charAt(0) === "\u0000") { why = "a nested block that cannot be mirrored (" + m.slice(1) + ")"; break; } n.p = fx(e.p); n.rot = (((-(e.rot || 0)) % 360) + 360) % 360; n.name = m; }
          else if (e.t === "HATCH") { n.pts = e.pts.map(fx); }
          else { why = e.t; break; } out.push(n); }
        if (why) res = "\u0000the block holds " + why + ", which is not mirrored here"; else doc.blocks[nn] = { base: d.base.slice(), ents: out }; }
      mirDone[name] = res; return res; };
    db.entities.forEach(s => { rep.total++; const t = String(s.type || "?");
      if (msH != null && s.ownerBlockRecordSoftId !== msH) { nc0(t, /^ATTRIB$|^ATTDEF$/.test(t) ? "belongs to a block or insert" : "not in model space"); return; }
      mapOne(s, null, null);
    });
    { const k = Object.keys(rep.notCarriedInBlocks); if (k.length) loss(k.reduce((a, x) => a + rep.notCarriedInBlocks[x], 0) + " entities inside carried blocks not carried: " + k.map(x => x + " x" + rep.notCarriedInBlocks[x]).join(", ")); }
    if (dimN) { loss(dimN + " DIMENSION entities are kept in the DXF with their drawing blocks and dimension styles and are drawn here for viewing only (not edited), and the association of each dimension with its measured objects is not kept"); dimLoss.forEach(loss); if (dimNC.size) loss("dimension style values not carried: " + [...dimNC].join(", ")); }
    if (!dimN) { delete doc.xraw; } else if (!xr.blocks.length) delete doc.xraw;
    if (attrN) loss(attrN + " attribute values on inserted blocks are not kept (block geometry is)");
    if (zdrop) loss(zdrop + " entities had a non-zero Z, flattened to 2D");
    if (zero) rep.approximated.push(zero + " entities store the drawing plane as 0,0,0 in the file, treated as the plain XY plane");
    ["colour", "linetype", "lineweight"].forEach(k => { if (nz.has(k)) loss("entity " + k + " overrides are not kept (layer values used)"); });
    const nn = Object.keys(rep.notCarried).reduce((a, k) => a + rep.notCarried[k], 0); if (nn) loss(nn + " entities not carried into the drawing or the DXF you save: " + Object.keys(rep.notCarried).map(k => k + " x" + rep.notCarried[k]).join(", "));
    rep.trueColourLayers = trueN;
    if (rep.rawInBlocks) loss(rep.rawInBlocks + " MTEXT, SPLINE, HATCH or POINT records inside blocks are kept in the DXF with their block but are not drawn or edited here");
    if (rep.expandedInserts) loss(rep.expandedInserts + " INSERTs with non-uniform scale were expanded into plain lines, polylines, hatches and ellipses (the block link is lost for them)");
    flushAgg();
    const mm = Object.keys(rep.mapped).reduce((a, k) => a + rep.mapped[k], 0); rep.mappedTotal = mm; rep.notCarriedTotal = nn;
    if (mm + nn !== rep.total) throw new Error("DWG import internal count mismatch");
    if (readCode) loss("DWG reader warning, read code " + readCode + ": " + errNames(readCode).join(", "));
    const mx = doc.ents.reduce((m, e) => Math.max(m, +e.id || 0), 0); if (!(doc.nid > mx)) doc.nid = mx + 1; doc._lvLoad();
    return { doc, report: rep };
  }
  return { toDoc, isHeader, errNames, FATAL, attachSolidElevations, attachSplineInfo, attachAngularInfo, _affineExpand: affineExpand, DWG_TYPE_SOLID, _splineFit: splineFit };
})();
if (typeof module !== "undefined") module.exports = DWGIMPORT;
