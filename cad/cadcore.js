"use strict";
// CAD core v0.1: 2D entity model, edit commands, undo, snaps, DXF (AC1015) read/write. No UI. No DWG.
const EPS = 1e-9;
const ASSOC_DIM_APP = "OSACAD_ASSOC", ASSOC_DIM_MARKER = "OSACAD_DIM_XDATA_V1";
function assocDimMetadata(pairs) { let inApp = false, marked = false, chunks = []; for (const [code, value] of pairs || []) { if (code === 1001) { if (inApp) break; inApp = String(value).trim() === ASSOC_DIM_APP; continue; } if (!inApp) continue; if (code === 1000) { const s = String(value); if (!marked) { if (s !== ASSOC_DIM_MARKER) return null; marked = true; } else chunks.push(s); } else if (marked) break; } if (!marked || !chunks.length) return null; try { const m = JSON.parse(chunks.join("")); if (!m || m.v !== 1 || !["aligned", "horizontal", "vertical"].includes(m.kind) || !Array.isArray(m.refs) || m.refs.length !== 2 || !Number.isFinite(+m.offset) || !["associative", "orphan"].includes(m.status)) return null; const refs = m.refs.map(r => { if (!r || typeof r.handle !== "string" || !/^[0-9A-F]+$/i.test(r.handle)) throw new Error("bad handle"); if (r.feature === "line-end" && (r.end === 0 || r.end === 1)) return { handle: r.handle.toUpperCase(), feature: r.feature, end: r.end }; if (r.feature === "pline-vertex" && Number.isInteger(r.index) && r.index >= 0) return { handle: r.handle.toUpperCase(), feature: r.feature, index: r.index }; if (r.feature === "center") return { handle: r.handle.toUpperCase(), feature: r.feature }; if (r.feature === "arc-end" && (r.end === 0 || r.end === 1)) return { handle: r.handle.toUpperCase(), feature: r.feature, end: r.end }; throw new Error("bad anchor"); }); if (!m.lastResolved || !Array.isArray(m.lastResolved.points) || m.lastResolved.points.length !== 2 || !m.lastResolved.points.every(p => Array.isArray(p) && p.length === 2 && p.every(Number.isFinite)) || !Number.isFinite(+m.lastResolved.measurement)) return null; return { v: 1, kind: m.kind, refs, offset: +m.offset, status: m.status, style: m.style && typeof m.style === "object" ? m.style : {}, lastResolved: { points: m.lastResolved.points.map(p => p.slice()), measurement: +m.lastResolved.measurement, offset: +m.offset } }; } catch (_) { return null; } }
let CURB = {}; // blocks of the document in use (set by Doc.blocks setter, CAD.use(doc), toDXF)
// Linetypes (patterns in drawing-independent units: positive = dash, negative = gap; as in the usual acad.lin definitions) and the standard lineweight list in mm.
const LTYPES = { DASHED: { desc: "Dashed", pat: [0.5, -0.25] }, HIDDEN: { desc: "Hidden", pat: [0.25, -0.125] }, CENTER: { desc: "Center", pat: [1.25, -0.25, 0.25, -0.25] } };
const LWS = [0, 0.05, 0.09, 0.13, 0.15, 0.18, 0.2, 0.25, 0.3, 0.35, 0.4, 0.5, 0.53, 0.6, 0.7, 0.8, 0.9, 1, 1.06, 1.2, 1.4, 1.58, 2, 2.11];
const chkLt = v => { if (v && !LTYPES[v]) throw new Error("unknown linetype: " + v); }, chkLw = v => { if (v != null && v !== "" && !LWS.some(x => Math.abs(x - v) < 1e-9)) throw new Error("bad lineweight: " + v); };
class Doc {
  constructor() { this.ents = []; this.layers = { "0": { color: 7 } }; this.cur = "0"; this.nid = 1; this.hn = 0xFFF; this.undoS = []; this.redoS = []; this.unsupported = {}; this.blocks = {}; this.lvcol = {}; this.lvView = false; }
  get blocks() { return this._b; } set blocks(v) { this._b = v || {}; CURB = this._b; }
  snap() { return JSON.stringify({ e: this.ents, l: this.layers, c: this.cur, n: this.nid, hn: this.hn, b: this.blocks, lc: this.lvcol, lw: this.lvView, r: this.raw && this.raw.length ? this.raw : undefined, u: this.raw && this.raw.length ? this.unsupported : undefined }); }
  push() { this._v = (this._v || 0) + 1; if (this._hold) { this._held = 1; return; } /* RC57: a LISP run keeps ONE undo snapshot (taken by the caller), not one per command: a 5000-object run used to copy the whole drawing 15000 times */ this.undoS.push(this.snap()); this.redoS = []; }
  restore(s) { const o = JSON.parse(s); this.ents = o.e; this.layers = o.l; this.cur = o.c; this.nid = o.n; this.hn = o.hn || this.hn || 0xFFF; this.blocks = o.b || {}; this.lvcol = o.lc || {}; this.lvView = !!o.lw; if (this.raw) { this.raw = o.r || []; if (o.u) this.unsupported = o.u; } if (this.loss && this.loss.length) this.loss = this.loss.filter(m => !/^SPLINE approximated/.test(m) || this.ents.some(e => e.approx)); { const ap = this.ents.filter(e => e.approx); if (ap.length && this.loss && !this.loss.some(m => /^SPLINE approximated/.test(m))) this.loss.push("SPLINE approximated as polyline at tolerance " + ap[0].approx.tol + " (" + ap.length + "); saved as LWPOLYLINE, the original spline is not kept"); } }
  undo() { if (!this.undoS.length) return false; this.redoS.push(this.snap()); this.restore(this.undoS.pop()); return true; }
  redo() { if (!this.redoS.length) return false; this.undoS.push(this.snap()); this.restore(this.redoS.pop()); return true; }
  layer(name, color) { this.push(); const L = this.layers[name]; if (L) { if (color != null) { L.color = color; delete L.rgb; } } else this.layers[name] = { color: color == null ? 7 : color }; this.cur = name; } // an existing layer keeps its lock, freeze, linetype and visibility; a colour is changed only when given
  add(e) { e.id = this.nid++; e.layer = e.layer || this.cur; if (e.t === "LINE" || e.t === "PLINE" || e.t === "DIM") { if (!e.handle) e.handle = this.newHandle(); else { const h = parseInt(e.handle, 16); if (isFinite(h)) this.hn = Math.max(this.hn || 0xFFF, h); } } this.ents.push(e); return e; }
  newHandle() { this.hn = (this.hn || 0xFFF) + 1; return this.hn.toString(16).toUpperCase(); }
  _byHandle(handle) { return this.ents.find(e => e.handle === handle); }
  _anchor(ref) { const e = this._byHandle(ref.handle); if (!e) return null; if (ref.feature === "line-end" && e.t === "LINE" && (ref.end === 0 || ref.end === 1)) return (ref.end ? e.b : e.a).slice(); if (ref.feature === "pline-vertex" && e.t === "PLINE" && Number.isInteger(ref.index) && ref.index >= 0 && ref.index < e.pts.length) { const n = e.pts.length, i = ref.index, bul = e.bul || []; if (Math.abs(bul[i] || 0) > 1e-12 || (i > 0 || e.closed) && Math.abs(bul[(i + n - 1) % n] || 0) > 1e-12) return null; return e.pts[i].slice(); } if (ref.feature === "center" && (e.t === "CIRCLE" || e.t === "ARC")) return e.c.slice(); if (ref.feature === "arc-end" && e.t === "ARC" && (ref.end === 0 || ref.end === 1)) { const a = (ref.end ? e.a1 : e.a0) * Math.PI / 180; return [e.c[0] + e.r * Math.cos(a), e.c[1] + e.r * Math.sin(a)]; } /* RC71 (from the Manus final package, adapted): arc midpoint and quadrant anchors */ const onC = g => { const q = g * Math.PI / 180; return [e.c[0] + e.r * Math.cos(q), e.c[1] + e.r * Math.sin(q)]; }; if (ref.feature === "arc-mid" && e.t === "ARC") { const sw = ((e.a1 - e.a0) % 360 + 360) % 360; return onC(e.a0 + sw / 2); } if (ref.feature === "arc-quadrant" && e.t === "ARC" && [0, 90, 180, 270].includes(ref.quadrant) && _inArc(e, ref.quadrant)) return onC(ref.quadrant); if (ref.feature === "circle-quadrant" && e.t === "CIRCLE" && [0, 90, 180, 270].includes(ref.quadrant)) return onC(ref.quadrant); return null; }
  _dimPoints(dim) { const p = dim.refs.map(r => this._anchor(r)); return p.length === 2 && p.every(Boolean) ? p : null; }
  _refreshDimensions() { this.ents.filter(e => e.t === "DIM").forEach(e => { const p = this._dimPoints(e); if (!p) { e.status = "orphan"; return; } const measurement = e.kind === "horizontal" ? Math.abs(p[1][0] - p[0][0]) : e.kind === "vertical" ? Math.abs(p[1][1] - p[0][1]) : Math.hypot(p[1][0] - p[0][0], p[1][1] - p[0][1]); if (!(measurement > EPS) || !isFinite(measurement)) { e.status = "orphan"; return; } e.status = "associative"; e.lastResolved = { points: p.map(q => q.slice()), measurement, offset: e.offset }; }); }
  resolveDimension(id) { const e = this.get(id); if (e.t !== "DIM") throw new Error("entity " + id + " is not a DIM"); this._refreshDimensions(); const r = e.lastResolved || null; return { id: e.id, status: e.status, kind: e.kind, points: r ? r.points.map(p => p.slice()) : null, measurement: r ? r.measurement : null, offset: e.offset, lastResolved: r ? JSON.parse(JSON.stringify(r)) : null }; }
  dimensionGeometry(id) { const e = this.get(id); const r = this.resolveDimension(id); if (!r.points) return { status: "orphan", kind: e.kind, lines: [], points: null, measurement: null }; const [a, b] = r.points, off = e.offset || 0; let q0, q1; if (e.kind === "horizontal") { const y = Math.min(a[1], b[1]) + off; q0 = [a[0], y]; q1 = [b[0], y]; } else if (e.kind === "vertical") { const x = Math.min(a[0], b[0]) + off; q0 = [x, a[1]]; q1 = [x, b[1]]; } else { const L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L; q0 = [a[0] + nx * off, a[1] + ny * off]; q1 = [b[0] + nx * off, b[1] + ny * off]; } return { status: r.status, kind: e.kind, lines: [[a, q0], [b, q1], [q0, q1]], points: [q0, q1], measurement: r.measurement }; }
  dimAssociative(kind, refs, offset) { kind = String(kind || "").toLowerCase(); if (!["aligned", "horizontal", "vertical"].includes(kind)) throw new Error("associative dimension kind must be aligned, horizontal or vertical"); if (!Array.isArray(refs) || refs.length !== 2 || !Number.isFinite(+offset)) throw new Error("associative dimension needs two point references and an explicit offset"); const rr = refs.map(r => { const e = this.get(r.id); if (e.t === "LINE" && r.feature === "line-end" && (r.end === 0 || r.end === 1)) return { handle: e.handle, feature: "line-end", end: r.end }; if (e.t === "PLINE" && r.feature === "pline-vertex" && Number.isInteger(r.index)) return { handle: e.handle, feature: "pline-vertex", index: r.index }; if ((e.t === "CIRCLE" || e.t === "ARC") && r.feature === "center") { if (!e.handle) e.handle = this.newHandle(); return { handle: e.handle, feature: "center" }; } if (e.t === "ARC" && r.feature === "arc-end" && (r.end === 0 || r.end === 1)) { if (!e.handle) e.handle = this.newHandle(); return { handle: e.handle, feature: "arc-end", end: r.end }; } if (e.t === "ARC" && r.feature === "arc-mid") { if (!e.handle) e.handle = this.newHandle(); return { handle: e.handle, feature: "arc-mid" }; } if (e.t === "ARC" && r.feature === "arc-quadrant" && [0, 90, 180, 270].includes(r.quadrant)) { if (!e.handle) e.handle = this.newHandle(); return { handle: e.handle, feature: "arc-quadrant", quadrant: r.quadrant }; } if (e.t === "CIRCLE" && r.feature === "circle-quadrant" && [0, 90, 180, 270].includes(r.quadrant)) { if (!e.handle) e.handle = this.newHandle(); return { handle: e.handle, feature: "circle-quadrant", quadrant: r.quadrant }; } throw new Error("associative dimension reference must be a LINE endpoint, straight PLINE vertex, CIRCLE/ARC centre or ARC end point"); }); if (rr[0].handle === rr[1].handle && JSON.stringify(rr[0]) === JSON.stringify(rr[1])) throw new Error("associative dimension points coincide"); const pts = rr.map(r => this._anchor(r)); if (pts.some(p => !p)) throw new Error("associative dimension reference is not a valid straight endpoint/vertex"); const measure = kind === "horizontal" ? Math.abs(pts[1][0] - pts[0][0]) : kind === "vertical" ? Math.abs(pts[1][1] - pts[0][1]) : Math.hypot(pts[1][0] - pts[0][0], pts[1][1] - pts[0][1]); if (!(measure > EPS)) throw new Error("associative dimension points have zero measurement"); this.push(); if (!this.layers.DIM) this.layers.DIM = { color: 3 }; const e = this.add({ t: "DIM", layer: "DIM", kind, refs: rr, offset: +offset, style: Object.assign({}, dsGet()), status: "associative", lastResolved: { points: pts.map(p => p.slice()), measurement: measure, offset: +offset } }); return e.id; }
  get(id) { const e = this.ents.find(x => x.id === id); if (!e) throw new Error("no entity " + id); return e; }
  line(a, b) { this.push(); return this.add({ t: "LINE", a, b }).id; }
  // HATCHLINES: parallel-line fill of CLOSED straight polylines (even-odd: an inner loop is a hole). Every number is typed, no defaults. Atomic: any error leaves the drawing unchanged.
  // The result is plain LINEs on layer HATCHLINES, not an associative hatch. Bulged (arc) edges are refused, never flattened silently.
  hatchLines(ids, angle, spacing, ox, oy, maxSegs) {
    const loops = []; ids.forEach(id => { const e = this.get(id); if (e.t !== "PLINE" || !e.closed) throw new Error("entity " + id + " is not a closed polyline; only closed polylines can be filled"); if ((e.bul || []).some(b => b)) throw new Error("entity " + id + " has arc (bulge) edges; HATCHLINES fills straight-edge polylines only"); loops.push(e.pts.map(p => [p[0], p[1]])); });
    const r = _HT().fill({ loops, angle, spacing, origin: [ox, oy], maxSegs }); if (r.errors.length) throw new Error(r.errors[0]);
    if (!r.segs.length) return ["HATCHLINES: no line crosses the region at this spacing and origin, nothing drawn"];
    this.push(); if (!this.layers.HATCHLINES) this.layers.HATCHLINES = { color: 3 };
    r.segs.forEach(q => this.add({ t: "LINE", a: [q[0], q[1]], b: [q[2], q[3]], layer: "HATCHLINES" }));
    return ["HATCHLINES: " + r.segs.length + " line segments on layer HATCHLINES (" + loops.length + " loop" + (loops.length > 1 ? "s, even-odd" : "") + ", spacing " + spacing + " drawing units, angle " + angle + ")", "plain lines, not an associative hatch: they do not follow later edits of the boundary"];
  }
  // SPLINE -> polyline at a TYPED tolerance (no default). Atomic: if any convertible spline exceeds the work budget nothing changes and the error carries a looser tolerance as information only.
  // Splines that cannot be converted safely (fit-points only, 3D, tilted plane, invalid data) stay as verbatim raw records and are listed in this.spl.skipped.
  splineFlat(tol, maxPts) {
    if (!isFinite(tol) || tol <= 0) throw new Error("SPLINEFLAT needs a tolerance > 0 in drawing units (no default)");
    const SG = _SG(); const opt = maxPts ? { maxPts } : {}; const todo = [], skipped = [];
    (this.raw || []).forEach(r => { if (r.type !== "SPLINE") return; const g = {}; r.pairs.forEach(([k, v]) => { (g[k] = g[k] || []).push(v); });
      const num = a => (a || []).map(Number); const f = x => (g[x] && g[x][0] != null ? +g[x][0] : null); let why = null;
      const ctrl = []; const xs = num(g[10]), ys = num(g[20]); for (let i = 0; i < xs.length; i++) ctrl.push([xs[i], ys[i]]);
      if (g[30] && num(g[30]).some(z => Math.abs(z) > 1e-12)) why = "3D control points";
      else if ([210, 220, 230].some((c, i) => g[c] && Math.abs(+g[c][0] - (i === 2 ? 1 : 0)) > 1e-9)) why = "not in the XY plane";
      else if (!f(73) || (f(74) && !xs.length)) why = "fit points only, no control points";
      const s = { degree: f(71), ctrl, knots: num(g[40]), weights: (f(70) != null && (f(70) & 4)) ? num(g[41]) : null };
      if (!why && s.weights && s.weights.length === 0) s.weights = null;
      if (!why) { const v = _SPL().validate(s); if (v.length) why = "invalid: " + v[0]; }
      if (why) skipped.push({ layer: (g[8] || ["0"])[0], why }); else todo.push({ r, s, layer: (g[8] || ["0"])[0], col: g[62] ? +g[62][0] : null });
    });
    const out = [];
    for (const q of todo) { const res = SG.flatten(q.s, tol, opt);
      if (res.errors.length) { const sug = res.over ? SG.suggestTol(q.s, tol, opt) : null; throw new Error(res.errors[0] + (sug ? ". A tolerance of about " + sug + " would fit (your choice, not applied)" : "")); }
      out.push(res.pts); }
    this.spl = { converted: todo.length, skipped, tol }; if (!todo.length) return ["No SPLINE converted" + (skipped.length ? ": " + skipped.map(x => x.why).join("; ") : "")];
    this.push(); const done = new Set(todo.map(q => q.r));
    todo.forEach((q, i) => { const e = this.add({ t: "PLINE", pts: out[i], closed: false, layer: q.layer, approx: { from: "SPLINE", tol } }); if (q.col != null && q.col !== 256) e.col = q.col; if (!this.layers[q.layer]) this.layers[q.layer] = { color: 7 }; });
    this.raw = this.raw.filter(r => !done.has(r)); const n = { SPLINE: (this.unsupported.SPLINE || 0) - todo.length }; if (n.SPLINE > 0) this.unsupported.SPLINE = n.SPLINE; else delete this.unsupported.SPLINE;
    const m = "SPLINE approximated as polyline at tolerance " + tol + " (" + todo.length + "); saved as LWPOLYLINE, the original spline is not kept"; this.loss = (this.loss || []).filter(x => !/^SPLINE approximated/.test(x)); this.loss.push(m);
    const lim = "tolerance " + tol + " is in drawing units (the unit of this file); rule = curve midpoint within tolerance of each chord, NOT a guaranteed maximum deviation";
    return ["SPLINE -> polyline: " + todo.length + " converted" + (skipped.length ? ", " + skipped.length + " left as SPLINE (" + skipped.map(x => x.why).join("; ") + ")" : ""), lim, "marked approximated (LIST shows it); normal DXF save is now blocked until you save a reduced copy"];
  }
  pline(pts, closed) { if (pts.length < 2) throw new Error("PLINE needs 2+ points"); this.push(); return this.add({ t: "PLINE", pts, closed: !!closed }).id; }
  circle(c, r) { if (!(r > 0)) throw new Error("radius must be > 0"); this.push(); return this.add({ t: "CIRCLE", c, r }).id; }
  arc(c, r, a0, a1) { if (!(r > 0)) throw new Error("radius must be > 0"); this.push(); return this.add({ t: "ARC", c, r, a0, a1 }).id; }
  // ELLIPSE: c centre, m major-axis vector from centre, ratio = minor/major (0<ratio<=1), p0/p1 parameters in radians (full = 0..2pi). Point at t: c + m*cos t + ratio*(-my,mx)*sin t.
  ellipse(c, m, ratio, p0, p1) { if (!Array.isArray(c) || !Array.isArray(m) || ![c[0], c[1], m[0], m[1]].every(isFinite)) throw new Error("ELLIPSE needs a centre and a major-axis end point"); if (!(Math.hypot(m[0], m[1]) >= 1e-6)) throw new Error("ELLIPSE major axis must be longer than 0"); if (!(ratio >= 1e-6 && ratio <= 1 + 1e-12)) throw new Error("ELLIPSE ratio must be > 0 and <= 1 (minor / major axis)");
    p0 = p0 == null ? 0 : p0; p1 = p1 == null ? 2 * Math.PI : p1; if (!isFinite(p0) || !isFinite(p1)) throw new Error("ELLIPSE start/end must be numbers"); const e = { t: "ELLIPSE", c: [c[0], c[1]], m: [m[0], m[1]], ratio: Math.min(1, ratio), p0, p1 }; if (!ellNorm(e)) throw new Error("ELLIPSE start and end angles must differ"); this.push(); return this.add(e).id; }
  text(p, h, s) { if (!(h > 0)) throw new Error("height must be > 0"); this.push(); return this.add({ t: "TEXT", p, h, s }).id; }
  erase(ids) { this.push(); ids.forEach(i => this.get(i)); this._refreshDimensions(); this.ents = this.ents.filter(e => !ids.includes(e.id)); this._refreshDimensions(); }
  xf(ids, f, copy, meta) { // apply point transform f to entities (copy creates new ones)
    const src = ids.map(i => this.get(i)), selected = new Set(src.map(e => e.handle).filter(Boolean)); if (src.some(e => e.t === "DIM") && !meta) throw new Error("associative DIM supports MOVE/COPY only in this version");
    this.push(); this._refreshDimensions(); const out = [], remap = new Map();
    if (copy) {
      const clones = src.map(e => { const n = JSON.parse(JSON.stringify(e)); if (n.t !== "DIM") mapPts(n, f, this.rotAng); delete n.id; delete n.handle; const q = this.add(n); out.push(q.id); if (e.handle && !q.handle) q.handle = this.newHandle(); if (e.handle && q.handle) remap.set(e.handle, q.handle); return { old: e, entity: q }; });
      clones.forEach(({ old, entity }) => { if (entity.t !== "DIM") return; const hadCopiedRef = old.refs.some(r => remap.has(r.handle)); entity.refs = entity.refs.map(r => Object.assign({}, r, remap.has(r.handle) ? { handle: remap.get(r.handle) } : {})); if (!hadCopiedRef && meta && meta.translation) { const info = this.resolveDimension(old.id), p = info.points; if (p) { /* RC70: offset axis by kind, same rule as MOVE */ if (entity.kind === "horizontal") entity.offset += meta.translation[1]; else if (entity.kind === "vertical") entity.offset += meta.translation[0]; else { const n = [-(p[1][1] - p[0][1]), p[1][0] - p[0][0]], L = Math.hypot(n[0], n[1]) || 1; entity.offset += (meta.translation[0] * n[0] + meta.translation[1] * n[1]) / L; } } } });
      this._refreshDimensions(); return out;
    }
    src.forEach(e => { if (e.t === "DIM") { if (!e.refs.some(r => selected.has(r.handle)) && meta && meta.translation) { const info = this.resolveDimension(e.id), p = info.points; if (p) { /* RC70: the offset axis follows the kind (horizontal: Y, vertical: X, aligned: perpendicular), as dimensionGeometry uses it */ if (e.kind === "horizontal") e.offset += meta.translation[1]; else if (e.kind === "vertical") e.offset += meta.translation[0]; else { const n = [-(p[1][1] - p[0][1]), p[1][0] - p[0][0]], L = Math.hypot(n[0], n[1]) || 1; e.offset += (meta.translation[0] * n[0] + meta.translation[1] * n[1]) / L; } } } } else { const n = JSON.parse(JSON.stringify(e)); mapPts(n, f, this.rotAng); Object.assign(e, n, { id: e.id }); } out.push(e.id); });
    this._refreshDimensions(); return out;
  }
  array(ids, rows, cols, dx, dy) { rows = Math.round(rows); cols = Math.round(cols); if (!(rows >= 1 && cols >= 1) || rows * cols > 400) throw new Error("array size must be 1..400 items"); if (!ids.length) throw new Error("select entities first"); ids.forEach(i => this.get(i));
    const n0 = this.undoS.length; const out = []; for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { if (!r && !c) continue; this.xf(ids, p => [p[0] + c * dx, p[1] + r * dy], true).forEach(i => out.push(i)); }
    this.undoS.length = Math.min(this.undoS.length, n0 + 1); return out; }
  move(ids, dx, dy, copy) { this.rotAng = 0; return this.xf(ids, p => [p[0] + dx, p[1] + dy], copy, { translation: [dx, dy] }); }
  rotate(ids, base, deg, copy) { const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a); this.rotAng = deg;
    return this.xf(ids, p => { const x = p[0] - base[0], y = p[1] - base[1]; return [base[0] + x * c - y * s, base[1] + x * s + y * c]; }, copy); }
  scale(ids, base, k) { if (!(k > 0)) throw new Error("scale must be > 0"); this.rotAng = 0; this.push(); this.pop = true;
    ids.forEach(i => { const e = this.get(i); mapPts(e, p => [base[0] + (p[0] - base[0]) * k, base[1] + (p[1] - base[1]) * k], 0); if (e.r) e.r *= k; if (e.h) e.h *= k; if (e.t === "INSERT") e.s = (e.s || 1) * k; }); this.undoS.length; }
  defineBlock(name, base, ids) { if (!/^[A-Za-z0-9_$\-\u0600-\u06FF]{1,31}$/.test(name || "")) throw new Error("bad block name: " + name); if (this.blocks[name]) throw new Error("block exists: " + name); if (!ids.length) throw new Error("block needs selected entities");
    const src = ids.map(i => this.get(i)); if (src.some(e => e.t === "INSERT")) throw new Error("nested blocks not supported: explode first"); this.push();
    const ents = src.map(e => { const n = JSON.parse(JSON.stringify(e)); delete n.id; return n; }); this.blocks = Object.assign({}, this.blocks, { [name]: { base: base.slice(), ents } });
    const set = new Set(ids); this.ents = this.ents.filter(e => !set.has(e.id)); return this.add({ t: "INSERT", name, p: base.slice(), s: 1, rot: 0 }).id; }
  layerSet(name, o) { if (!this.layers[name]) throw new Error(name == null ? "layer name is missing" : "unknown layer: " + name); if (o.color != null && !(o.color >= 1 && o.color <= 255)) throw new Error("bad color: " + o.color); if ((o.off || o.frz) && name === this.cur) throw new Error("cannot turn off the current layer"); chkLt(o.lt); chkLw(o.lw); this.push(); const L = Object.assign({}, this.layers[name]); if (o.color != null) { L.color = o.color; delete L.rgb; } if (o.off != null) { if (o.off) L.off = true; else { delete L.off; delete L.frz; } } if (o.frz != null) { if (o.frz) { L.frz = true; L.off = true; } else { delete L.frz; delete L.off; } } if (o.lock != null) { if (o.lock) L.lock = true; else delete L.lock; } if (o.lt !== undefined) { if (o.lt) L.lt = o.lt; else delete L.lt; } if (o.lw !== undefined) { if (o.lw === null || o.lw === "") delete L.lw; else L.lw = +o.lw; } this.layers = Object.assign({}, this.layers, { [name]: L }); }
  setProps(ids, o) { if (!ids.length) throw new Error("select entities first"); if (o.layer != null && !this.layers[o.layer]) throw new Error(o.layer == null ? "layer name is missing" : "unknown layer: " + o.layer); if (o.col != null && o.col !== "" && !(o.col >= 1 && o.col <= 255)) throw new Error("bad color: " + o.col); chkLt(o.lt); chkLw(o.lw); this.push(); ids.forEach(i => { const e = this.get(i); if (o.layer != null) e.layer = o.layer; if (o.col !== undefined) { if (o.col === null || o.col === "") delete e.col; else e.col = +o.col; } if (o.lt !== undefined) { if (o.lt) e.lt = o.lt; else delete e.lt; } if (o.lw !== undefined) { if (o.lw === null || o.lw === "") delete e.lw; else e.lw = +o.lw; } }); }
  // FILLET / CHAMFER between two straight LINEs. The kept side of each line is the one nearest its pick point (or the longer side when no pick is given).
  _corner(i1, i2, pk1, pk2) { const A = this.get(i1), B = this.get(i2); if (A.t !== "LINE" || B.t !== "LINE") throw new Error("FILLET/CHAMFER work on two LINEs only"); if (A.z || B.z) throw new Error("FILLET/CHAMFER are refused for lines with an elevation (Z): the new arc or line would lose it"); if (i1 === i2) throw new Error("pick two different lines");
    const ua = [A.b[0] - A.a[0], A.b[1] - A.a[1]], ub = [B.b[0] - B.a[0], B.b[1] - B.a[1]], cr = ua[0] * ub[1] - ua[1] * ub[0]; if (Math.abs(cr) < 1e-9 * Math.hypot(...ua) * Math.hypot(...ub)) throw new Error("lines are parallel");
    const t = ((B.a[0] - A.a[0]) * ub[1] - (B.a[1] - A.a[1]) * ub[0]) / cr, X = [A.a[0] + ua[0] * t, A.a[1] + ua[1] * t];
    const keep = (L, pk) => { const da = Math.hypot(L.a[0] - X[0], L.a[1] - X[1]), db = Math.hypot(L.b[0] - X[0], L.b[1] - X[1]); let useB; if (pk) useB = Math.hypot(L.b[0] - pk[0], L.b[1] - pk[1]) < Math.hypot(L.a[0] - pk[0], L.a[1] - pk[1]); else useB = db > da; const far = useB ? L.b : L.a, d = useB ? db : da; if (d < EPS) throw new Error("line ends at the corner"); return { useB, far, d, u: [(far[0] - X[0]) / d, (far[1] - X[1]) / d] }; };
    return { A, B, X, ka: keep(A, pk1), kb: keep(B, pk2) }; }
  _setEnd(L, k, p) { if (k.useB) L.a = p; else L.b = p; }
  fillet(i1, i2, r, pk1, pk2) { if (!(r >= 0)) throw new Error("radius must be >= 0"); const { A, B, X, ka, kb } = this._corner(i1, i2, pk1, pk2); const dot = ka.u[0] * kb.u[0] + ka.u[1] * kb.u[1], phi = Math.acos(Math.max(-1, Math.min(1, dot)));
    if (phi < 1e-6 || phi > Math.PI - 1e-6) throw new Error("lines are parallel"); const tl = r === 0 ? 0 : r / Math.tan(phi / 2); if (tl > ka.d - EPS || tl > kb.d - EPS) throw new Error("fillet radius too large for these lines (it would leave a zero-length line)"); this.push();
    const TA = [X[0] + ka.u[0] * tl, X[1] + ka.u[1] * tl], TB = [X[0] + kb.u[0] * tl, X[1] + kb.u[1] * tl]; this._setEnd(A, ka, TA); this._setEnd(B, kb, TB); if (r === 0) return [];
    const bx = ka.u[0] + kb.u[0], by = ka.u[1] + kb.u[1], bl = Math.hypot(bx, by), cd = r / Math.sin(phi / 2), c = [X[0] + bx / bl * cd, X[1] + by / bl * cd];
    let a1 = Math.atan2(TA[1] - c[1], TA[0] - c[0]) * 180 / Math.PI, a2 = Math.atan2(TB[1] - c[1], TB[0] - c[0]) * 180 / Math.PI; let sw = ((a2 - a1) % 360 + 360) % 360; if (sw > 180) { const t = a1; a1 = a2; a2 = t; }
    const n = norm360; return [this.add({ t: "ARC", c, r, a0: n(a1), a1: n(a2), layer: A.layer }).id]; }
  chamfer(i1, i2, d1, d2, pk1, pk2) { if (!(d1 >= 0 && d2 >= 0)) throw new Error("distance must be >= 0"); const { A, B, X, ka, kb } = this._corner(i1, i2, pk1, pk2); if (d1 > ka.d - EPS || d2 > kb.d - EPS) throw new Error("chamfer distance too large for these lines (it would leave a zero-length line)"); this.push();
    const TA = [X[0] + ka.u[0] * d1, X[1] + ka.u[1] * d1], TB = [X[0] + kb.u[0] * d2, X[1] + kb.u[1] * d2]; this._setEnd(A, ka, TA); this._setEnd(B, kb, TB); if (d1 === 0 && d2 === 0) return []; return [this.add({ t: "LINE", a: TA, b: TB, layer: A.layer }).id]; }
  _explodePl(e) { this.push(); const n = e.pts.length, m = e.closed ? n : n - 1, out = [], lay = e.layer, extra = {}; if (e.col != null) extra.col = e.col; if (e.lt) extra.lt = e.lt; if (e.lw != null) extra.lw = e.lw; this.ents = this.ents.filter(x => x.id !== e.id);
    for (let i = 0; i < m; i++) { const p = e.pts[i], q = e.pts[(i + 1) % n], b = bz(p, q, (e.bul && e.bul[i]) || 0);
      if (Math.abs(b) < 1e-12) { if (Math.hypot(q[0] - p[0], q[1] - p[1]) < EPS) continue; out.push(this.add(Object.assign({ t: "LINE", a: p.slice(), b: q.slice(), layer: lay }, extra)).id); }
      else { const A = bulgeArc(p, q, b), a0 = A.a0 * 180 / Math.PI, a1 = (A.a0 + A.th) * 180 / Math.PI; out.push(this.add(Object.assign({ t: "ARC", c: A.c, r: A.r, a0: norm360(b > 0 ? a0 : a1), a1: norm360(b > 0 ? a1 : a0), layer: lay }, extra)).id); } }
    return out; }
  // JOIN straight LINEs and straight open/closed PLINEs that meet end to end into one PLINE (a single chain only).
  join(ids, tol) { tol = tol || 1e-6; if (ids.length < 2) throw new Error("JOIN needs 2+ entities"); const es = ids.map(i => this.get(i)); if (es.some(e => e.z)) throw new Error("JOIN is refused for lines with an elevation (Z): a polyline has no elevation here"); if (es.some(e => !(e.t === "LINE" || (e.t === "PLINE" && !e.closed && !(e.bul && e.bul.some(b => Math.abs(b) > 1e-12)))))) throw new Error("JOIN works on LINEs and straight open polylines only");
    const lay = es[0].layer; if (es.some(e => e.layer !== lay)) throw new Error("JOIN needs entities on the same layer"); const seg = es.map(e => e.t === "LINE" ? [e.a.slice(), e.b.slice()] : e.pts.map(p => p.slice()));
    const eq = (p, q) => Math.hypot(p[0] - q[0], p[1] - q[1]) <= tol; let chain = seg.shift().slice(); let guard = 0;
    while (seg.length && guard++ < 10000) { let k = -1, mode = 0; for (let i = 0; i < seg.length; i++) { const s0 = seg[i][0], s1 = seg[i][seg[i].length - 1], c0 = chain[0], c1 = chain[chain.length - 1]; if (eq(c1, s0)) { k = i; mode = 1; break; } if (eq(c1, s1)) { k = i; mode = 2; break; } if (eq(c0, s1)) { k = i; mode = 3; break; } if (eq(c0, s0)) { k = i; mode = 4; break; } }
      if (k < 0) throw new Error("JOIN: entities do not form one connected chain"); let sg = seg.splice(k, 1)[0]; if (mode === 2 || mode === 4) sg = sg.slice().reverse(); if (mode === 1 || mode === 2) chain = chain.concat(sg.slice(1)); else chain = sg.slice(0, -1).concat(chain); }
    let closed = false; if (chain.length > 2 && eq(chain[0], chain[chain.length - 1])) { chain.pop(); closed = true; }
    this.push(); const set = new Set(ids); this.ents = this.ents.filter(e => !set.has(e.id)); const id = this.add({ t: "PLINE", pts: chain, closed, layer: lay }).id; return id; }
  // STRETCH: points inside the window move by (dx,dy); entities fully inside move whole. Arcs/circles/text/inserts move only when fully inside. Bulges keep their value (arc shape follows the new chord).
  stretch(p1, p2, dx, dy) { const x0 = Math.min(p1[0], p2[0]), x1 = Math.max(p1[0], p2[0]), y0 = Math.min(p1[1], p2[1]), y1 = Math.max(p1[1], p2[1]); const inn = p => p[0] >= x0 && p[0] <= x1 && p[1] >= y0 && p[1] <= y1; const mv = p => [p[0] + dx, p[1] + dy]; let n = 0; this.push();
    this.ents.forEach(e => { if (this.layers[e.layer] && this.layers[e.layer].off) return; if (e.t === "LINE") { const a = inn(e.a), b = inn(e.b); if (a) e.a = mv(e.a); if (b) e.b = mv(e.b); if (a || b) n++; }
      else if (e.t === "PLINE" || e.t === "HATCH") { let any = false; e.pts = e.pts.map(p => { if (inn(p)) { any = true; return mv(p); } return p; }); if (any) n++; }
      else if (e.t === "CIRCLE" || e.t === "ARC") { if (inn(e.c) && inn([e.c[0] - e.r, e.c[1] - e.r]) && inn([e.c[0] + e.r, e.c[1] + e.r])) { e.c = mv(e.c); n++; } }
      else if (e.t === "TEXT" || e.t === "INSERT") { if (inn(e.p)) { e.p = mv(e.p); n++; } } });
    if (!n) { this.undoS.pop(); throw new Error("nothing to stretch in that window"); } this._refreshDimensions(); return n; }
  // MATCHPROP: copy layer, colour and linetype from a source entity onto targets.
  matchProps(src, ids) { const e = this.get(src); if (!e) throw new Error("MATCHPROP: source not found"); const t = ids.filter(i => i !== src); if (!t.length) throw new Error("select entities first"); this.setProps(t, { layer: e.layer, col: e.col == null ? null : e.col, lt: e.lt || "", lw: e.lw == null ? null : e.lw }); return t.length; }
  // LEVELS (manasib): a level is a set of layers named "<level>_E<elev>_<BASE>" (no underscore in the level name). Stored as layers, so DXF keeps it.
  levels() { const R = /^([^_]+)_E([+-]?\d+(?:\.\d+)?)_(.+)$/, out = {}; Object.keys(this.layers).forEach(n => { const m = R.exec(n); if (m) { const o = out[m[1]] || (out[m[1]] = { name: m[1], elev: +m[2], layers: [] }); o.layers.push(n); } }); return Object.values(out).sort((a, b) => a.elev - b.elev || (a.name < b.name ? -1 : 1)); }
  levelLayer(level, base) { const L = this.levels().find(l => l.name === level); if (!L) throw new Error(level == null ? "level name is missing" : "unknown level: " + level); const e = (L.elev < 0 ? "-" : "+") + Math.abs(L.elev); return level + "_E" + e + "_" + base; }
  addLevel(name, elev) { name = String(name || "").trim(); if (!/^[A-Za-z0-9\u0600-\u06FF\-]{1,12}$/.test(name)) throw new Error("bad level name"); if (!isFinite(elev) || Math.abs(elev) > 2000) throw new Error("bad elevation"); if (this.levels().some(l => l.name === name)) throw new Error("level exists: " + name); this.push(); const e = (elev < 0 ? "-" : "+") + Math.abs(+elev); const set = [["WALL", 7], ["COL", 1], ["BEAM", 5], ["SLAB", 8], ["DOOR", 3], ["WIN", 4], ["FURN", 6], ["DIM", 2], ["TEXT", 7]]; set.forEach(([b, c]) => { this.layers[name + "_E" + e + "_" + b] = { color: c }; }); this.lvColor(name); this._lvSync(); this._legendRefresh(); return name; }
  // Activate a level: only its layers are visible (other levels' layers off), current layer = its WALL layer. null = show all levels.
  setLevel(name) { const Ls = this.levels(); if (name != null && !Ls.some(l => l.name === name)) throw new Error(name == null ? "level name is missing" : "unknown level: " + name); this.push(); Ls.forEach(l => l.layers.forEach(n => { this.layers[n].off = !(name == null || l.name === name); if (!this.layers[n].off) delete this.layers[n].off; })); if (name != null) { const L = Ls.find(l => l.name === name); this.cur = L.layers.find(n => /_WALL$/.test(n)) || L.layers[0]; } return name; }
  // Show several levels at once (names array); others hidden. Empty/null = all.
  setLevels(names) { const Ls = this.levels(); names = names && names.length ? names : null; if (names && names.some(n => !Ls.some(l => l.name === n))) throw new Error("unknown level: " + names.find(n => !Ls.some(l => l.name === n))); this.push(); Ls.forEach(l => l.layers.forEach(n => { if (names == null || names.includes(l.name)) delete this.layers[n].off; else this.layers[n].off = true; })); if (names) { const L = Ls.find(l => l.name === names[0]); this.cur = L.layers.find(n => /_WALL$/.test(n)) || L.layers[0]; } return names; }
  visibleLevels() { const Ls = this.levels(); const vis = Ls.filter(l => l.layers.some(n => !this.layers[n].off)).map(l => l.name); return vis.length === Ls.length ? null : vis; }
  activeLevel() { const Ls = this.levels(); if (!Ls.length) return null; const vis = Ls.filter(l => l.layers.some(n => !this.layers[n].off)); const hid = Ls.filter(l => !vis.includes(l)); return vis.length === 1 && hid.length ? vis[0].name : null; }
  levelOf(layer) { const m = /^([^_]+)_E[+-]?\d+(?:\.\d+)?_/.exec(layer); return m ? m[1] : null; }
  // Move entities to a level: layer becomes the level's layer with the same base name (base = old layer name, or the part after the level prefix).
  toLevel(ids, level) { if (!ids.length) throw new Error("select entities first"); const L = this.levels().find(l => l.name === level); if (!L) throw new Error(level == null ? "level name is missing" : "unknown level: " + level); this.push(); const R = /^[^_]+_E[+-]?\d+(?:\.\d+)?_(.+)$/; const e = (L.elev < 0 ? "-" : "+") + Math.abs(L.elev); ids.forEach(i => { const x = this.get(i), m = R.exec(x.layer), base = m ? m[1] : x.layer, nn = level + "_E" + e + "_" + base; if (!this.layers[nn]) { const src = this.layers[x.layer] || {}; this.layers[nn] = { color: src.color || 7 }; if (src.lt) this.layers[nn].lt = src.lt; } x.layer = nn; }); this._lvSync(); this._legendRefresh(); return ids.length; }
  // Level colours are a VIEW aid (drawn over entity/layer colour); entities and layers are never recoloured. Not stored in DXF: re-assigned in elevation order on reopen.
  lvColor(name) { const P = [1, 3, 5, 6, 2, 4, 9, 8]; if (!this.lvcol) this.lvcol = {}; if (this.lvcol[name] == null) { const used = new Set(Object.values(this.lvcol)); const i = this.levels().findIndex(l => l.name === name); let c = P.find(x => !used.has(x)); if (c == null) c = P[(i < 0 ? 0 : i) % P.length]; this.lvcol[name] = c; } return this.lvcol[name]; }
  _lvSync() { Object.keys(this.layers).forEach(n => { if (/^LVCOLOR_/.test(n)) delete this.layers[n]; }); this.levels().forEach(l => { this.layers["LVCOLOR_" + l.name + "_" + this.lvColor(l.name)] = { color: this.lvColor(l.name) }; }); }
  _lvLoad() { this.lvcol = {}; Object.keys(this.layers).forEach(n => { const m = /^LVCOLOR_([^_]+)_(\d+)$/.exec(n); if (m) this.lvcol[m[1]] = +m[2]; }); }
  _legendRefresh() { const L = this.ents.filter(e => e.layer === "LEGEND"); if (L.length && this.levels().length) this.levelLegend(null, null, true); }
  setLevelColor(name, c) { if (!this.levels().some(l => l.name === name)) throw new Error(name == null ? "level name is missing" : "unknown level: " + name); if (!(c >= 1 && c <= 255)) throw new Error("bad color: " + c); this.push(); this.lvcol[name] = +c; this._lvSync(); this._legendRefresh(); }
  setLevelView(on) { this.push(); this.lvView = !!on; this._lvSync(); }
  // Colour legend / level table drawn into the drawing on layer LEGEND: header + one row per level (name, elevation, colour name, entity count).
  levelLegend(p, h, inner) { const Ls = this.levels(); if (!Ls.length) throw new Error("no levels"); const old = this.ents.filter(e => e.layer === "LEGEND"); if (old.length) { const bb = old.map(e => this.bbox(e)).filter(Boolean); if (!p) p = [Math.min(...bb.map(b => b[0])), Math.max(...bb.map(b => b[3]))]; if (!h) { const tx = old.find(e => e.t === "TEXT"); if (tx) h = tx.h; } this.ents = this.ents.filter(e => e.layer !== "LEGEND"); } if (!p) throw new Error("legend position needed"); h = h || 0.25; if (!inner) { const keepEnts = this.ents; this.ents = old.concat(keepEnts); this.push(); this.ents = keepEnts; } const N = { 1: "Red", 2: "Yellow", 3: "Green", 4: "Cyan", 5: "Blue", 6: "Magenta", 7: "White", 8: "Grey", 9: "Light grey" }; this._lvSync(); const keep = this.cur; if (!this.layers.LEGEND) this.layers.LEGEND = { color: 7 }; this.cur = "LEGEND"; const cw = [h * 7, h * 9, h * 9, h * 7], rh = h * 1.8, rows = [["LEVEL", "ELEV m", "COLOUR", "COUNT"]].concat(Ls.map(l => [l.name, (l.elev >= 0 ? "+" : "") + l.elev.toFixed(2), N[this.lvColor(l.name)] || ("ACI " + this.lvColor(l.name)), String(this.ents.filter(e => this.levelOf(e.layer) === l.name).length)])); const W = cw.reduce((a, b) => a + b, 0), H = rows.length * rh, ids = [];
    for (let r = 0; r <= rows.length; r++) ids.push(this.add({ t: "LINE", a: [p[0], p[1] - r * rh], b: [p[0] + W, p[1] - r * rh] }).id);
    let x = p[0]; for (let c = 0; c <= cw.length; c++) { ids.push(this.add({ t: "LINE", a: [x, p[1]], b: [x, p[1] - H] }).id); x += cw[c] || 0; }
    rows.forEach((row, r) => { let x = p[0]; row.forEach((v, c) => { const e = this.add({ t: "TEXT", p: [x + h * 0.4, p[1] - (r + 1) * rh + h * 0.45], h: h, s: v }); if (r > 0 && c === 2) e.col = this.lvColor(Ls[r - 1].name); ids.push(e.id); x += cw[c]; }); });
    this.cur = keep; return ids.length; }
  insert(name, p, s, rot) { if (!this.blocks[name]) throw new Error("unknown block: " + name); s = s == null ? 1 : s; if (!(s > 0)) throw new Error("scale must be > 0"); this.push(); return this.add({ t: "INSERT", name, p, s, rot: rot || 0 }).id; }
  explode(id) { const e = this.get(id); if (e.t === "PLINE") return this._explodePl(e); if (e.t !== "INSERT") throw new Error("EXPLODE works on block inserts and polylines only"); { const seen = new Set(), hasRaw = (n, dp) => { if (seen.has(n) || dp > 24) return null; seen.add(n); const b = this.blocks[n]; if (!b) return null; if (b.raw && b.raw.length) return b.raw[0].type; for (const x of b.ents) if (x.t === "INSERT") { const r = hasRaw(x.name, dp + 1); if (r) return r; } return null; }; const rt = hasRaw(e.name, 0); if (rt) throw new Error("EXPLODE refused: block " + e.name + " holds kept " + rt + " records that cannot be exploded here (they would be lost)"); } this.push(); CURB = this.blocks; const fl = flat(e); this.ents = this.ents.filter(x => x.id !== id); return fl.map(n => { delete n.id; return this.add(n).id; }); }
  mirror(ids, p1, p2, copy) { if (ids.some(i => this.get(i).t === "INSERT")) throw new Error("MIRROR of block inserts not supported: explode first"); const dx = p2[0] - p1[0], dy = p2[1] - p1[1], d2 = dx * dx + dy * dy; if (d2 < EPS) throw new Error("mirror axis is a point");
    this.rotAng = 0; const ids2 = this.xf(ids, p => { const t = ((p[0] - p1[0]) * dx + (p[1] - p1[1]) * dy) / d2, fx = p1[0] + t * dx, fy = p1[1] + t * dy; return [2 * fx - p[0], 2 * fy - p[1]]; }, copy);
    ids2.forEach(i => { const e = this.get(i); if (e.t === "PLINE" && e.bul) e.bul = e.bul.map(b => -b); if (e.t === "ARC") { const ang = Math.atan2(dy, dx) * 180 / Math.PI; const n0 = 2 * ang - e.a1, n1 = 2 * ang - e.a0; e.a0 = norm360(n0); e.a1 = norm360(n1); } });
    return ids2; }
  offset(id, dist, side) { // side +1 left of direction / outside for circle; LINE, PLINE, CIRCLE, ARC
    const e = this.get(id); this.push();
    if (e.t === "LINE") { const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1], L = Math.hypot(dx, dy); if (L < EPS) throw new Error("zero-length line");
      const nx = -dy / L * dist * side, ny = dx / L * dist * side; return this.add({ t: "LINE", a: [e.a[0] + nx, e.a[1] + ny], b: [e.b[0] + nx, e.b[1] + ny], layer: e.layer, ...(e.z ? { z: e.z } : {}) }).id; }
    if (e.t === "PLINE") { if (e.bul && e.bul.some(b => Math.abs(b) > 1e-12)) { let r; try { r = offsetArcPline(e, dist, side); } catch (er) { this.undoS.pop(); throw er; } const nn = JSON.parse(JSON.stringify(e)); nn.pts = r.pts; nn.bul = r.bul; nn.id = this.nid++; this.ents.push(nn); return nn.id; }
      const P = e.pts, n = P.length, m = e.closed ? n : n - 1, L = [];
      for (let i = 0; i < m; i++) { const p = P[i], q = P[(i + 1) % n], dx = q[0] - p[0], dy = q[1] - p[1], l = Math.hypot(dx, dy); if (l < EPS) { this.undoS.pop(); throw new Error("zero-length segment"); } const nx = -dy / l * dist * side, ny = dx / l * dist * side; L.push([[p[0] + nx, p[1] + ny], [dx / l, dy / l]]); }
      const X = (a, b) => { const c = a[1][0] * b[1][1] - a[1][1] * b[1][0]; if (Math.abs(c) < 1e-9) return null; const t = ((b[0][0] - a[0][0]) * b[1][1] - (b[0][1] - a[0][1]) * b[1][0]) / c; return [a[0][0] + a[1][0] * t, a[0][1] + a[1][1] * t]; };
      const out = []; for (let i = 0; i < n; i++) { if (!e.closed && i === 0) { out.push(L[0][0]); continue; } if (!e.closed && i === n - 1) { const l = L[m - 1], q = P[n - 1]; out.push([q[0] + (l[0][0] - P[n - 2][0]), q[1] + (l[0][1] - P[n - 2][1])]); continue; }
        const a = L[(i - 1 + m) % m], b = L[i % m], x = X(a, b); out.push(x || b[0]); }
      const nn = JSON.parse(JSON.stringify(e)); nn.pts = out; nn.id = this.nid++; this.ents.push(nn); return nn.id; }
    if (e.t === "CIRCLE" || e.t === "ARC") { const r = e.r + dist * side; if (!(r > 0)) throw new Error("offset radius would be <= 0"); const n = JSON.parse(JSON.stringify(e)); n.r = r; n.id = this.nid++; this.ents.push(n); return n.id; }
    this.undoS.pop(); throw new Error("OFFSET supports LINE, PLINE (straight), CIRCLE, ARC only (not " + e.t + ")");
  }
  _bseg(bids) { const S = []; bids.forEach(b => segs(this.get(b)).forEach(x => S.push(x))); return S; }
  // TRIM a LINE at boundary LINE/PLINE segments; removes the part under the pick point. Returns id(s) kept.
  trim(id, pick, bids) {
    const e = this.get(id); if (e.t !== "LINE") throw new Error("TRIM supports LINE targets only (not " + e.t + ")"); if (bids.some(b => this.get(b).t === "ELLIPSE")) throw new Error("TRIM does not support an ELLIPSE as a cutting edge");
    const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1], L2 = dx * dx + dy * dy; if (L2 < EPS) throw new Error("zero-length line");
    const ts = []; this._bseg(bids.filter(b => b !== id)).forEach(sg => { const p = segInt([e.a, e.b], sg); if (p) { const t = ((p[0] - e.a[0]) * dx + (p[1] - e.a[1]) * dy) / L2; if (t > 1e-9 && t < 1 - 1e-9) ts.push(t); } });
    if (!ts.length) throw new Error("no boundary crosses the line inside it");
    ts.sort((a, b) => a - b); const tp = Math.max(0, Math.min(1, ((pick[0] - e.a[0]) * dx + (pick[1] - e.a[1]) * dy) / L2));
    let lo = 0, hi = 1; ts.forEach(t => { if (t <= tp) lo = Math.max(lo, t); if (t >= tp) hi = Math.min(hi, t); });
    this.push(); const pt = t => [e.a[0] + dx * t, e.a[1] + dy * t], a0 = e.a, b0 = e.b, keep = [];
    if (lo > 0 && hi < 1) { e.a = a0; e.b = pt(lo); const n = JSON.parse(JSON.stringify(e)); n.a = pt(hi); n.b = b0; n.id = this.nid++; this.ents.push(n); keep.push(e.id, n.id); }
    else if (lo > 0) { e.b = pt(lo); keep.push(e.id); } else if (hi < 1) { e.a = pt(hi); keep.push(e.id); }
    else { this.ents = this.ents.filter(x => x.id !== id); }
    return keep;
  }
  // EXTEND the end of a LINE nearest the pick to the first boundary segment hit along its direction
  extend(id, pick, bids) {
    const e = this.get(id); if (e.t !== "LINE") throw new Error("EXTEND supports LINE targets only (not " + e.t + ")"); if (bids.some(b => this.get(b).t === "ELLIPSE")) throw new Error("EXTEND does not support an ELLIPSE as a boundary edge");
    const dA = Math.hypot(pick[0] - e.a[0], pick[1] - e.a[1]), dB = Math.hypot(pick[0] - e.b[0], pick[1] - e.b[1]), endB = dB <= dA;
    const from = endB ? e.b : e.a, to = endB ? e.a : e.b, ux = from[0] - to[0], uy = from[1] - to[1], L = Math.hypot(ux, uy); if (L < EPS) throw new Error("zero-length line");
    const R = 1e7, far = [from[0] + ux / L * R, from[1] + uy / L * R]; let best = null, bt = 1e300;
    this._bseg(bids.filter(b => b !== id)).forEach(sg => { const p = segInt([from, far], sg); if (p) { const t = Math.hypot(p[0] - from[0], p[1] - from[1]); if (t > 1e-9 && t < bt) { bt = t; best = p; } } });
    if (!best) throw new Error("no boundary found in that direction");
    this.push(); if (endB) e.b = best; else e.a = best; return id;
  }
  // Geometric quantities per layer (drawing units). No prices, no material assumptions.
  boq() {
    const R = {}; const L = n => R[n] || (R[n] = { hidden: !!(this.layers[n] && this.layers[n].off), layer: n, lines: 0, length: 0, closedPlines: 0, area: 0, circles: 0, circleArea: 0, arcs: 0, arcLength: 0, texts: 0 });
    CURB = this.blocks; this.ents.forEach(e0 => { if (e0.t === "INSERT") { const r0 = L(e0.layer); r0.inserts = (r0.inserts || 0) + 1; } }); this.ents.forEach(e0 => flat(e0).forEach(e => { const r = L(e.layer);
      if (e.t === "LINE") { r.lines++; r.length += Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]); }
      else if (e.t === "PLINE") { r.length += plLength(e);
        if (e.closed && e.pts.length >= 3) { r.closedPlines++; const si = selfInt(e.pts, e.bul); if (si === 1) r.invalidAreas = (r.invalidAreas || 0) + 1; else { if (si === -1) r.uncheckedAreas = (r.uncheckedAreas || 0) + 1; r.area += plArea(e); } } else r.lines++; }
      else if (e.t === "CIRCLE") { r.circles++; r.circleArea += Math.PI * e.r * e.r; }
      else if (e.t === "ARC") { r.arcs++; let sw = ((e.a1 - e.a0) % 360 + 360) % 360; r.arcLength += e.r * sw * Math.PI / 180; }
      else if (e.t === "HATCH") { r.hatches = (r.hatches || 0) + 1; const si = selfInt(e.pts, null); if (si === 1) r.invalidAreas = (r.invalidAreas || 0) + 1; else { if (si === -1) r.uncheckedAreas = (r.uncheckedAreas || 0) + 1; let a = 0; e.pts.forEach((p, i) => { const q = e.pts[(i + 1) % e.pts.length]; a += p[0] * q[1] - q[0] * p[1]; }); r.hatchArea = (r.hatchArea || 0) + Math.abs(a) / 2; } }
      else if (e.t === "ELLIPSE") { r.ellipses = (r.ellipses || 0) + 1; r.ellipseLength = (r.ellipseLength || 0) + ellLen(e); if (ellFull(e)) r.ellipseArea = (r.ellipseArea || 0) + Math.PI * Math.hypot(e.m[0], e.m[1]) ** 2 * e.ratio; }
      else if (e.t === "TEXT") r.texts++; }));
    return Object.values(R);
  }
  // RC54 "explain the number": for one layer, the entities behind every quantity boq() reports. Same arithmetic as boq(); totals equal boq() to rounding. Items are per top-level entity (a block insert counts its parts together).
  // RC55: stakeout point export. Rows come from polyline vertices and block insertion points of the given entities (top level). Nothing is invented: elevation is null where the entity has none.
  stakePoints(ids, o) {
    o = o || {}; const rows = [], f = x => Number.isFinite(+x) ? +x : null; const es = (ids && ids.length ? ids.map(i => this.get(i)) : this.ents).filter(Boolean);
    es.forEach(e => { const z = e.z == null || e.z === "" ? null : f(e.z);
      if (e.t === "PLINE" && o.pl !== false) e.pts.forEach((p, k) => rows.push({ id: e.id, x: p[0], y: p[1], z: p[2] != null && f(p[2]) != null ? +p[2] : z, desc: e.layer || "", src: "PLINE", k: k + 1 }));
      else if (e.t === "INSERT" && o.ins !== false) rows.push({ id: e.id, x: e.p[0], y: e.p[1], z: e.p[2] != null && f(e.p[2]) != null ? +e.p[2] : z, desc: e.name || "", src: "INSERT", k: 1 }); });
    return rows;
  }
  boqExplain(layer) {
    CURB = this.blocks; const M = {}, r4 = x => +x.toFixed(4); const note = (k, id, t, txt) => { const m = M[k] || (M[k] = { total: 0, items: [], by: {} }); let it = m.by[id]; if (!it) { it = { id, t, v: 0, f: [], n: 0, note: "" }; m.by[id] = it; m.items.push(it); } if (txt) it.note = txt; return [m, it]; };
    const put = (k, id, t, v, f, nt) => { const [m, it] = note(k, id, t, nt); m.total += v; it.v += v; it.n++; if (it.f.length < 3) it.f.push(f); };
    this.ents.forEach(e0 => flat(e0).forEach(e => { if (e.layer !== layer) return; const id = e0.id, T0 = e0.t;
      if (e.t === "LINE") { const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1], v = Math.hypot(dx, dy); put("length", id, T0, v, "hypot(" + r4(dx) + ", " + r4(dy) + ") = " + r4(v)); }
      else if (e.t === "PLINE") { const v = plLength(e); put("length", id, T0, v, e.pts.length + " points" + (e.closed ? ", closed" : "") + ", sum of segment lengths = " + r4(v));
        if (e.closed && e.pts.length >= 3) { const si = selfInt(e.pts, e.bul); if (si === 1) note("area", id, T0, "self-intersecting: area not counted"); else { const a = plArea(e); put("area", id, T0, a, "shoelace over " + e.pts.length + " points" + (e.bul && e.bul.some(b => b) ? " with arc segments" : "") + " = " + r4(a), si === -1 ? "not checked for self-intersection (counted)" : ""); } } }
      else if (e.t === "CIRCLE") { const v = Math.PI * e.r * e.r; put("circleArea", id, T0, v, "pi x r^2 = pi x " + r4(e.r) + "^2 = " + r4(v)); }
      else if (e.t === "ARC") { const sw = ((e.a1 - e.a0) % 360 + 360) % 360, v = e.r * sw * Math.PI / 180; put("arcLength", id, T0, v, "r x sweep x pi/180 = " + r4(e.r) + " x " + r4(sw) + " x pi/180 = " + r4(v)); }
      else if (e.t === "HATCH") { const si = selfInt(e.pts, null); if (si === 1) note("hatchArea", id, T0, "self-intersecting: area not counted"); else { let a = 0; e.pts.forEach((p, i) => { const q = e.pts[(i + 1) % e.pts.length]; a += p[0] * q[1] - q[0] * p[1]; }); const v = Math.abs(a) / 2; put("hatchArea", id, T0, v, "shoelace over " + e.pts.length + " points = " + r4(v), si === -1 ? "not checked for self-intersection (counted)" : ""); } }
      else if (e.t === "ELLIPSE") { const v = ellLen(e); put("ellipseLength", id, T0, v, "ellipse perimeter (numeric) = " + r4(v)); if (ellFull(e)) { const a = Math.PI * Math.hypot(e.m[0], e.m[1]) ** 2 * e.ratio; put("ellipseArea", id, T0, a, "pi x a x b = " + r4(a)); } } }));
    const out = {}; Object.keys(M).forEach(k => { out[k] = { total: M[k].total, items: M[k].items.map(it => ({ id: it.id, t: it.t, v: it.v, n: it.n, f: it.f.slice(), note: it.note })) }; }); return out;
  }
  // ---- window / crossing selection, exploded linear dimension, solid hatch ----
  bbox(e) { const P = []; if (e.t === "LINE") P.push(e.a, e.b); else if (e.t === "PLINE") plSegs(e).forEach(q => P.push(q[0], q[1])); else if (e.t === "DIM") { const d = this.dimensionGeometry(e.id); (d.lines || []).forEach(q => P.push(q[0], q[1])); } else if (e.t === "HATCH") P.push(...e.pts); else if (e.t === "INSERT") { flat(e).forEach(x => { const b = this.bbox(x); if (b) P.push([b[0], b[1]], [b[2], b[3]]); }); } else if (e.t === "ELLIPSE") { const b = ellBox(e); P.push([b[0], b[1]], [b[2], b[3]]); } else if (e.t === "CIRCLE" || e.t === "ARC") { P.push([e.c[0] - e.r, e.c[1] - e.r], [e.c[0] + e.r, e.c[1] + e.r]); } else if (e.t === "TEXT") { P.push(e.p, [e.p[0] + e.h * 0.6 * (e.s || "").length, e.p[1] + e.h]); } else return null;
    return [Math.min(...P.map(p => p[0])), Math.min(...P.map(p => p[1])), Math.max(...P.map(p => p[0])), Math.max(...P.map(p => p[1]))]; }
  // p1 -> p2 to the right = window (fully inside); to the left = crossing (touches). Arc/circle use their full-circle box (conservative).
  selectWindow(p1, p2, mode) { const crossing = mode === "crossing" ? true : mode === "window" ? false : p2[0] < p1[0], x0 = Math.min(p1[0], p2[0]), x1 = Math.max(p1[0], p2[0]), y0 = Math.min(p1[1], p2[1]), y1 = Math.max(p1[1], p2[1]);
    return this.ents.filter(e => { if (this.layers[e.layer] && this.layers[e.layer].off) return false; const b = this.bbox(e); if (!b) return false;
      return crossing ? !(b[2] < x0 || b[0] > x1 || b[3] < y0 || b[1] > y1) : (b[0] >= x0 && b[2] <= x1 && b[1] >= y0 && b[3] <= y1); }).map(e => e.id); }
  // RC65 select by layer: every entity of one layer, except when the layer is off, frozen or locked (those are reported, not selected).
  selectLayer(name) { const L = this.layers[name]; if (!L) throw new Error("unknown layer: " + name); const all = this.ents.filter(e => e.layer === name).map(e => e.id); if (L.off || L.frz || L.lock) return { ids: [], skipped: all.length, why: L.off ? "off" : L.frz ? "frozen" : "locked" }; return { ids: all, skipped: 0, why: "" }; }
  // RC65 quick edit of a placed dimension's text (a TEXT on layer DIM): new height and/or a move. Not associative: the lines and arrows stay where they are and the text is not re-measured.
  dimTextEdit(id, o) { o = o || {}; const e = this.get(id); if (!e || e.t !== "TEXT" || e.layer !== "DIM") throw new Error("entity " + id + " is not a dimension text (TEXT on layer DIM)");
    const h = o.h == null || o.h === "" ? null : +o.h, dx = +(o.dx || 0), dy = +(o.dy || 0); if (h !== null && !(h > 0 && isFinite(h))) throw new Error("text height must be a number above 0"); if (!isFinite(dx) || !isFinite(dy)) throw new Error("move must be numbers");
    this.push(); if (h !== null) e.h = h; if (dx || dy) e.p = [e.p[0] + dx, e.p[1] + dy]; return e.id; }
  // Exploded radius / diameter dimension of a CIRCLE or ARC on layer DIM: the value is measured from the entity, nothing is typed or assumed. angle = direction of the dimension line in degrees (typed).
  dimRadial(id, angle, dia) { const e = this.get(id); if (!e || (e.t !== "CIRCLE" && e.t !== "ARC")) throw new Error("entity " + id + " is not a circle or arc"); if (!isFinite(angle)) throw new Error("bad angle");
    const r = e.r, a = angle * Math.PI / 180, ux = Math.cos(a), uy = Math.sin(a), c = e.c, st = dsGet(), h = Math.max(typeof this.dimH === "function" ? (+this.dimH(r * 1.5) || r * 0.1) : r * 0.1, 1e-6) * st.th, un = typeof this.dimUnit === "function" ? String(this.dimUnit() || "") : "";
    const E1 = [c[0] + ux * r, c[1] + uy * r], E0 = dia ? [c[0] - ux * r, c[1] - uy * r] : c;
    this.push(); const keep = this.cur; if (!this.layers.DIM) this.layers.DIM = { color: 3 }; this.cur = "DIM"; const out = []; const ad = q => { if (st.color > 0) q.col = st.color; out.push(this.add(q).id); };
    ad({ t: "LINE", a: E0, b: E1 });
    const tick = (p, dir) => { const nx = -uy, ny = ux; if (st.arrow === "none") return; if (st.arrow === "dot") { ad({ t: "CIRCLE", c: p, r: 0.15 * h }); return; } ad({ t: "LINE", a: p, b: [p[0] - dir * ux * h * 0.8 + nx * h * 0.25, p[1] - dir * uy * h * 0.8 + ny * h * 0.25] }); ad({ t: "LINE", a: p, b: [p[0] - dir * ux * h * 0.8 - nx * h * 0.25, p[1] - dir * uy * h * 0.8 - ny * h * 0.25] }); if (st.arrow === "arrow") ad({ t: "LINE", a: [p[0] - dir * ux * h * 0.8 + nx * h * 0.25, p[1] - dir * uy * h * 0.8 + ny * h * 0.25], b: [p[0] - dir * ux * h * 0.8 - nx * h * 0.25, p[1] - dir * uy * h * 0.8 - ny * h * 0.25] }); };
    tick(E1, 1); if (dia) tick(E0, -1);
    const val = dia ? 2 * r : r, s2 = (dia ? "DIA " : "R") + dnum(val) + (un ? " " + un : ""); let rot = ((angle % 360) + 360) % 360; if (rot > 90 && rot <= 270) rot -= 180; rot = ((rot % 360) + 360) % 360; const rr = rot * Math.PI / 180, tw = h * 0.6 * 0.5 * s2.length;
    const kTp = st.tp === "center" ? -0.5 : st.tp === "below" ? -1.6 : 0.6, m = [(E0[0] + E1[0]) / 2 - uy * h * kTp, (E0[1] + E1[1]) / 2 + ux * h * kTp];
    if ((rot > 60 && rot <= 90) || (rot >= 270 && rot < 300)) { const sd = (-uy >= 0 ? 1 : -1) * (st.tp === "below" ? -1 : 1), M = [(E0[0] + E1[0]) / 2, (E0[1] + E1[1]) / 2]; ad({ t: "TEXT", p: [M[0] + sd * h * 0.6 - (sd < 0 ? 2 * tw : 0), M[1] - h * 0.5], h, s: s2, rot: 0 }); }
    else ad({ t: "TEXT", p: [m[0] - Math.cos(rr) * tw, m[1] - Math.sin(rr) * tw], h, s: s2, rot }); this.cur = keep; return out; }
  // Exploded horizontal or vertical linear dimension (axis "H" or "V"): value is the true |dx| or |dy| of the two points.
  dimLinear(a, b, off, axis) { const ax = String(axis).toUpperCase(); if (ax !== "H" && ax !== "V") throw new Error("axis must be H or V"); const d = ax === "H" ? Math.abs(b[0] - a[0]) : Math.abs(b[1] - a[1]); if (d < EPS) throw new Error("the points have the same " + (ax === "H" ? "X" : "Y") + ", nothing to measure");
    // H: from the left point to the right point, offset + is above. V: from the lower point to the upper point, offset + is to the right.
    const lo = ax === "H" ? (a[0] <= b[0] ? a : b) : (a[1] <= b[1] ? a : b), hi = lo === a ? b : a, p0 = [lo[0], lo[1]], p1 = ax === "H" ? [hi[0], lo[1]] : [lo[0], hi[1]];
    return this.dimAligned(p0, p1, ax === "H" ? off : -off); }
  // Exploded aligned dimension on layer DIM (lines + text). Not an associative DIMENSION entity.
  // RC68: the drawing's own dimension style (from its DXF DIMSTYLE table). STANDARD if present, else the only style, else none (no guessing). Codes: 3 DIMPOST, 40 DIMSCALE, 41 DIMASZ, 42 DIMEXO, 44 DIMEXE, 140 DIMTXT, 144 DIMLFAC, 271 DIMDEC.
  drawingDimStyle() { const L = (this.xraw && this.xraw.dimstyles) || []; if (!L.length) return null; const d = L.find(x => String(x.name).toUpperCase() === "STANDARD") || (L.length === 1 ? L[0] : null); if (!d) return null; const g = c => { const q = d.pairs.find(p => p[0] === c); return q ? String(q[1]).trim() : null; }, n = c => { const v = g(c); return v !== null && v !== "" && isFinite(+v) ? +v : null; }; const r = { name: d.name, txt: n(140), scale: n(40), asz: n(41), exo: n(42), exe: n(44), lfac: n(144), dec: n(271), post: (q => q ? String(q[1]) : null)(d.pairs.find(p => p[0] === 3)) }; if (!(r.txt > 0)) r.txt = null; if (!(r.scale > 0)) r.scale = null; if (!(r.asz > 0)) r.asz = null; if (!(r.exo >= 0)) r.exo = null; if (!(r.exe >= 0)) r.exe = null; if (!(r.lfac > 0)) r.lfac = null; if (!(Number.isInteger(r.dec) && r.dec >= 0 && r.dec <= 8)) r.dec = null; if (r.post === null) r.post = ""; return r; }
  dimAligned(a, b, off, ov) { const dx = b[0] - a[0], dy = b[1] - a[1], L = Math.hypot(dx, dy); if (L < EPS) throw new Error("dimension points coincide"); if (ov && ov.drw) { const ds = this.drawingDimStyle(); if (ds) { ov = Object.assign({}, ov); if (!(ov.txt > 0) && ds.txt) ov.txt = ds.txt; if (!(ov.scale > 0) && ds.scale) ov.scale = ds.scale; if (!(ov.asz > 0) && ds.asz) ov.asz = ds.asz; if (!(ov.exe > 0) && ds.exe) ov.exe = ds.exe; if (!(ov.exo > 0) && ds.exo) ov.exo = ds.exo; ov.fmt = ds; } }
    const ux = dx / L, uy = dy / L, nx = -uy, ny = ux, sg = off < 0 ? -1 : 1, o = Math.abs(off) || L * 0.1, h0 = Math.max(typeof this.dimH === "function" ? (+this.dimH(L) || L * 0.07) : L * 0.07, 1e-6), st = dsGet(), OVS = ov && ov.scale > 0 ? ov.scale : 1, h = ov && ov.txt > 0 ? ov.txt * OVS : h0 * st.th * st.sc, exo = ov && ov.exo > 0 ? ov.exo * OVS : st.gap * h, exe = ov && ov.exe > 0 ? ov.exe * OVS : st.ove * h, K = ov && ov.asz > 0 ? ov.asz * OVS / 0.8 : h, un = typeof this.dimUnit === "function" ? String(this.dimUnit() || "") : "", sTxt0 = dnum(L) + (un ? " " + un : ""); let sTxt = sTxt0; if (ov && ov.fmt) { const F = ov.fmt, v = L * (F.lfac || 1), nn = F.dec !== null ? v.toFixed(F.dec) : dnum(v); sTxt = F.post ? (F.post.indexOf("<>") >= 0 ? F.post.replace("<>", nn) : nn + F.post) : nn; }
    this.push(); const keep = this.cur; if (!this.layers.DIM) this.layers.DIM = { color: 3 }; this.cur = "DIM"; const out = [];
    const A = [a[0] + nx * o * sg, a[1] + ny * o * sg], B = [b[0] + nx * o * sg, b[1] + ny * o * sg], ext = 0.15 * h + 0;
    const ad = (e) => { if (st.color > 0) e.col = st.color; out.push(this.add(e).id); };
    ad({ t: "LINE", a: [a[0] + nx * exo * sg, a[1] + ny * exo * sg], b: [A[0] + nx * exe * sg, A[1] + ny * exe * sg] });
    ad({ t: "LINE", a: [b[0] + nx * exo * sg, b[1] + ny * exo * sg], b: [B[0] + nx * exe * sg, B[1] + ny * exe * sg] });
    ad({ t: "LINE", a: A, b: B });
    [[A, 1], [B, -1]].forEach(([p, dr]) => { if (st.arrow === "tick") ad({ t: "LINE", a: [p[0] - (ux + nx) * K * 0.5, p[1] - (uy + ny) * K * 0.5], b: [p[0] + (ux + nx) * K * 0.5, p[1] + (uy + ny) * K * 0.5] }); else if (st.arrow === "arrow") [1, -1].forEach(q => ad({ t: "LINE", a: p, b: [p[0] + dr * ux * K * 0.8 + q * nx * K * 0.25, p[1] + dr * uy * K * 0.8 + q * ny * K * 0.25] })); else if (st.arrow === "dot") ad({ t: "CIRCLE", c: p, r: 0.15 * K }); });
    let ang = Math.atan2(dy, dx) * 180 / Math.PI; if (ang > 90 || ang <= -90) ang += 180; ang = ((ang % 360) + 360) % 360;
    const kTp = st.tp === "center" ? -0.5 : st.tp === "below" ? -1.6 : 0.6, mid = [(A[0] + B[0]) / 2 + nx * h * kTp * sg, (A[1] + B[1]) / 2 + ny * h * kTp * sg], tw = h * 0.6 * 0.5 * sTxt.length, r = ang * Math.PI / 180;
    let pos = [mid[0] - Math.cos(r) * tw, mid[1] - Math.sin(r) * tw], trot = ang;
    // steep dimension (more than 60 deg from horizontal): the text is written horizontally beside the line so it can be read without turning the phone
    if ((ang > 60 && ang <= 90) || (ang >= 270 && ang < 300)) { const sd = (nx * sg >= 0 ? 1 : -1) * (st.tp === "below" ? -1 : 1), M = [(A[0] + B[0]) / 2, (A[1] + B[1]) / 2]; trot = 0; pos = [M[0] + sd * h * 0.6 - (sd < 0 ? 2 * tw : 0), M[1] - h * 0.5]; }
    ad({ t: "TEXT", p: pos, h: h, s: sTxt, rot: trot }); this.cur = keep; return out; }
  hatch(pts) { if (!pts || pts.length < 3) throw new Error("HATCH needs a closed boundary of 3+ points"); this.push(); return this.add({ t: "HATCH", pts: pts.map(p => [p[0], p[1]]) }).id; }
  extents(visibleOnly) { let x0 = 1e300, y0 = 1e300, x1 = -1e300, y1 = -1e300; const up = p => { x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); };
    this.ents.forEach(e0 => { if (visibleOnly) { const L = this.layers[e0.layer]; if (L && L.off) return; } flat(e0).forEach(e => { if (e.t === "LINE") { up(e.a); up(e.b); } else if (e.t === "PLINE") plSegs(e).forEach(q => { up(q[0]); up(q[1]); }); else if (e.t === "DIM") { const d = this.dimensionGeometry(e.id); (d.lines || []).forEach(q => { up(q[0]); up(q[1]); }); } else if (e.t === "HATCH") e.pts.forEach(up); else if (e.t === "ELLIPSE") { const b = ellBox(e); up([b[0], b[1]]); up([b[2], b[3]]); } else if (e.t === "CIRCLE" || e.t === "ARC") { up([e.c[0] - e.r, e.c[1] - e.r]); up([e.c[0] + e.r, e.c[1] + e.r]); } else if (e.t === "TEXT") { const w = 0.6 * e.h * String(e.s).length, a = (e.rot || 0) * Math.PI / 180; up(e.p); up([e.p[0] + w * Math.cos(a) - e.h * Math.sin(a), e.p[1] + w * Math.sin(a) + e.h * Math.cos(a)]); } }); });
    return x0 > x1 || ![x0, y0, x1, y1].every(isFinite) ? null : [x0, y0, x1, y1]; }
  // ---- command line: "LINE 0,0 10,0", "MOVE 1 5,0", ... ----
  rect(p1, p2) { const w = Math.abs(p2[0] - p1[0]), h = Math.abs(p2[1] - p1[1]); if (!(w > EPS) || !(h > EPS)) throw new Error("RECTANG needs a non-zero width and height"); return this.pline([p1, [p2[0], p1[1]], p2, [p1[0], p2[1]]], true); }
  polygon(c, n, r, mode, rot) { n = Math.round(n); if (!(n >= 3 && n <= 200)) throw new Error("POLYGON sides must be 3 to 200"); if (!(r > 0)) throw new Error("radius must be > 0"); const cir = String(mode || "I").toUpperCase() === "C"; if (!cir && String(mode || "I").toUpperCase() !== "I") throw new Error("POLYGON mode must be I (inscribed) or C (circumscribed)"); const R = cir ? r / Math.cos(Math.PI / n) : r, a0 = (rot || 0) * Math.PI / 180 + (cir ? Math.PI / n : 0), pts = []; for (let i = 0; i < n; i++) { const a = a0 + 2 * Math.PI * i / n; pts.push([c[0] + R * Math.cos(a), c[1] + R * Math.sin(a)]); } return this.pline(pts, true); }
  breakAt(id, p1, p2) { const e = this.get(id);
    if (e.t === "LINE") { const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1], L2 = dx * dx + dy * dy; if (L2 < EPS) throw new Error("zero-length line"); const tt = p => Math.min(1, Math.max(0, ((p[0] - e.a[0]) * dx + (p[1] - e.a[1]) * dy) / L2)); let t1 = tt(p1), t2 = tt(p2); if (t1 > t2) { const x = t1; t1 = t2; t2 = x; } if (t1 <= 1e-9 && t2 <= 1e-9 || t1 >= 1 - 1e-9 && t2 >= 1 - 1e-9) throw new Error("BREAK points are outside the line"); const at = t => [e.a[0] + dx * t, e.a[1] + dy * t]; this.push(); const b0 = e.b; const out = []; if (t1 > 1e-9) { e.b = at(t1); out.push(e.id); } else { e.a = at(t2); return [e.id]; } if (t2 < 1 - 1e-9) { const n = JSON.parse(JSON.stringify(e)); delete n.id; n.a = at(t2); n.b = b0; out.push(this.add(n).id); } return out; }
    if (e.t === "CIRCLE") { const ang = p => Math.atan2(p[1] - e.c[1], p[0] - e.c[0]) * 180 / Math.PI; const a1 = norm360(ang(p1)), a2 = norm360(ang(p2)); if (Math.abs(a1 - a2) < 1e-9) throw new Error("BREAK points on a circle must differ"); this.push(); const n = { t: "ARC", c: e.c, r: e.r, a0: a2, a1: a1, layer: e.layer }; ["color", "lt", "lw"].forEach(k => { if (e[k] != null) n[k] = e[k]; }); this.ents = this.ents.filter(x => x.id !== id); return [this.add(n).id]; }
    throw new Error("BREAK works on lines and circles only"); }
  dist(a, b) { const dx = b[0] - a[0], dy = b[1] - a[1]; return [Math.hypot(dx, dy), dx, dy, ((Math.atan2(dy, dx) * 180 / Math.PI) + 360) % 360]; }
  areaOf(id) { const e = this.get(id);
    if (e.t === "CIRCLE") return [Math.PI * e.r * e.r, 2 * Math.PI * e.r];
    if (e.t === "ELLIPSE") { if (!ellFull(e)) throw new Error("AREA works on full ellipses only (not elliptical arcs)"); return [Math.PI * Math.hypot(e.m[0], e.m[1]) ** 2 * e.ratio, ellLen(e)]; }
    if (e.t === "HATCH") { let a = 0; e.pts.forEach((p, i) => { const q = e.pts[(i + 1) % e.pts.length]; a += p[0] * q[1] - q[0] * p[1]; }); let per = 0; e.pts.forEach((p, i) => { const q = e.pts[(i + 1) % e.pts.length]; per += Math.hypot(q[0] - p[0], q[1] - p[1]); }); const sih = selfInt(e.pts, null); return sih === 1 ? [NaN, per, "SELFINT"] : [Math.abs(a) / 2, per, sih === -1 ? "UNCHECKED" : undefined]; }
    if (e.t === "PLINE") { if (!e.closed) throw new Error("AREA needs a closed polyline"); const n = e.pts.length; let a = 0, seg = 0; for (let i = 0; i < n; i++) { const p = e.pts[i], q = e.pts[(i + 1) % n], b = bz(p, q, (e.bul && e.bul[i]) || 0); a += p[0] * q[1] - q[0] * p[1]; if (Math.abs(b) > 1e-12) { const A = bulgeArc(p, q, b), th = Math.abs(A.th); seg += Math.sign(b) * A.r * A.r / 2 * (th - Math.sin(th)); } } const sip = selfInt(e.pts, e.bul); return sip === 1 ? [NaN, plLength(e), "SELFINT"] : [Math.abs(a / 2 + seg), plLength(e), sip === -1 ? "UNCHECKED" : undefined]; }
    throw new Error("AREA works on closed polylines, circles, full ellipses and hatches"); }
  listOf(id) { const e = this.get(id), f = x => +x.toFixed(6), pt = p => f(p[0]) + "," + f(p[1]); const o = [e.t + " #" + e.id + " layer " + e.layer];
    if (e.t === "LINE") { const d = this.dist(e.a, e.b); o.push("from " + pt(e.a) + " to " + pt(e.b), "length " + f(d[0]) + " angle " + f(d[3])); }
    else if (e.t === "CIRCLE") o.push("centre " + pt(e.c), "radius " + f(e.r), "area " + f(Math.PI * e.r * e.r));
    else if (e.t === "ARC") { const sw = ((e.a1 - e.a0) % 360 + 360) % 360; o.push("centre " + pt(e.c), "radius " + f(e.r), "angles " + f(e.a0) + " to " + f(e.a1), "length " + f(e.r * sw * Math.PI / 180)); }
    else if (e.t === "PLINE") { o.push((e.closed ? "closed" : "open") + ", " + e.pts.length + " vertices", "length " + f(plLength(e))); if (e.closed) o.push("area " + f(this.areaOf(id)[0])); if (e.approx) o.push("APPROXIMATED from a SPLINE at tolerance " + e.approx.tol + " (drawing units): midpoint-to-chord rule, NOT a guaranteed maximum deviation"); }
    else if (e.t === "ELLIPSE") { const a = Math.hypot(e.m[0], e.m[1]), R = 180 / Math.PI; o.push("centre " + pt(e.c), "major axis " + f(2 * a) + " at angle " + f(norm360(Math.atan2(e.m[1], e.m[0]) * R)), "minor axis " + f(2 * a * e.ratio) + " (ratio " + f(e.ratio) + ")", ellFull(e) ? "full ellipse" : "parameters " + f(e.p0 * R) + " to " + f(e.p1 * R) + " degrees", "length " + f(ellLen(e))); if (ellFull(e)) o.push("area " + f(Math.PI * a * a * e.ratio)); }
    else if (e.t === "TEXT") o.push("at " + pt(e.p), "height " + f(e.h), "text " + JSON.stringify(e.s != null ? e.s : e.text));
    else if (e.t === "HATCH") o.push(e.pts.length + " boundary points", "area " + f(this.areaOf(id)[0]));
    return o; }
  polarArray(ids, c, count, angle, rotateItems) { count = Math.round(count); angle = angle == null ? 360 : angle; if (!(count >= 2 && count <= 400)) throw new Error("polar array count must be 2..400"); if (!ids.length) throw new Error("select entities first"); if (!(Math.abs(angle) > 1e-9) || Math.abs(angle) > 360 + 1e-9) throw new Error("polar array angle must be non-zero and within 360"); ids.forEach(i => this.get(i));
    const full = Math.abs(Math.abs(angle) - 360) < 1e-9, step = full ? angle / count : angle / (count - 1), n0 = this.undoS.length, out = [];
    for (let k = 1; k < count; k++) { const a = step * k; let r; if (rotateItems === false) { const th = a * Math.PI / 180; r = this.xf(ids, p => { const x = p[0] - c[0], y = p[1] - c[1]; return [c[0] + x * Math.cos(th) - y * Math.sin(th), c[1] + x * Math.sin(th) + y * Math.cos(th)]; }, true); } else r = this.rotate(ids, c, a, true); r.forEach(i => out.push(i)); }
    this.undoS.length = Math.min(this.undoS.length, n0 + 1); return out; }
  // PATHARRAY: copies of the selection placed at equal spacing along a LINE, ARC, CIRCLE or straight-segment PLINE. The selection counts as item 0 and is taken to sit at the path start; item k is moved by (point at k*step minus the start point) and, when align is true, rotated by the change of path direction. Open path: step = length/(count-1), last item at the path end. Closed path (circle, closed polyline): step = length/count. Arcs inside polylines are refused (the length would be approximate).
  pathArray(ids, pathId, count, align) { count = Math.round(count); if (!(count >= 2 && count <= 400)) throw new Error("path array count must be 2..400"); if (!ids.length) throw new Error("select entities first"); ids.forEach(i => this.get(i)); if (ids.includes(pathId)) throw new Error("the path cannot be one of the selected entities");
    const e = this.get(pathId); let L, closed = false, at;
    if (e.t === "LINE") { const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1]; L = Math.hypot(dx, dy); if (L < EPS) throw new Error("path has zero length"); at = s => [[e.a[0] + dx * s / L, e.a[1] + dy * s / L], Math.atan2(dy, dx)]; }
    else if (e.t === "ARC") { const sw = ((e.a1 - e.a0) % 360 + 360) % 360 || 360; L = e.r * sw * Math.PI / 180; at = s => { const a = e.a0 * Math.PI / 180 + s / e.r; return [[e.c[0] + e.r * Math.cos(a), e.c[1] + e.r * Math.sin(a)], a + Math.PI / 2]; }; }
    else if (e.t === "CIRCLE") { closed = true; L = 2 * Math.PI * e.r; at = s => { const a = s / e.r; return [[e.c[0] + e.r * Math.cos(a), e.c[1] + e.r * Math.sin(a)], a + Math.PI / 2]; }; }
    else if (e.t === "PLINE") { if (e.bul && e.bul.some(b => Math.abs(b) > 1e-12)) throw new Error("path array: polyline arcs are not supported as a path"); closed = !!e.closed; const sg = plSegs(e), lens = sg.map(g => Math.hypot(g[1][0] - g[0][0], g[1][1] - g[0][1])); L = lens.reduce((x, y) => x + y, 0); if (L < EPS) throw new Error("path has zero length");
      at = s => { let acc = 0; for (let i = 0; i < sg.length; i++) { if (s <= acc + lens[i] + 1e-12 || i === sg.length - 1) { const u = lens[i] ? Math.min(1, Math.max(0, (s - acc) / lens[i])) : 0, g = sg[i]; return [[g[0][0] + (g[1][0] - g[0][0]) * u, g[0][1] + (g[1][1] - g[0][1]) * u], Math.atan2(g[1][1] - g[0][1], g[1][0] - g[0][0])]; } acc += lens[i]; } }; }
    else throw new Error("path must be a line, arc, circle or polyline");
    const step = closed ? L / count : L / (count - 1), [p0, t0] = at(0), n0 = this.undoS.length, out = [];
    for (let k = 1; k < count; k++) { const [pk, tk] = at(Math.min(L, step * k)), d = align === false ? 0 : tk - t0, c = Math.cos(d), sn = Math.sin(d); this.rotAng = d * 180 / Math.PI; const r = this.xf(ids, q => { const x = q[0] - p0[0], y = q[1] - p0[1]; return [pk[0] + x * c - y * sn, pk[1] + x * sn + y * c]; }, true); r.forEach(i => out.push(i)); }
    this.undoS.length = Math.min(this.undoS.length, n0 + 1); return out; }
  // PURGE: removes layers with no entities (never layer 0, the current layer, level layers or internal level-colour layers) and block definitions nothing inserts. One undo step. Returns [removed layer names, removed block names].
  purge() { const used = new Set(this.ents.map(e => e.layer)); Object.keys(this.blocks).forEach(b => { this.blocks[b].ents.forEach(e => used.add(e.layer)); (this.blocks[b].raw || []).forEach(q => { const x = q.pairs.find(p => p[0] === 8); if (x) used.add(String(x[1]).trim()); }); });
    const refB = new Set(); const scan = es => es.forEach(e => { if (e.t === "INSERT") refB.add(e.name); }); scan(this.ents);
    let grow = true; while (grow) { grow = false; refB.forEach(n => { const b = this.blocks[n]; if (b) b.ents.forEach(e => { if (e.t === "INSERT" && !refB.has(e.name)) { refB.add(e.name); grow = true; } }); }); }
    const lv = new Set(); this.levels().forEach(l => l.layers.forEach(n => lv.add(n)));
    const dl = Object.keys(this.layers).filter(n => n !== "0" && n !== this.cur && !used.has(n) && !lv.has(n) && !/^LVCOLOR_/.test(n));
    const db = Object.keys(this.blocks).filter(n => !refB.has(n));
    if (!dl.length && !db.length) return [[], []];
    this.push(); dl.forEach(n => delete this.layers[n]); db.forEach(n => delete this.blocks[n]); return [dl, db]; }
  // SELECTSIMILAR: ids of visible entities with the same type and layer as the given one (query, no undo entry).
  selectSimilar(id) { const e = this.get(id); return this.ents.filter(x => x.t === e.t && x.layer === e.layer && !(this.layers[x.layer] && this.layers[x.layer].off)).map(x => x.id); }
  lengthen(id, delta, atStart) { const e = this.get(id); if (!isFinite(delta) || Math.abs(delta) < EPS) throw new Error("LENGTHEN needs a non-zero amount");
    if (e.t === "LINE") { const dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1], L = Math.hypot(dx, dy); if (L < EPS) throw new Error("zero-length line"); if (L + delta <= EPS) throw new Error("LENGTHEN would make the line zero or negative length"); this.push(); const k = delta / L; if (atStart) e.a = [e.a[0] - dx * k, e.a[1] - dy * k]; else e.b = [e.b[0] + dx * k, e.b[1] + dy * k]; return [id]; }
    if (e.t === "ARC") { const sw = ((e.a1 - e.a0) % 360 + 360) % 360, L = e.r * sw * Math.PI / 180, dd = delta / e.r * 180 / Math.PI; if (L + delta <= EPS) throw new Error("LENGTHEN would make the arc zero or negative length"); if (sw + dd >= 360 - 1e-9) throw new Error("LENGTHEN would close the arc into a full circle"); this.push(); if (atStart) e.a0 = norm360(e.a0 - dd); else e.a1 = norm360(e.a1 + dd); return [id]; }
    throw new Error("LENGTHEN works on lines and arcs only"); }
  align(ids, s1, d1, s2, d2, withScale) { if (!ids.length) throw new Error("select entities first"); ids.forEach(i => this.get(i)); const ls = Math.hypot(s2[0] - s1[0], s2[1] - s1[1]), ld = Math.hypot(d2[0] - d1[0], d2[1] - d1[1]); if (ls < EPS || ld < EPS) throw new Error("ALIGN points of a pair must differ");
    const ang = (Math.atan2(d2[1] - d1[1], d2[0] - d1[0]) - Math.atan2(s2[1] - s1[1], s2[0] - s1[0])) * 180 / Math.PI, n0 = this.undoS.length;
    this.move(ids, d1[0] - s1[0], d1[1] - s1[1], false); if (Math.abs(ang) > 1e-12) this.rotate(ids, d1, ang, false); if (withScale) this.scale(ids, d1, ld / ls);
    this.undoS.length = Math.min(this.undoS.length, n0 + 1); return ids; }
  cmd(s) {
    const tk = s.trim().split(/\s+/), c = tk[0].toUpperCase(), P = t => { const m = /^(-?[\d.]+),(-?[\d.]+)$/.exec(t); if (!m) throw new Error(t == null ? "missing point (x,y) in " + c : "bad point: " + t); return [+m[1], +m[2]]; };
    const N = t => { const v = Number(t); if (t == null || !isFinite(v)) throw new Error(t == null ? "missing number in " + c : "bad number: " + t); return v; };
    const IDS = t => { if (t == null || t === "") throw new Error("entity ids are required (comma separated, e.g. 1,2,3)"); return String(t).split(",").map(N); };
    switch (c) {
      case "LINE": return this.line(P(tk[1]), P(tk[2]));
      case "PLINE": { const closed = tk[tk.length - 1].toUpperCase() === "C"; return this.pline(tk.slice(1, closed ? -1 : undefined).map(P), closed); }
      case "CIRCLE": return this.circle(P(tk[1]), N(tk[2]));
      case "ARC": return this.arc(P(tk[1]), N(tk[2]), N(tk[3]), N(tk[4]));
      case "TEXT": return this.text(P(tk[1]), N(tk[2]), tk.slice(3).join(" "));
      case "ELLIPSE": { if (tk.length < 4) throw new Error("ELLIPSE centre axis-end ratio [start end] (angles in degrees)"); if ((tk[4] == null) !== (tk[5] == null)) throw new Error("ELLIPSE needs both start and end angles, or neither"); const c0 = P(tk[1]), a = P(tk[2]), D = Math.PI / 180; return this.ellipse(c0, [a[0] - c0[0], a[1] - c0[1]], N(tk[3]), tk[4] != null ? N(tk[4]) * D : 0, tk[5] != null ? N(tk[5]) * D : 2 * Math.PI); }
      case "HATCHLINES": { if (tk.length < 7) throw new Error("HATCHLINES ids angle spacing originX originY maxSegments (all required, no defaults)"); return this.hatchLines(IDS(tk[1]), N(tk[2]), N(tk[3]), N(tk[4]), N(tk[5]), N(tk[6])); }
      case "SPLINEFLAT": { if (tk.length < 2) throw new Error("SPLINEFLAT tolerance [maxpoints]"); return this.splineFlat(N(tk[1]), tk[2] != null ? N(tk[2]) : 0); }
      case "BLOCK": { if (tk.length < 4) throw new Error("BLOCK name x,y ids (e.g. BLOCK door 0,0 3,4)"); return this.defineBlock(tk[1], P(tk[2]), IDS(tk[3])); }
      case "INSERT": return this.insert(tk[1], P(tk[2]), tk[3] != null ? N(tk[3]) : 1, tk[4] != null ? N(tk[4]) : 0);
      case "EXPLODE": return this.explode(+tk[1]);
      case "ERASE": return this.erase(IDS(tk[1]));
      case "MATCHPROP": { if (tk.length < 3) throw new Error("MATCHPROP sourceId targetIds (e.g. MATCHPROP 1 2,3)"); return this.matchProps(+tk[1], IDS(tk[2])); }
      case "LEVEL": return tk[1] && tk[1].toUpperCase() === "ALL" ? this.setLevel(null) : tk[2] != null ? this.addLevel(tk[1], N(tk[2])) : this.setLevel(tk[1]);
      case "TOLEVEL": return this.toLevel(IDS(tk[1]), tk[2]);
      case "LEVELLEGEND": return this.levelLegend(P(tk[1]), tk[2] ? N(tk[2]) : undefined);
      case "JOIN": return this.join(IDS(tk[1]));
      case "STRETCH": { const a = P(tk[1]), b = P(tk[2]), d = P(tk[3]); return this.stretch(a, b, d[0], d[1]); }
      case "FILLET": return this.fillet(+tk[1], +tk[2], N(tk[3]), tk[4] ? P(tk[4]) : null, tk[5] ? P(tk[5]) : null);
      case "CHAMFER": return this.chamfer(+tk[1], +tk[2], N(tk[3]), tk[4] != null && !tk[4].includes(",") ? N(tk[4]) : N(tk[3]), tk[4] && tk[4].includes(",") ? P(tk[4]) : null, tk[5] ? P(tk[5]) : null);
      case "ARRAY": return this.array(IDS(tk[1]), N(tk[2]), N(tk[3]), N(tk[4]), N(tk[5]));
      case "MOVE": { const d = P(tk[2]); return this.move(IDS(tk[1]), d[0], d[1], false); }
      case "COPY": { const d = P(tk[2]); return this.move(IDS(tk[1]), d[0], d[1], true); }
      case "ROTATE": return this.rotate(IDS(tk[1]), P(tk[2]), N(tk[3]), false);
      case "SCALE": return this.scale(IDS(tk[1]), P(tk[2]), N(tk[3]));
      case "MIRROR": return this.mirror(IDS(tk[1]), P(tk[2]), P(tk[3]), tk[4] ? tk[4].toUpperCase() === "COPY" : false);
      case "OFFSET": return this.offset(N(tk[1]), N(tk[2]), tk[3] === "-" ? -1 : 1);
      case "TRIM": return this.trim(N(tk[1]), P(tk[2]), IDS(tk[3]));
      case "EXTEND": return this.extend(N(tk[1]), P(tk[2]), IDS(tk[3]));
      case "WINDOW": return this.selectWindow(P(tk[1]), P(tk[2]));
      case "DIMRAD": case "DIMDIA": { if (tk.length < 3) throw new Error(c + " id angle (both required, no defaults)"); return this.dimRadial(N(tk[1]), N(tk[2]), c === "DIMDIA"); }
      case "DIMLIN": { if (tk.length < 5) throw new Error("DIMLIN x,y x,y offset H|V (all required)"); return this.dimLinear(P(tk[1]), P(tk[2]), N(tk[3]), tk[4]); }
      case "DIM": return this.dimAligned(P(tk[1]), P(tk[2]), N(tk[3] || "0"));
      case "HATCH": return this.hatch(tk.slice(1).map(P));
      case "LAYOFF": return this.layerSet(tk[1], { off: true });
      case "LAYON": return this.layerSet(tk[1], { off: false });
      case "LAYCOLOR": return this.layerSet(tk[1], { color: N(tk[2]) });
      case "CHLAYER": return this.setProps(IDS(tk[1]), { layer: tk[2] });
      case "LAYER": return this.layer(tk[1], tk[2] ? N(tk[2]) : null);
      case "RECTANG": return this.rect(P(tk[1]), P(tk[2]));
      case "POLYGON": return this.polygon(P(tk[1]), N(tk[2]), N(tk[3]), tk[4], tk[5] != null ? N(tk[5]) : 0);
      case "BREAK": return this.breakAt(+tk[1], P(tk[2]), P(tk[3]));
      case "DIST": return this.dist(P(tk[1]), P(tk[2]));
      case "AREA": return this.areaOf(+tk[1]);
      case "LIST": return this.listOf(+tk[1]);
      case "POLARRAY": return this.polarArray(IDS(tk[1]), P(tk[2]), N(tk[3]), tk[4] != null ? N(tk[4]) : 360, tk[5] ? tk[5].toUpperCase() !== "NOROT" : true);
      case "LENGTHEN": return this.lengthen(+tk[1], N(tk[2]), (tk[3] || "E").toUpperCase() === "S");
      case "PATHARRAY": return this.pathArray(IDS(tk[1]), N(tk[2]), N(tk[3]), tk[4] ? tk[4].toUpperCase() !== "NOALIGN" : true);
      case "PURGE": return this.purge();
      case "SELECTSIMILAR": return this.selectSimilar(+tk[1]);
      case "ALIGN": return this.align(IDS(tk[1]), P(tk[2]), P(tk[3]), P(tk[4]), P(tk[5]), (tk[6] || "").toUpperCase() === "SCALE");
      case "U": case "UNDO": return this.undo();
      case "REDO": return this.redo();
      default: throw new Error("unknown command: " + c);
    }
  }
}
// Layer lock: every command that changes the drawing is wrapped. If it would change, move, delete or add an entity on a locked layer, the whole command is undone and refused.
(function () {
  const M = ["line", "pline", "circle", "arc", "ellipse", "text", "hatch", "hatchLines", "rect", "polygon", "insert", "dimAligned", "dimAssociative", "dimRadial", "dimLinear", "erase", "xf", "array", "move", "rotate", "scale", "setProps", "fillet", "chamfer", "explode", "join", "stretch", "matchProps", "mirror", "offset", "trim", "extend", "breakAt", "polarArray", "pathArray", "lengthen", "align", "toLevel"];
  M.forEach(n => { const f = Doc.prototype[n]; if (!f) throw new Error("lock wrapper: no method " + n);
    Doc.prototype[n] = function (...a) {
      const locked = Object.keys(this.layers).filter(k => this.layers[k].lock); if (!locked.length) return f.apply(this, a);
      const L = new Set(locked), pre = this.snap(), depth = this.undoS.length, redo0 = this.redoS.slice(), before = new Map(), ids = new Set();
      this.ents.forEach(e => { ids.add(e.id); if (L.has(e.layer)) before.set(e.id, JSON.stringify(e)); });
      if (L.has(this.cur) && ["line", "pline", "circle", "arc", "ellipse", "text", "hatch", "rect", "polygon", "insert", "dimAligned", "dimAssociative", "dimRadial", "dimLinear"].includes(n)) throw new Error("layer is locked: " + this.cur);
      let r, err = null; try { r = f.apply(this, a); } catch (e) { err = e; }
      let bad = null; const now = new Map(this.ents.map(e => [e.id, e]));
      before.forEach((js, id) => { if (!bad) { const e = now.get(id); if (!e || JSON.stringify(e) !== js) bad = JSON.parse(js).layer; } });
      if (!bad) this.ents.forEach(e => { if (!bad && !ids.has(e.id) && L.has(e.layer)) bad = e.layer; });
      if (bad) { this.restore(pre); this.undoS.length = depth; this.redoS = redo0; throw new Error("layer is locked: " + bad); }
      if (err) throw err; return r; };
  });
})();
function norm360(a) { a %= 360; return a < 0 ? a + 360 : a; }
// ---- ELLIPSE helpers. Parameters are radians; the arc runs counter-clockwise from p0 to p1; p1 - p0 >= 2pi means the full ellipse ----
const TAU = 2 * Math.PI;
function ellFull(e) { return e.p1 - e.p0 >= TAU - 1e-9; }
function ellSweep(e) { if (ellFull(e)) return TAU; const d = (((e.p1 - e.p0) % TAU) + TAU) % TAU; return d; }
function ellNorm(e) { const sw = ellSweep(e); if (!(sw > 1e-9)) return false; const p0 = ((e.p0 % TAU) + TAU) % TAU; e.p0 = p0; e.p1 = p0 + sw; return true; }
function ellPt(e, t) { const ct = Math.cos(t), st = Math.sin(t), k = e.ratio; return [e.c[0] + e.m[0] * ct - k * e.m[1] * st, e.c[1] + e.m[1] * ct + k * e.m[0] * st]; }
function ellIn(e, t) { if (ellFull(e)) return true; const d = ((((t - e.p0) % TAU) + TAU) % TAU); return d <= ellSweep(e) + 1e-9; }
// Exact bounding box: the endpoints plus every parameter where x or y is extreme and that lies on the arc.
function ellBox(e) { const ts = [e.p0, e.p1], tx = Math.atan2(-e.ratio * e.m[1], e.m[0]), ty = Math.atan2(e.ratio * e.m[0], e.m[1]); [tx, tx + Math.PI, ty, ty + Math.PI].forEach(t => { if (ellIn(e, t)) ts.push(t); }); const P = ts.map(t => ellPt(e, t)); return [Math.min(...P.map(p => p[0])), Math.min(...P.map(p => p[1])), Math.max(...P.map(p => p[0])), Math.max(...P.map(p => p[1]))]; }
// Arc length by Simpson's rule on |P'(t)| = |m| * sqrt(sin^2 t + ratio^2 cos^2 t).
function ellLen(e) { const a = Math.hypot(e.m[0], e.m[1]), k = e.ratio, sw = ellSweep(e), N = Math.max(200, 2 * Math.ceil(sw / TAU * 1000)), h = sw / N, f = t => a * Math.sqrt(Math.sin(t) ** 2 + k * k * Math.cos(t) ** 2); let S = f(e.p0) + f(e.p0 + sw); for (let i = 1; i < N; i++) S += f(e.p0 + i * h) * (i % 2 ? 4 : 2); return S * h / 3; }
// Polyline approximation (for drawing and picking only): at least 48 chords per full turn, more for long thin ellipses.
function ellPoly(e, maxSag) { const sw = ellSweep(e), a = Math.hypot(e.m[0], e.m[1]), n = Math.max(8, Math.ceil(sw / TAU * (maxSag > 0 ? Math.max(48, Math.min(720, Math.ceil(Math.PI / Math.acos(Math.max(0, 1 - maxSag / a)) ))) : 96))); const out = []; for (let i = 0; i <= n; i++) out.push(ellPt(e, e.p0 + sw * i / n)); return out; }
function mapPts(e, f, rot) {
  if (e.t === "LINE") { e.a = f(e.a); e.b = f(e.b); }
  else if (e.t === "PLINE" || e.t === "HATCH") e.pts = e.pts.map(f);
  else if (e.t === "CIRCLE") e.c = f(e.c);
  else if (e.t === "ARC") { e.c = f(e.c); if (rot) { e.a0 = norm360(e.a0 + rot); e.a1 = norm360(e.a1 + rot); } }
  else if (e.t === "ELLIPSE") { const c = f(e.c), a = f([e.c[0] + e.m[0], e.c[1] + e.m[1]]), b = f([e.c[0] - e.m[1], e.c[1] + e.m[0]]); // images of the centre, the major vector and its 90 degree turn
    e.c = c; e.m = [a[0] - c[0], a[1] - c[1]]; if (e.m[0] * (b[1] - c[1]) - e.m[1] * (b[0] - c[0]) < 0) { const q = e.p0; e.p0 = -e.p1; e.p1 = -q; } ellNorm(e); } // a mirror flips the turn direction: parameter t becomes -t
  else if (e.t === "TEXT") { e.p = f(e.p); if (rot) e.rot = norm360((e.rot || 0) + rot); }
  else if (e.t === "INSERT") { e.p = f(e.p); if (rot) e.rot = norm360((e.rot || 0) + rot); }
}
// ---- snaps ----
// ---- blocks: doc.blocks[name] = { base:[x,y], ents:[entities without id] }; INSERT = { t:"INSERT", name, p, s (uniform scale), rot (deg), layer } ----
function xfEnt(e, k, rot, tx, ty, bx, by) { const a = rot * Math.PI / 180, c = Math.cos(a), sn = Math.sin(a); const f = p => { const x = (p[0] - bx) * k, y = (p[1] - by) * k; return [x * c - y * sn + tx, x * sn + y * c + ty]; };
  const n = JSON.parse(JSON.stringify(e)); delete n.id; mapPts(n, f, rot); if (n.r) n.r *= k; if (n.h) n.h *= k; if (n.t === "INSERT") n.s = (n.s || 1) * k; return n; }
let FLATN = 0; // budget of block expansions for one top-level call (a mistaken or hostile block loop must not hang the app)
function flat(e, dep) { if (e.t !== "INSERT") return [e]; dep = dep || 0; if (dep === 0) FLATN = 0; if (dep > 24 || ++FLATN > 20000) return []; const d = CURB[e.name]; if (!d) return []; const out = [];
  d.ents.forEach(be => { const n = xfEnt(be, e.s || 1, e.rot || 0, e.p[0], e.p[1], d.base[0], d.base[1]); n.layer = (be.layer === "0" || !be.layer) ? e.layer : be.layer; n.id = e.id; if (n.t === "INSERT") flat(n, dep + 1).forEach(x => out.push(x)); else out.push(n); }); return out; }
// ---- polyline bulge helpers: e.bul[i] = bulge of segment i (pts[i] -> pts[i+1], last one closes) ----
// a bulged segment whose two end points coincide has no defined arc (zero chord): treat it as a zero-length straight segment, never NaN geometry
function bz(p, q, b) { return Math.hypot(q[0] - p[0], q[1] - p[1]) < 1e-12 ? 0 : b; }
function bulgeArc(p, q, b) { const dx = q[0] - p[0], dy = q[1] - p[1], c = Math.hypot(dx, dy), th = 4 * Math.atan(b), r = c / (2 * Math.sin(Math.abs(th) / 2)), k = (1 - b * b) / (4 * b) * 2 / 2; // offset of centre from chord midpoint = c/2*(1-b^2)/(2b)
  const off = (c / 2) * (1 - b * b) / (2 * b), mx = (p[0] + q[0]) / 2, my = (p[1] + q[1]) / 2, nx = -dy / c, ny = dx / c, cx = mx + nx * off, cy = my + ny * off;
  return { c: [cx, cy], r: Math.abs(r), a0: Math.atan2(p[1] - cy, p[0] - cx), th }; }
// Self-intersection check for a closed boundary (polyline with optional bulges, or hatch points). Arcs are flattened into chords of at most 3 degrees, then every pair of non-neighbouring chords is tested. Returns 1 (two edges cross each other in their interiors), 0 (no crossing found) or -1 (not checked: more than 3000 chords). LIMITS: an arc is tested as its chords, so a crossing that clears an arc by less than about 0.04% of its radius can be missed; boundaries that only touch themselves (a tangent point or a shared vertex) and collinear overlaps are not flagged.
function properCross(s, t) { const [p, p2] = s, [q, q2] = t, rx = p2[0] - p[0], ry = p2[1] - p[1], sx = q2[0] - q[0], sy = q2[1] - q[1], d = rx * sy - ry * sx; if (Math.abs(d) < 1e-12 * (Math.hypot(rx, ry) * Math.hypot(sx, sy) + 1e-300)) return false; const u = ((q[0] - p[0]) * sy - (q[1] - p[1]) * sx) / d, v = ((q[0] - p[0]) * ry - (q[1] - p[1]) * rx) / d, e = 1e-9; return u > e && u < 1 - e && v > e && v < 1 - e; }
function selfInt(pts, bul) { const n = pts.length; if (n < 3) return 0; const P = [];
  for (let i = 0; i < n; i++) { const p = pts[i], q = pts[(i + 1) % n], b = (bul && bul[i]) || 0; P.push(p);
    if (Math.abs(b) > 1e-12) { const A = bulgeArc(p, q, b), N = Math.max(2, Math.ceil(Math.abs(A.th) / (Math.PI / 60))); for (let k = 1; k < N; k++) { const a = A.a0 + A.th * k / N; P.push([A.c[0] + A.r * Math.cos(a), A.c[1] + A.r * Math.sin(a)]); } } }
  const m = P.length; if (m > 3000) return -1; const S = []; for (let i = 0; i < m; i++) S.push([P[i], P[(i + 1) % m]]);
  for (let i = 0; i < m; i++) for (let j = i + 2; j < m; j++) { if (i === 0 && j === m - 1) continue; if (Math.max(S[i][0][0], S[i][1][0]) < Math.min(S[j][0][0], S[j][1][0]) - 1e-12 || Math.max(S[j][0][0], S[j][1][0]) < Math.min(S[i][0][0], S[i][1][0]) - 1e-12 || Math.max(S[i][0][1], S[i][1][1]) < Math.min(S[j][0][1], S[j][1][1]) - 1e-12 || Math.max(S[j][0][1], S[j][1][1]) < Math.min(S[i][0][1], S[i][1][1]) - 1e-12) continue; if (properCross(S[i], S[j])) return 1; }
  return 0; }
// Offset of a polyline that has arc segments. Joins are curve intersections; refused (never guessed) when a join or an arc collapses.
function offsetArcPline(e, dist, side) {
  const P = e.pts, n = P.length, m = e.closed ? n : n - 1, S = [], d = dist * side;
  for (let i = 0; i < m; i++) { const p = P[i], q = P[(i + 1) % n], b = bz(p, q, (e.bul && e.bul[i]) || 0), ch = Math.hypot(q[0] - p[0], q[1] - p[1]); if (ch < EPS) throw new Error("zero-length segment");
    if (Math.abs(b) < 1e-12) { const u = [(q[0] - p[0]) / ch, (q[1] - p[1]) / ch], nm = [-u[1], u[0]]; S.push({ k: "L", p: [p[0] + nm[0] * d, p[1] + nm[1] * d], u, nm, p0: p, q0: q }); }
    else { const A = bulgeArc(p, q, b), ccw = b > 0, r2 = ccw ? A.r - d : A.r + d; if (!(r2 > 1e-9)) throw new Error("offset arc radius would be <= 0"); S.push({ k: "A", c: A.c, r: r2, r0: A.r, ccw, th: A.th, p0: p, q0: q }); } }
  const tan = (s, end) => { if (s.k === "L") return s.u; const pt = end ? s.q0 : s.p0, rx = pt[0] - s.c[0], ry = pt[1] - s.c[1], l = Math.hypot(rx, ry); return s.ccw ? [-ry / l, rx / l] : [ry / l, -rx / l]; };
  const side0 = (s, pt) => { if (s.k === "L") return [pt[0] + s.nm[0] * d, pt[1] + s.nm[1] * d]; const rx = pt[0] - s.c[0], ry = pt[1] - s.c[1], l = Math.hypot(rx, ry); return [s.c[0] + rx / l * s.r, s.c[1] + ry / l * s.r]; };
  const LC = (l, a) => { const px = l.p[0] - a.c[0], py = l.p[1] - a.c[1], B = px * l.u[0] + py * l.u[1], C = px * px + py * py - a.r * a.r, D = B * B - C; if (D < 0) return []; const sq = Math.sqrt(D); return [-B - sq, -B + sq].map(t => [l.p[0] + l.u[0] * t, l.p[1] + l.u[1] * t]); };
  const CC = (a, b) => { const dx = b.c[0] - a.c[0], dy = b.c[1] - a.c[1], dd = Math.hypot(dx, dy); if (dd < EPS) return []; const x = (dd * dd + a.r * a.r - b.r * b.r) / (2 * dd), h2 = a.r * a.r - x * x; if (h2 < 0) return []; const h = Math.sqrt(h2), ux = dx / dd, uy = dy / dd, mx = a.c[0] + ux * x, my = a.c[1] + uy * x; return [[mx - uy * h, my + ux * h], [mx + uy * h, my - ux * h]]; };
  const join = (a, b, V) => { const ta = tan(a, true), tb = tan(b, false);
    if (Math.abs(ta[0] * tb[1] - ta[1] * tb[0]) < 1e-7 && ta[0] * tb[0] + ta[1] * tb[1] > 0) return side0(a, V); // smooth joint: offset the vertex along the normal
    let c; if (a.k === "L" && b.k === "L") { const cr = a.u[0] * b.u[1] - a.u[1] * b.u[0]; const t = ((b.p[0] - a.p[0]) * b.u[1] - (b.p[1] - a.p[1]) * b.u[0]) / cr; c = [[a.p[0] + a.u[0] * t, a.p[1] + a.u[1] * t]]; }
    else if (a.k === "L") c = LC(a, b); else if (b.k === "L") c = LC(b, a); else c = CC(a, b);
    if (!c.length) throw new Error("offset join failed (curves do not meet)"); c.sort((x, y) => Math.hypot(x[0] - V[0], x[1] - V[1]) - Math.hypot(y[0] - V[0], y[1] - V[1])); return c[0]; };
  const out = [];
  for (let i = 0; i < n; i++) { if (!e.closed && i === 0) { out.push(side0(S[0], P[0])); continue; } if (!e.closed && i === n - 1) { out.push(side0(S[m - 1], P[n - 1])); continue; } out.push(join(S[(i - 1 + m) % m], S[i % m], P[i])); }
  const bul = new Array(n).fill(0);
  for (let i = 0; i < m; i++) { const s = S[i]; if (s.k !== "A") continue; const p = out[i], q = out[(i + 1) % n]; const a0 = Math.atan2(p[1] - s.c[1], p[0] - s.c[0]), a1 = Math.atan2(q[1] - s.c[1], q[0] - s.c[0]); let sw = a1 - a0; if (s.ccw) { while (sw <= 0) sw += 2 * Math.PI; } else { while (sw >= 0) sw -= 2 * Math.PI; }
    if (Math.abs(Math.abs(sw) - Math.abs(s.th)) > Math.PI * 0.75) throw new Error("offset arc collapsed or flipped"); bul[i] = Math.tan(sw / 4); }
  return { pts: out, bul };
}
function plSegs(e) { const n = e.pts.length, m = e.closed ? n : n - 1, o = []; for (let i = 0; i < m; i++) { const p = e.pts[i], q = e.pts[(i + 1) % n], b = bz(p, q, (e.bul && e.bul[i]) || 0);
    if (Math.abs(b) < 1e-12) { o.push([p, q]); continue; } const A = bulgeArc(p, q, b), st = Math.max(2, Math.ceil(Math.abs(A.th) / (Math.PI / 24))); let prev = p;
    for (let k = 1; k <= st; k++) { const a = A.a0 + A.th * k / st, pt = k === st ? q : [A.c[0] + A.r * Math.cos(a), A.c[1] + A.r * Math.sin(a)]; o.push([prev, pt]); prev = pt; } } return o; }
function plLength(e) { const n = e.pts.length, m = e.closed ? n : n - 1; let L = 0; for (let i = 0; i < m; i++) { const p = e.pts[i], q = e.pts[(i + 1) % n], b = bz(p, q, (e.bul && e.bul[i]) || 0), c = Math.hypot(q[0] - p[0], q[1] - p[1]); if (Math.abs(b) < 1e-12) L += c; else { const A = bulgeArc(p, q, b); L += A.r * Math.abs(A.th); } } return L; }
function plArea(e) { const n = e.pts.length; let a = 0, seg = 0; for (let i = 0; i < n; i++) { const p = e.pts[i], q = e.pts[(i + 1) % n]; a += p[0] * q[1] - q[0] * p[1]; const b = bz(p, q, (e.bul && e.bul[i]) || 0); if (Math.abs(b) > 1e-12) { const A = bulgeArc(p, q, b); seg += (A.r * A.r / 2) * (A.th - Math.sin(A.th)); } } return Math.abs(a / 2 + seg); }
function segs(e) { if (e.t === "LINE") return [[e.a, e.b]]; if (e.t === "PLINE") return plSegs(e); if (e.t === "INSERT") { const o = []; flat(e).forEach(x => segs(x).forEach(q => o.push(q))); return o; } return []; }
function segInt(s, t) { const [p, p2] = s, [q, q2] = t, rx = p2[0] - p[0], ry = p2[1] - p[1], sx = q2[0] - q[0], sy = q2[1] - q[1], d = rx * sy - ry * sx; if (Math.abs(d) < EPS) return null;
  const u = ((q[0] - p[0]) * sy - (q[1] - p[1]) * sx) / d, v = ((q[0] - p[0]) * ry - (q[1] - p[1]) * rx) / d; if (u < -1e-12 || u > 1 + 1e-12 || v < -1e-12 || v > 1 + 1e-12) return null; return [p[0] + u * rx, p[1] + u * ry]; }
// ELLIPSE snap points: centre, arc ends (partial only), quadrant = the 4 axis ends that lie on the arc. Nearest/perpendicular/tangent/extension are not offered for ellipses.
function ellSnapPts(e, kinds) { const o = []; if (kinds.has("cen")) o.push(["cen", e.c]); if (!ellFull(e) && kinds.has("end")) { o.push(["end", ellPt(e, e.p0)]); o.push(["end", ellPt(e, e.p1)]); } if (kinds.has("qua")) [0, 1, 2, 3].forEach(i => { const t = i * Math.PI / 2; if (ellIn(e, t) || ellIn(e, t + TAU)) o.push(["qua", ellPt(e, t)]); }); return o; }
const _ELL_DEF = new Set(["cen", "end"]);
function snapPoints(doc) {
  const out = []; const add = (k, p, id) => out.push({ k, p, id });
  CURB = doc.blocks || CURB; doc.ents.filter(x => !(doc.layers[x.layer] && doc.layers[x.layer].off)).flatMap(x => flat(x)).forEach(e => { if (e.t === "PLINE" && e.bul && e.bul.some(b => Math.abs(b) > 1e-12)) { e.pts.forEach(p => add("end", p, e.id)); return; } segs(e).forEach(s => { add("end", s[0], e.id); add("end", s[1], e.id); add("mid", [(s[0][0] + s[1][0]) / 2, (s[0][1] + s[1][1]) / 2], e.id); });
    if (e.t === "CIRCLE" || e.t === "ARC") add("cen", e.c, e.id); if (e.t === "ELLIPSE") ellSnapPts(e, _ELL_DEF).forEach(q => add(q[0], q[1], e.id)); });
  const S = []; doc.ents.filter(x => !(doc.layers[x.layer] && doc.layers[x.layer].off)).flatMap(x => flat(x)).forEach(e => segs(e).forEach(s => S.push([e.id, s])));
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) if (S[i][0] !== S[j][0]) { const p = segInt(S[i][1], S[j][1]); if (p) add("int", p, S[i][0]); }
  return out;
}
// Local search: only entities whose bounding box lies within tol of pt can own a snap point within tol, so only those are examined (the old all-pairs intersection pass made one tap take seconds on large drawings). Same result as scanning snapPoints(doc).
function nearestSnap(doc, pt, tol) {
  CURB = doc.blocks || CURB; let best = null, bd = tol; const near = [];
  doc.ents.forEach(x => { if (doc.layers[x.layer] && doc.layers[x.layer].off) return; const b = doc.bbox(x); if (!b) return; if (pt[0] < b[0] - tol || pt[0] > b[2] + tol || pt[1] < b[1] - tol || pt[1] > b[3] + tol) return; flat(x).forEach(e => near.push(e)); });
  const take = (k, p, id) => { const d = Math.hypot(p[0] - pt[0], p[1] - pt[1]); if (d <= bd) { bd = d; best = { k, p, id }; } };
  near.forEach(e => { if (e.t === "PLINE" && e.bul && e.bul.some(b => Math.abs(b) > 1e-12)) { e.pts.forEach(p => take("end", p, e.id)); return; } segs(e).forEach(s => { take("end", s[0], e.id); take("end", s[1], e.id); take("mid", [(s[0][0] + s[1][0]) / 2, (s[0][1] + s[1][1]) / 2], e.id); }); if (e.t === "CIRCLE" || e.t === "ARC") take("cen", e.c, e.id); if (e.t === "ELLIPSE") ellSnapPts(e, _ELL_DEF).forEach(q => take(q[0], q[1], e.id)); });
  const S = []; near.forEach(e => segs(e).forEach(s => { if (Math.min(s[0][0], s[1][0]) - tol <= pt[0] && Math.max(s[0][0], s[1][0]) + tol >= pt[0] && Math.min(s[0][1], s[1][1]) - tol <= pt[1] && Math.max(s[0][1], s[1][1]) + tol >= pt[1]) S.push([e.id, s]); }));
  for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) if (S[i][0] !== S[j][0]) { const p = segInt(S[i][1], S[j][1]); if (p) take("int", p, S[i][0]); }
  return best; }
function nearestSnapSlow(doc, pt, tol) { let best = null, bd = tol; snapPoints(doc).forEach(s => { const d = Math.hypot(s.p[0] - pt[0], s.p[1] - pt[1]); if (d <= bd) { bd = d; best = s; } }); return best; }
// ---- P3: extended OSNAP (perpendicular, tangent, nearest, quadrant, extension) + ORTHO / polar lock ----
// Pure logic. Arc angles are degrees, counter-clockwise from a0 to a1. A snap candidate is never farther than tol from the pick point.
const SNAP_ALL = ["end", "mid", "cen", "int", "qua", "per", "tan", "ext", "nea"];
const _PRI = { end: 0, int: 1, mid: 2, cen: 3, qua: 4, per: 5, tan: 6, ext: 7, nea: 8 };
function _inArc(e, ang) { const sw = ((e.a1 - e.a0) % 360 + 360) % 360, d = ((ang - e.a0) % 360 + 360) % 360; return d <= sw + 1e-9; }
function _angOf(c, p) { return Math.atan2(p[1] - c[1], p[0] - c[0]) * 180 / Math.PI; }
function _footOnSeg(a, b, p, clamp) { const dx = b[0] - a[0], dy = b[1] - a[1], L2 = dx * dx + dy * dy; if (L2 < EPS * EPS) return null; let t = ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / L2; if (t < -1e-12 || t > 1 + 1e-12) { if (!clamp) return null; t = Math.max(0, Math.min(1, t)); } return [a[0] + dx * t, a[1] + dy * t]; }
function snapExtSlow(doc, pt, tol, o) { return snapExtCore(doc, pt, tol, o, false); }
// Fast version: only entities that can own a candidate within tol of pt are examined (bounding box near pt, or for lines the infinite extension passing within tol). Same answers as snapExtSlow, without the all-pairs intersection pass on the whole drawing.
function snapExt(doc, pt, tol, o) { return snapExtCore(doc, pt, tol, o, true); }
function snapExtCore(doc, pt, tol, o, cull) {
  o = o || {}; const types = new Set(o.types || SNAP_ALL), from = o.from || null, C = [];
  const add = (k, p, id) => { const d = Math.hypot(p[0] - pt[0], p[1] - pt[1]); if (d <= tol + 1e-12) C.push({ k, p, id, d }); };
  CURB = doc.blocks || CURB;
  // optional per-gesture box cache (o.bc, a Map the caller owns and drops when the gesture ends): the drawing is not edited while it lives
  const bbf = o.bc ? (x => { let b = o.bc.get(x); if (b === undefined) { b = doc.bbox(x); o.bc.set(x, b); } return b; }) : (x => doc.bbox(x));
  const vis = doc.ents.filter(x => !(doc.layers[x.layer] && doc.layers[x.layer].off)).filter(x => { if (!cull) return true; const b = bbf(x); if (!b) return true; if (!(pt[0] < b[0] - tol || pt[0] > b[2] + tol || pt[1] < b[1] - tol || pt[1] > b[3] + tol)) return true; if (x.t === "LINE" && types.has("ext")) { const dx = x.b[0] - x.a[0], dy = x.b[1] - x.a[1], L = Math.hypot(dx, dy); return L > EPS && Math.abs((pt[0] - x.a[0]) * dy - (pt[1] - x.a[1]) * dx) / L <= tol + 1e-9; } return false; }).flatMap(x => flat(x));
  const S = [];
  vis.forEach(e => {
    if (e.t === "LINE" || e.t === "PLINE") {
      const sg = segs(e), straight = e.t === "LINE" || !(e.bul && e.bul.some(b => Math.abs(b) > 1e-12));
      sg.forEach(s => { S.push([e.id, s]); if (straight) {
        if (types.has("end")) { add("end", s[0], e.id); add("end", s[1], e.id); }
        if (types.has("mid")) add("mid", [(s[0][0] + s[1][0]) / 2, (s[0][1] + s[1][1]) / 2], e.id);
        if (types.has("nea")) { const f = _footOnSeg(s[0], s[1], pt, true); if (f) add("nea", f, e.id); }
        if (types.has("per") && from) { const f = _footOnSeg(s[0], s[1], from, false); if (f) add("per", f, e.id); } } });
      if (!straight) { if (types.has("end")) e.pts.forEach(p => add("end", p, e.id)); }   // bulge polylines: vertices only (flattened chords are not exact curves)
      if (types.has("ext") && e.t === "LINE") { const [a, b] = [e.a, e.b], L = Math.hypot(b[0] - a[0], b[1] - a[1]); if (L > EPS) { const u = [(b[0] - a[0]) / L, (b[1] - a[1]) / L];
        [[a, [-u[0], -u[1]]], [b, u]].forEach(([o0, v]) => { const t = (pt[0] - o0[0]) * v[0] + (pt[1] - o0[1]) * v[1]; if (t > 0) add("ext", [o0[0] + v[0] * t, o0[1] + v[1] * t], e.id); }); } }
    } else if (e.t === "ELLIPSE") {
      ellSnapPts(e, types).forEach(q => add(q[0], q[1], e.id));
    } else if (e.t === "CIRCLE" || e.t === "ARC") {
      const arc = e.t === "ARC", ok = ang => !arc || _inArc(e, ang), c = e.c, r = e.r;
      if (types.has("cen")) add("cen", c, e.id);
      if (arc && types.has("end")) [e.a0, e.a1].forEach(a => add("end", [c[0] + r * Math.cos(a * Math.PI / 180), c[1] + r * Math.sin(a * Math.PI / 180)], e.id));
      if (arc && types.has("mid")) { const sw = ((e.a1 - e.a0) % 360 + 360) % 360, a = (e.a0 + sw / 2) * Math.PI / 180; add("mid", [c[0] + r * Math.cos(a), c[1] + r * Math.sin(a)], e.id); }
      if (types.has("qua")) [0, 90, 180, 270].forEach(a => { if (ok(a)) add("qua", [c[0] + r * Math.cos(a * Math.PI / 180), c[1] + r * Math.sin(a * Math.PI / 180)], e.id); });
      if (types.has("nea")) { const d = Math.hypot(pt[0] - c[0], pt[1] - c[1]); if (d > EPS && ok(_angOf(c, pt))) add("nea", [c[0] + (pt[0] - c[0]) / d * r, c[1] + (pt[1] - c[1]) / d * r], e.id); }
      if (from) { const dx = from[0] - c[0], dy = from[1] - c[1], D = Math.hypot(dx, dy);
        if (types.has("per") && D > EPS) [1, -1].forEach(sg => { const p = [c[0] + sg * dx / D * r, c[1] + sg * dy / D * r]; if (ok(_angOf(c, p))) add("per", p, e.id); });
        if (types.has("tan") && D > r + 1e-9) { const ba = Math.acos(r / D), a0 = Math.atan2(dy, dx); [ba, -ba].forEach(da => { const p = [c[0] + r * Math.cos(a0 + da), c[1] + r * Math.sin(a0 + da)]; if (ok(_angOf(c, p))) add("tan", p, e.id); }); } }
    } });
  if (types.has("int")) for (let i = 0; i < S.length; i++) for (let j = i + 1; j < S.length; j++) if (S[i][0] !== S[j][0]) { const p = segInt(S[i][1], S[j][1]); if (p) add("int", p, S[i][0]); }
  if (!C.length) return null;
  const tier = k => k === "nea" ? 2 : k === "ext" ? 1 : 0, best = Math.min(...C.map(x => tier(x.k))), pool = C.filter(x => tier(x.k) === best);   // exact points beat extension, extension beats nearest
  pool.sort((a, b) => (a.d - b.d) || (_PRI[a.k] - _PRI[b.k])); const w = pool[0]; const seen = new Set(pool.map(x => x.p[0].toFixed(6) + "," + x.p[1].toFixed(6))); return { k: w.k, p: w.p, id: w.id, n: seen.size };
}
// ORTHO / polar lock: returns pt constrained about base. mode "ortho" = nearest axis; mode "polar" = nearest multiple of inc degrees. Distance is the projection onto the locked direction.
function constrainAngle(base, pt, o) {
  o = o || {}; const dx = pt[0] - base[0], dy = pt[1] - base[1]; if (Math.hypot(dx, dy) < EPS) return pt.slice();
  const inc = o.mode === "polar" ? (o.inc > 0 ? o.inc : 45) : 90, ang = Math.atan2(dy, dx) * 180 / Math.PI, k = Math.round(ang / inc) * inc * Math.PI / 180, ux = Math.cos(k), uy = Math.sin(k), t = dx * ux + dy * uy;
  return [base[0] + ux * t, base[1] + uy * t];
}
// ---- DXF ----
const f6 = v => (+v).toFixed(9).replace(/0+$/, "").replace(/\.$/, "");
// Dimension text: 2 decimals from 1 up, three significant digits below 1 (a 0.0123 length must not read 0.01).
let DSTYLE = {}; // RC45: dimension look for NEW dimensions (text size, arrows, colour, number format, extension lines, text position). {} = the old fixed look.
const DS_DEF = { sc: 1, th: 1, arrow: "tick", color: 0, dec: "auto", whole: false, gap: 0.2, ove: 0.5, tp: "above" };
const dsGet = () => Object.assign({}, DS_DEF, DSTYLE);
const dsSet = o => { const n = {}; o = o || {}; const pickN = (k, lo, hi) => { const v = +o[k]; if (o[k] != null && isFinite(v) && v >= lo && v <= hi) n[k] = v; };
  pickN("th", 0.3, 4); pickN("sc", 0.01, 1000); pickN("gap", 0, 2); pickN("ove", 0, 3); if (["tick", "arrow", "dot", "none"].includes(o.arrow)) n.arrow = o.arrow; if (["above", "center", "below"].includes(o.tp)) n.tp = o.tp;
  if (o.color != null && Number.isInteger(+o.color) && +o.color >= 0 && +o.color <= 255) n.color = +o.color; if (o.dec === "auto" || (Number.isInteger(+o.dec) && o.dec !== null && o.dec !== "" && +o.dec >= 0 && +o.dec <= 6)) n.dec = o.dec === "auto" ? "auto" : +o.dec; if (o.whole === true) n.whole = true; if (o.unitTxt === true) n.unitTxt = true; DSTYLE = n; return dsGet(); };
// dimension text number: whole number (rounded), fixed decimals, or the old automatic format
const dnum = v => { const st = dsGet(); v = Math.abs(+v); if (!isFinite(v)) return "0"; if (st.whole && (Math.round(v) !== 0 || v === 0)) return String(Math.round(v)); if (st.whole) return dimNum(v); if (typeof st.dec === "number") return v.toFixed(st.dec); return dimNum(v); };
const dimNum = v => { v = Math.abs(+v); if (!isFinite(v) || v === 0) return "0"; if (v >= 1e15) return String(v); let t = v.toFixed(v >= 1 ? 2 : Math.min(10, Math.max(2, 2 - Math.floor(Math.log10(v))))); if (t.indexOf(".") >= 0) t = t.replace(/0+$/, "").replace(/\.$/, ""); return t; };
const f15 = v => (+v).toFixed(15).replace(/0+$/, "").replace(/\.$/, "");
const KNOWN = { LINE: [0,8,5,10,20,30,31,11,21,100,330,370], CIRCLE: [0,8,5,10,20,30,40,100,330,370], ARC: [0,8,5,10,20,30,40,50,51,100,330,370],
  TEXT: [0,8,5,10,20,30,40,1,7,50,100,330,370], LWPOLYLINE: [0,8,5,10,20,42,70,90,100,330,370], ELLIPSE: [0,8,5,10,20,30,11,21,31,40,41,42,210,220,230,100,330,370], HATCH: [0,8,5,10,20,30,210,220,230,2,70,71,91,92,72,73,93,97,75,76,47,98,100,330,370] };
function toDXF(doc, opts) { const SHW = {};
  opts = opts || {};
  if (doc.loss && doc.loss.length && !opts.allowLoss) { const e = new Error("DXF save blocked: would lose data from the imported file: " + doc.loss.join("; ") + ". Use allowLoss to save a reduced copy under a different name."); e.loss = doc.loss; throw e; }
  { const dims = (doc.ents || []).filter(e => e.t === "DIM"), owners = new Map(), rawHandles = new Set(); (doc.ents || []).forEach(e => { if (e.handle) owners.set(e.handle, (owners.get(e.handle) || 0) + 1); }); (doc.raw || []).forEach(r => r.pairs.forEach(([k, v]) => { if (k === 5 || k === 105) rawHandles.add(String(v).trim().toUpperCase()); })); dims.forEach(d => { if (!d.handle || !Array.isArray(d.refs) || d.refs.length !== 2 || !d.lastResolved || !d.lastResolved.points) throw new Error("DXF save blocked: associative DIM has incomplete identity or fallback geometry"); if (owners.get(d.handle) !== 1 || rawHandles.has(d.handle)) throw new Error("DXF save blocked: associative DIM handle is duplicated or ambiguous"); d.refs.forEach(r => { const count = owners.get(r.handle) || 0; if ((count !== 1 || rawHandles.has(r.handle)) && d.status !== "orphan") throw new Error("DXF save blocked: associative DIM source handle is missing or ambiguous"); if (count > 1 || rawHandles.has(r.handle) && count) throw new Error("DXF save blocked: associative DIM source handle is ambiguous"); }); }); }
  // Every string value is written ASCII-only with \U+XXXX escapes (the DXF way for older versions: text, layer, block and style names), so other programs do not read UTF-8 bytes as a legacy code page and show garbage. loadDXF decodes the escapes once for every reader.
  const o = []; const g = (c, v) => { v = String(v).replace(/\r\n|\r|\n/g, " ").replace(/\\(?=U\+[0-9A-Fa-f]{4})/g, "\\U+005C"); if (/[^\x00-\x7f]/.test(v)) v = v.replace(/[^\x00-\x7f]/g, ch => "\\U+" + ch.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")); o.push(String(c)); o.push(v); };
  let hmax = Math.max(0xFF, (doc.ents || []).some(e => e.t === "DIM") ? (doc.hn || 0) : 0); (doc.raw || []).forEach(r => { const h = r.pairs.find(p => p[0] === 5 || p[0] === 105); if (h) hmax = Math.max(hmax, parseInt(h[1], 16) || 0); }); (doc.ents || []).forEach(e => { if (e.handle) hmax = Math.max(hmax, parseInt(e.handle, 16) || 0); });
  const XR = doc.xraw && doc.xraw.blocks && doc.xraw.blocks.length ? doc.xraw : null; if (XR) { XR.blocks.forEach(b => b.ents.forEach(q => { const h = q.pairs.find(p => p[0] === 5); if (h) hmax = Math.max(hmax, parseInt(h[1], 16) || 0); })); }
  const H = () => (++hmax).toString(16).toUpperCase();
  const BL = Object.keys(doc.blocks || {}); CURB = doc.blocks || {}; const brh = {};
  const lt = H(), tab = { LTYPE: H(), LAYER: H(), STYLE: H() }, sty = H();
  g(0, "SECTION"); g(2, "HEADER"); g(9, "$ACADVER"); g(1, "AC1015"); g(9, "$HANDSEED"); g(5, "FFFFFF"); g(9, "$INSUNITS"); g(70, Number.isInteger(doc.insunits) && doc.insunits >= 0 && doc.insunits <= 20 ? doc.insunits : 6); Object.keys(HDRVARS).forEach(k => { const v = doc.hdr && doc.hdr[k]; if (hdrOk(k, v)) { g(9, "$" + k); g(HDRVARS[k][2] || 70, v); } }); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "TABLES");
  g(0, "TABLE"); g(2, "LTYPE"); g(5, tab.LTYPE); g(100, "AcDbSymbolTable"); g(70, 1 + Object.keys(LTYPES).length + Object.keys(doc.xlt || {}).length); g(0, "LTYPE"); g(5, lt); g(330, tab.LTYPE); g(100, "AcDbSymbolTableRecord"); g(100, "AcDbLinetypeTableRecord"); g(2, "CONTINUOUS"); g(70, 0); g(3, "Solid line"); g(72, 65); g(73, 0); g(40, 0);
  Object.keys(LTYPES).forEach(n => { const P = LTYPES[n].pat; g(0, "LTYPE"); g(5, H()); g(330, tab.LTYPE); g(100, "AcDbSymbolTableRecord"); g(100, "AcDbLinetypeTableRecord"); g(2, n); g(70, 0); g(3, LTYPES[n].desc); g(72, 65); g(73, P.length); g(40, P.reduce((x, y) => x + Math.abs(y), 0)); P.forEach(v => { g(49, v); g(74, 0); }); });
  Object.keys(doc.xlt || {}).forEach(k => { const D = doc.xlt[k], P = D.pat; g(0, "LTYPE"); g(5, H()); g(330, tab.LTYPE); g(100, "AcDbSymbolTableRecord"); g(100, "AcDbLinetypeTableRecord"); g(2, D.name); g(70, 0); g(3, D.desc); g(72, 65); g(73, P.length); g(40, P.reduce((x, y) => x + Math.abs(y), 0)); P.forEach(v => { g(49, v); g(74, 0); }); });
  g(0, "ENDTAB");
  g(0, "TABLE"); g(2, "LAYER"); g(5, tab.LAYER); g(100, "AcDbSymbolTable"); g(70, Object.keys(doc.layers).length);
  Object.keys(doc.layers).forEach(n => { g(0, "LAYER"); g(5, H()); g(330, tab.LAYER); g(100, "AcDbSymbolTableRecord"); g(100, "AcDbLayerTableRecord"); g(2, n); g(70, (doc.layers[n].frz ? 1 : 0) | (doc.layers[n].lock ? 4 : 0)); g(62, doc.layers[n].off ? -Math.abs(doc.layers[n].color) : doc.layers[n].color); if (Number.isInteger(doc.layers[n].rgb) && doc.layers[n].rgb >= 0 && doc.layers[n].rgb <= 0xFFFFFF) g(420, doc.layers[n].rgb); g(6, ltOut(doc, doc.layers[n].lt) || "CONTINUOUS"); if (doc.layers[n].plot === false) g(290, 0); if (doc.layers[n].lw != null) g(370, Math.round(doc.layers[n].lw * 100)); }); g(0, "ENDTAB");
  { const TSd = doc.tstyles || {}, std = TSd.STANDARD, others = Object.keys(TSd).filter(k => k !== "STANDARD"); const rec = (nm, r, first) => { const hh = first ? sty : H(); SHW[String(nm).toUpperCase()] = hh; g(0, "STYLE"); g(5, hh); g(330, tab.STYLE); g(100, "AcDbSymbolTableRecord"); g(100, "AcDbTextStyleTableRecord"); g(2, nm); g(70, r.f70 || 0); g(40, r.h || 0); g(41, r.w == null ? 1 : r.w); g(50, r.ob || 0); g(71, r.f71 || 0); g(42, r.last == null ? 0.2 : r.last); g(3, r.font == null ? "txt" : r.font); g(4, r.big || ""); };
    g(0, "TABLE"); g(2, "STYLE"); g(5, tab.STYLE); g(100, "AcDbSymbolTable"); g(70, 1 + others.length); rec("STANDARD", std || {}, true); others.forEach(k => rec(TSd[k].name, TSd[k], false)); g(0, "ENDTAB"); }
  if ((doc.ents || []).some(e => e.t === "DIM")) { const ah = H(), rh = H(); g(0, "TABLE"); g(2, "APPID"); g(5, ah); g(100, "AcDbSymbolTable"); g(70, 1); g(0, "APPID"); g(5, rh); g(330, ah); g(100, "AcDbSymbolTableRecord"); g(100, "AcDbRegAppTableRecord"); g(2, ASSOC_DIM_APP); g(70, 0); g(0, "ENDTAB"); }
  if (XR && XR.dimstyles.length) { g(0, "TABLE"); g(2, "DIMSTYLE"); g(5, H()); g(100, "AcDbSymbolTable"); g(70, XR.dimstyles.length); g(100, "AcDbDimStyleTable"); g(71, 0);
    XR.dimstyles.forEach(d => { g(0, "DIMSTYLE"); g(105, H()); d.pairs.forEach(p => { if (p[0] === 5 || p[0] === 105 || p[0] === 330 || p[0] === 340) return; g(p[0], p[1]); if (p[0] === 2) { /* name written; owner handle follows */ } }); g(340, (d.tsty && SHW[d.tsty]) || sty); }); g(0, "ENDTAB"); }
  const XB = XR ? XR.blocks.map(b => b.name) : [];
  if (BL.length || XB.length) { g(0, "TABLE"); g(2, "BLOCK_RECORD"); g(5, H()); g(100, "AcDbSymbolTable"); g(70, BL.length + XB.length + 2); ["*Model_Space", "*Paper_Space"].concat(BL, XB).forEach(n => { brh[n] = H(); g(0, "BLOCK_RECORD"); g(5, brh[n]); g(100, "AcDbSymbolTableRecord"); g(100, "AcDbBlockTableRecord"); g(2, n); g(70, 0); }); g(0, "ENDTAB"); }
  g(0, "ENDSEC");
  if (BL.length || XB.length) {
    g(0, "SECTION"); g(2, "BLOCKS");
    ["*Model_Space", "*Paper_Space"].concat(BL, XB).forEach(n => { const xb = XR && XR.blocks.find(b => b.name === n); const d = (doc.blocks || {})[n]; g(0, "BLOCK"); g(5, H()); g(330, brh[n]); g(100, "AcDbEntity"); g(8, "0"); g(100, "AcDbBlockBegin"); g(2, n); g(70, xb ? (/^\*D\d+$/i.test(n) ? 1 : 0) : 0); g(10, f6(xb && xb.base ? xb.base[0] : d ? d.base[0] : 0)); g(20, f6(xb && xb.base ? xb.base[1] : d ? d.base[1] : 0)); g(30, 0); g(3, n); g(1, "");
      if (d) d.ents.forEach(be => { be.layer = be.layer || "0"; W(be); });
      if (xb || (d && d.raw && d.raw.length)) (xb ? xb.ents : []).concat(d && d.raw ? d.raw : []).forEach(q => { g(0, q.type); let hd = false; q.pairs.forEach((p, i) => { if (i === 0 || p[0] === 330) return; if (p[0] === 5) { if (!hd) { g(5, p[1]); g(330, brh[n]); hd = true; } return; } if (!hd && p[0] === 100) { g(5, H()); g(330, brh[n]); hd = true; } g(p[0], p[1]); }); }); g(0, "ENDBLK"); g(5, H()); g(330, brh[n]); g(100, "AcDbEntity"); g(8, "0"); g(100, "AcDbBlockEnd"); });
    g(0, "ENDSEC"); }
  g(0, "SECTION"); g(2, "ENTITIES");
  doc.ents.forEach(e => W(e));
  function W(e) {
    const B = (sub) => { g(5, e.handle || H()); g(100, "AcDbEntity"); g(8, e.layer); if (e.lt && ltOut(doc, e.lt)) g(6, ltOut(doc, e.lt)); if (e.col != null) g(62, e.col); if (e.lw != null) g(370, Math.round(e.lw * 100)); g(100, sub); };
    if (e.t === "LINE") { g(0, "LINE"); B("AcDbLine"); g(10, f6(e.a[0])); g(20, f6(e.a[1])); g(30, e.z ? f6(e.z) : 0); g(11, f6(e.b[0])); g(21, f6(e.b[1])); g(31, e.z ? f6(e.z) : 0); }
    else if (e.t === "PLINE") { g(0, "LWPOLYLINE"); B("AcDbPolyline"); g(90, e.pts.length); g(70, e.closed ? 1 : 0); e.pts.forEach((p, i) => { g(10, f6(p[0])); g(20, f6(p[1])); const b = e.bul && e.bul[i]; if (b && Math.abs(b) > 1e-12) g(42, f6(b)); }); }
    else if (e.t === "CIRCLE") { g(0, "CIRCLE"); B("AcDbCircle"); g(10, f6(e.c[0])); g(20, f6(e.c[1])); g(30, e.z ? f6(e.z) : 0); g(40, f6(e.r)); }
    else if (e.t === "ARC") { g(0, "ARC"); B("AcDbCircle"); g(10, f6(e.c[0])); g(20, f6(e.c[1])); g(30, e.z ? f6(e.z) : 0); g(40, f6(e.r)); g(100, "AcDbArc"); g(50, f6(e.a0)); g(51, f6(e.a1)); }
    else if (e.t === "ELLIPSE") { g(0, "ELLIPSE"); B("AcDbEllipse"); g(10, f6(e.c[0])); g(20, f6(e.c[1])); g(30, e.z ? f6(e.z) : 0); g(11, f6(e.m[0])); g(21, f6(e.m[1])); g(31, 0); g(210, 0); g(220, 0); g(230, 1); g(40, f6(e.ratio)); g(41, f15(e.p0)); g(42, f15(e.p1)); }
    else if (e.t === "HATCH") { g(0, "HATCH"); B("AcDbHatch"); g(10, 0); g(20, 0); g(30, 0); g(210, 0); g(220, 0); g(230, 1); g(2, "SOLID"); g(70, 1); g(71, 0); g(91, 1); g(92, 3); g(72, 0); g(73, 1); g(93, e.pts.length); e.pts.forEach(p => { g(10, f6(p[0])); g(20, f6(p[1])); }); g(97, 0); g(75, 0); g(76, 1); g(47, 1); g(98, 0); }
    else if (e.t === "TEXT") { g(0, "TEXT"); B("AcDbText"); g(10, f6(e.p[0])); g(20, f6(e.p[1])); g(30, e.z ? f6(e.z) : 0); g(40, f6(e.h)); g(1, e.s); if (e.rot) g(50, f6(e.rot)); g(7, e.sty && doc.tstyles && doc.tstyles[e.sty] ? doc.tstyles[e.sty].name : "STANDARD"); g(100, "AcDbText"); }
    else if (e.t === "INSERT") { g(0, "INSERT"); B("AcDbBlockReference"); g(2, e.name); g(10, f6(e.p[0])); g(20, f6(e.p[1])); g(30, 0); g(41, f6(e.s || 1)); g(42, f6(e.s || 1)); g(43, f6(e.s || 1)); if (e.rot) g(50, f6(e.rot)); }
    else if (e.t === "DIM") { const r = e.lastResolved, p0 = r.points[0], p1 = r.points[1], dx = p1[0] - p0[0], dy = p1[1] - p0[1], L = Math.hypot(dx, dy) || 1, nx = -dy / L, ny = dx / L, off = e.offset || 0, payload = JSON.stringify({ v: 1, kind: e.kind, refs: e.refs, offset: e.offset, status: e.status, style: e.style, lastResolved: e.lastResolved }); g(0, "DIMENSION"); B("AcDbDimension"); g(2, "OSACAD_ASSOC_DIM"); g(70, e.kind === "aligned" ? 33 : 32); g(3, "STANDARD"); g(10, f6((p0[0] + p1[0]) / 2 + nx * off)); g(20, f6((p0[1] + p1[1]) / 2 + ny * off)); g(30, 0); g(11, f6((p0[0] + p1[0]) / 2 + nx * off)); g(21, f6((p0[1] + p1[1]) / 2 + ny * off)); g(31, 0); g(13, f6(p0[0])); g(23, f6(p0[1])); g(33, 0); g(14, f6(p1[0])); g(24, f6(p1[1])); g(34, 0); g(100, "AcDbAlignedDimension"); g(50, f6(Math.atan2(dy, dx) * 180 / Math.PI)); g(1001, ASSOC_DIM_APP); g(1000, ASSOC_DIM_MARKER); for (let i = 0; i < payload.length; i += 240) g(1000, payload.slice(i, i + 240)); }
  }
  (doc.raw || []).forEach(r => r.pairs.forEach(p => { if (p[0] !== 330) g(p[0], p[1]); })); // unsupported entities written back verbatim
  g(0, "ENDSEC"); g(0, "EOF");
  return o.join("\n") + "\n";
}
// Builds ONE editable document from the generator's sheets (excavation, grid/foundation placeholder, floor plans, section, elevation, schedules, acceptance matrix),
// laid out on a 2-column sheet grid. Concept drawings and geometric quantities only. Returns { errors } instead of a doc when the inputs fail validation.
function projectDoc(BG, p, gap) {
  gap = gap || 8; const errs = BG.validate(p); if (errs.length) return { errors: errs };
  const g = BG.generate(p);
  if (p.struct && p.struct.sheets && p.struct.sheets.length) { // preliminary structural design (struct.js): replaces the placeholder grid sheet, appends the structural sheets, fills the NOT COMPUTED rows
    const ns = p.struct.sheets, i2 = g.sheets.findIndex(x => /FOUNDATION - PLACEHOLDER/.test(x.title)); const lastNo = () => g.sheets.reduce((m, x) => Math.max(m, parseInt(x.no, 10) || 0), 0);
    ns.forEach((x, k) => { if (k === 0 && i2 >= 0) { x.no = g.sheets[i2].no; g.sheets[i2] = x; } else { x.no = String(lastNo() + 1).padStart(2, "0"); g.sheets.push(x); } });
    const rows = p.struct.rows || []; g.sheets.forEach(sh => { for (let i = 0; i + 1 < sh.e.length; i++) { const a = sh.e[i], b = sh.e[i + 1]; if (a.t === "T" && b.t === "T" && b.s === "NOT COMPUTED") { const r = rows.find(z => z[0] === a.s); if (r) { b.s = String(r[1]); const c = sh.e[i + 2]; if (c && c.t === "T" && c.s === "engineer") c.s = r[2]; } } } });
  }
  const parts = g.sheets.map(sh => { const d = loadDXF(BG.toDXF(sh)); if (d.raw.length || d.loss.length) throw new Error("generated sheet not fully editable: " + sh.title); return { title: sh.title, d, e: d.extents() }; });
  const cols = 2, W = [0, 0], H = []; parts.forEach((q, i) => { const w = q.e[2] - q.e[0], h = q.e[3] - q.e[1]; W[i % cols] = Math.max(W[i % cols], w); H[Math.floor(i / cols)] = Math.max(H[Math.floor(i / cols)] || 0, h); });
  const out = new Doc(); out.layers = {}; const idx = []; let yTop = 0;
  const rowY = [0]; for (let r = 0; r < H.length; r++) rowY.push(rowY[r] - H[r] - gap);
  parts.forEach((q, i) => { const c = i % cols, r = Math.floor(i / cols), x0 = c ? W[0] + gap : 0, yTopRow = rowY[r]; const dx = x0 - q.e[0], dy = yTopRow - q.e[3];
    q.d.move(q.d.ents.map(e => e.id), dx, dy, false); Object.assign(out.layers, q.d.layers);
    q.d.ents.forEach(e => { e.id = out.nid++; out.ents.push(e); }); idx.push({ title: q.title, box: [x0, yTopRow - (q.e[3] - q.e[1]), x0 + (q.e[2] - q.e[0]), yTopRow] }); });
  if (!out.layers["0"]) out.layers["0"] = { color: 7 }; out.cur = out.layers.WALLS ? "WALLS" : Object.keys(out.layers)[0]; out.undoS = []; out.redoS = []; out.raw = []; out.loss = []; out._lvLoad();
  return { doc: out, sheets: idx, gate: g.gate, quantities: g.quantities };
}
function _SG() { return typeof SPLINEGUARD !== "undefined" ? SPLINEGUARD : require("./splineguard.js"); }
function _HT() { return typeof HATCH !== "undefined" ? HATCH : require("./hatch.js"); }
function _SPL() { return typeof SPLINE !== "undefined" ? SPLINE : require("./spline.js"); }
const BLKRAW = ["MTEXT", "SPLINE", "HATCH", "POINT"]; // raw records a block may keep verbatim
const RAWLOSS = /^(MTEXT|HATCH|SPLINE|POINT) kept verbatim but cannot be edited here/;
function loadDXF(txt) {
  txt = String(txt).replace(/\\U\+([0-9A-Fa-f]{4})/g, (m, h) => { const c = parseInt(h, 16); return c >= 0x20 ? String.fromCharCode(c) : m; }); // \U+XXXX escapes decoded once, in a single pass (code points 0x20 and up) for every reader: names, text, kept raw pairs
  txt = String(txt == null ? "" : txt).replace(/^\uFEFF/, "");
  txt = String(txt).replace(/^(?:[ \t]*999[ \t]*\r?\n[^\r\n]*\r?\n)+/, ""); // leading comment lines (group 999) are legal in DXF and are written by other programs
  if (/^AutoCAD Binary DXF/.test(txt)) throw new Error("DXF: binary DXF is not supported (ASCII DXF only)");
  if (/^AC10\d\d/.test(txt) || /^AC1[0-9]{3}/.test(txt.slice(0, 6))) throw new Error("DXF: DWG files are not supported, DXF only");
  if (!/^\s*0\s*\r?\n\s*SECTION\s*\r?\n/.test(txt) || !/\r?\n\s*0\s*\r?\n\s*EOF\s*(\r?\n|$)/.test(txt)) throw new Error("DXF: not a valid DXF file, or it is damaged or cut short");
  const L = txt.split(/\r?\n/); const pairs = []; for (let i = 0; i + 1 < L.length; i += 2) pairs.push([parseInt(L[i].trim(), 10), L[i + 1]]);
  { let bad = 0, started = 0; for (let i = 0; i + 1 < L.length; i += 2) { if (!/^\s*-?\d+\s*$/.test(L[i])) bad++; else if (+L[i] === 0 && !/^\s*[A-Z0-9][A-Z0-9_]*\s*$/.test(L[i + 1])) bad++; } // record names may start with a digit (3DFACE, 3DSOLID)
    let depth = 0, secN = ""; const KS = ["HEADER", "CLASSES", "TABLES", "BLOCKS", "ENTITIES", "OBJECTS", "THUMBNAILIMAGE", "ACDSDATA"];
    for (let i = 0; i + 1 < L.length && !bad; i += 2) { if (+L[i] !== 0) continue; const t = L[i + 1].trim();
      if (depth && secN === "TABLES" && !["SECTION", "ENDSEC", "TABLE", "ENDTAB", "LAYER", "LTYPE", "STYLE", "VPORT", "VIEW", "UCS", "APPID", "DIMSTYLE", "BLOCK_RECORD"].includes(t)) bad++;
      if (t === "SECTION") { if (depth || !(i + 3 < L.length && +L[i + 2] === 2 && KS.includes(L[i + 3].trim()))) bad++; depth = 1; secN = L[i + 3] ? L[i + 3].trim() : ""; if (["ENTITIES", "BLOCKS", "TABLES"].includes(secN) && !(i + 4 < L.length && +L[i + 4] === 0)) bad++; }
      else if (t === "ENDSEC") { if (!depth) bad++; depth = 0; } else if (!depth && t !== "EOF") bad++; }
    if (depth) bad++;
    if (bad) throw new Error("DXF: not a valid DXF file, or it is damaged or cut short"); }
  const doc = new Doc(); doc.raw = []; doc.loss = []; const lossSet = new Set(); const loss = m => { if (!lossSet.has(m)) { lossSet.add(m); doc.loss.push(m); } };
  const TS = parseTextStyles(txt), HV = parseHeaderVars(txt), LX = parseLinetypes(txt), ltLost = new Set();
  const useLt = (raw, isLayer, layName) => { const n = String(raw).trim(), U = n.toUpperCase(); if (!n || U === "BYLAYER" || U === "BYBLOCK") return null; if (/^(DASHED|HIDDEN|CENTER)$/.test(U)) return U; if (U === "CONTINUOUS") return isLayer ? null : (doc.layers[layName] && doc.layers[layName].lt ? "CONTINUOUS" : null); if (LX.defs[U]) return U; ltLost.add(n); return null; };
  let sec = null, cur = null, secs = {}, tabName = null, lay = null;
  const flush = () => { if (!cur) return; build(cur); cur = null; };
  const build = c => {
    const m = {}, all = {}; c.pairs.forEach(([k, v]) => { if (m[k] == null) m[k] = v; (all[k] = all[k] || []).push(v); }); const n = x => (m[x] == null ? 0 : +m[x]); const ly = m[8] || "0";
    let e = null; const ty = c.type;
    if (ty === "LINE") { e = { t: "LINE", a: [n(10), n(20)], b: [n(11), n(21)] }; if (n(30) === n(31)) { if (n(30)) e.z = n(30); } else loss("LINE with different start and end Z (sloped line, drawn flat)"); }
    else if (ty === "CIRCLE") { e = { t: "CIRCLE", c: [n(10), n(20)], r: n(40) }; if (n(30)) e.z = n(30); }
    else if (ty === "ARC") { e = { t: "ARC", c: [n(10), n(20)], r: n(40), a0: n(50), a1: n(51) }; if (n(30)) e.z = n(30); }
    else if (ty === "ELLIPSE") { const mm = [n(11), n(21)], ra = m[40] == null ? NaN : n(40), q0 = m[41] == null ? 0 : n(41), q1 = m[42] == null ? TAU : n(42), ext = [n(210), n(220), m[230] == null ? 1 : n(230)];
      if (Math.abs(ext[0]) < 1e-9 && Math.abs(ext[1]) < 1e-9 && Math.abs(ext[2] - 1) < 1e-9 && Math.hypot(mm[0], mm[1]) >= 1e-6 && ra >= 1e-6 && ra <= 1 + 1e-9 && isFinite(q0) && isFinite(q1)) { const t = { t: "ELLIPSE", c: [n(10), n(20)], m: mm, ratio: Math.min(1, ra), p0: q0, p1: q1 }; if (ellNorm(t)) { e = t; if (n(31)) loss("ELLIPSE with a tilted major axis (Z of group 31), drawn flat"); else if (n(30)) e.z = n(30); } } }
    else if (ty === "TEXT") { e = { t: "TEXT", p: [n(10), n(20)], h: n(40), s: String(m[1] || "") }; if (m[50] != null && n(50)) e.rot = n(50); if (n(30)) e.z = n(30); if (m[7] != null && String(m[7]).trim().toUpperCase() !== "STANDARD" && TS[String(m[7]).trim().toUpperCase()]) e.sty = String(m[7]).trim().toUpperCase(); }
    else if (ty === "HATCH" && (m[2] || "").trim() === "SOLID" && (all[91] || []).length === 1 && +all[91][0] === 1 && (+(m[92] || 0) & 2) && !(all[42] || []).length && String(m[72] || "0").trim() === "0" && (all[97] || []).every(v => +v === 0) && (all[98] || []).every(v => +v === 0)) { const xs = (all[10] || []).slice(1), ys = (all[20] || []).slice(1); if (xs.length >= 3 && +m[93] === xs.length) e = { t: "HATCH", pts: xs.map((x, i) => [+x, +ys[i]]) }; }
    else if (ty === "LWPOLYLINE" && !all[40] && !all[41]) { const pts = [], bul = [], hasY = []; let any = false; c.pairs.forEach(([k, v]) => { if (k === 10) { pts.push([+v, 0]); bul.push(0); hasY.push(false); } else if (k === 20 && pts.length) { pts[pts.length - 1][1] = +v; hasY[pts.length - 1] = true; } else if (k === 42 && pts.length) { bul[pts.length - 1] = +v; if (Math.abs(+v) > 1e-12) any = true; } }); if (hasY.every(Boolean)) { e = { t: "PLINE", pts, closed: (parseInt(m[70] || "0", 10) & 1) === 1 }; if (any) e.bul = bul; } }
    if (e) { const kn = KNOWN[ty]; c.pairs.forEach(([k, v]) => { const by = k === 6 || k === 62 || k === 370; if (!kn.includes(k) && !by) loss(ty + " property group code " + k + " (e.g. color/linetype override) not kept"); });
      if (m[6] != null) { const ul = useLt(m[6], false, ly); if (ul) e.lt = ul; } if (m[370] != null) { const w = parseInt(m[370], 10); if (w >= 0) { if (LWS.some(x => Math.abs(x * 100 - w) < 1e-9)) e.lw = w / 100; else loss(ty + " lineweight " + w / 100 + " mm is not one of the standard weights, not kept"); } } if (m[62] != null && +m[62] !== 256) e.col = +m[62];
      e.layer = ly; e.id = doc.nid++; if ((e.t === "LINE" || e.t === "PLINE" || e.t === "CIRCLE" || e.t === "ARC") && m[5] && /^[0-9A-F]+$/i.test(String(m[5]).trim())) e.handle = String(m[5]).trim().toUpperCase(); doc.ents.push(e); if (!doc.layers[ly]) doc.layers[ly] = { color: 7 }; }
    else { // keep verbatim; if it needs structures we do not carry (blocks etc.) flag it
      doc.raw.push({ type: ty, pairs: c.pairs }); doc.unsupported[ty] = (doc.unsupported[ty] || 0) + 1;
      if (["HATCH", "DIMENSION", "MTEXT", "LEADER", "MLEADER", "IMAGE", "ATTRIB", "ATTDEF", "VIEWPORT", "TABLE"].includes(ty) || (m[2] && ty !== "INSERT") || ty === "POLYLINE" || ty === "LWPOLYLINE") loss(ty + " kept verbatim but cannot be edited here, it may depend on BLOCKS/OBJECTS/styles that are not carried (check in CAD)");
      if (!doc.layers[ly]) doc.layers[ly] = { color: 7 };
    } };
  pairs.forEach(([code, val]) => { const v = val;
    if (code === 0) { const t = v.trim(); if (sec === "TABLES" && t !== "LAYER") lay = null; if (sec === "ENTITIES" || (sec === "TABLES" && tabName === "LAYER")) flush();
      if (t === "SECTION") { sec = "?"; return; } if (t === "ENDSEC") { flush(); sec = null; return; }
      if (t === "TABLE") { return; } if (t === "ENDTAB") { tabName = null; return; }
      if (sec === "ENTITIES") cur = { type: t, pairs: [[0, t]] };
      else if (sec === "TABLES" && t !== "LAYER") { lay = null; }
      else if (sec === "TABLES" && t === "LAYER") { lay = { name: null, color: 7 }; cur = null; doc._lay = lay; }
      return; }
    if (sec === "?" && code === 2) { sec = v.trim(); secs[sec] = true; return; }
    if (sec === "TABLES" && code === 2 && doc._lay === null) { }
    if (sec === "TABLES") { if (code === 2 && lay && lay.name == null) { lay.name = v.trim(); if (!doc.layers[lay.name]) doc.layers[lay.name] = { color: 7 }; } else if (code === 62 && lay && lay.name) { const cv = parseInt(v, 10); doc.layers[lay.name].color = Math.abs(cv); if (cv < 0) doc.layers[lay.name].off = true; } else if (code === 6 && lay && lay.name) { const ul = useLt(v, true); if (ul) doc.layers[lay.name].lt = ul; } else if (code === 370 && lay && lay.name) { const w = parseInt(v, 10); if (w >= 0 && LWS.some(x => Math.abs(x * 100 - w) < 1e-9)) doc.layers[lay.name].lw = w / 100; } else if (code === 290 && lay && lay.name) { if ((parseInt(v, 10) || 0) === 0) doc.layers[lay.name].plot = false; } else if (code === 420 && lay && lay.name) { const rv = parseInt(v, 10); if (Number.isInteger(rv) && rv >= 0 && rv <= 0xFFFFFF) doc.layers[lay.name].rgb = rv; else (doc._layX = doc._layX || new Set()).add(lay.name); } else if (code === 440 && lay && lay.name) { (doc._layX = doc._layX || new Set()).add(lay.name); } else if (code === 390 && lay && lay.name) { (doc._layP = doc._layP || {})[lay.name] = v.trim(); } else if (code === 70 && lay && lay.name) { const fl = parseInt(v, 10) || 0; if (fl & 1) { doc.layers[lay.name].frz = true; doc.layers[lay.name].off = true; } if (fl & 4) doc.layers[lay.name].lock = true; } return; }
    if (cur) cur.pairs.push([code, v]); });
  flush(); delete doc._lay; { const hs = pairs.filter(([k]) => k === 5 || k === 105).map(([, v]) => parseInt(String(v).trim(), 16)).filter(Number.isFinite); doc.hn = Math.max(doc.hn || 0xFFF, 0xFFF, ...hs); doc.ents.forEach(e => { if ((e.t === "LINE" || e.t === "PLINE") && !e.handle) e.handle = doc.newHandle(); }); }
  { const known = new Map(); doc.ents.forEach(e => { if (e.handle) known.set(e.handle, (known.get(e.handle) || 0) + 1); }); const dims = doc.raw.filter(r => r.type === "DIMENSION"); dims.forEach(r => { const meta = assocDimMetadata(r.pairs); if (!meta) return; const m = {}; r.pairs.forEach(([k, v]) => { if (m[k] == null) m[k] = v; }); const dh = m[5] && /^[0-9A-F]+$/i.test(String(m[5]).trim()) ? String(m[5]).trim().toUpperCase() : null, sourcesExist = meta.refs.every(x => known.get(x.handle) === 1 && doc._byHandle(x.handle)); const anchorValid = sourcesExist && meta.refs.every(x => doc._anchor(x)); const canLoad = meta.status === "orphan" || anchorValid; if (!canLoad || (dh && known.get(dh))) { loss("OSACAD_ASSOC DIMENSION has invalid or ambiguous handles/anchors and is kept raw"); return; } const e = doc.add({ t: "DIM", handle: dh || undefined, layer: m[8] || "0", kind: meta.kind, refs: meta.refs, offset: meta.offset, style: meta.style, status: meta.status, lastResolved: meta.lastResolved }); if (!doc.layers[e.layer]) doc.layers[e.layer] = { color: 7 }; known.set(e.handle, 1); const ix = doc.raw.indexOf(r); if (ix >= 0) doc.raw.splice(ix, 1); doc.unsupported.DIMENSION = Math.max(0, (doc.unsupported.DIMENSION || 1) - 1); if (!doc.unsupported.DIMENSION) delete doc.unsupported.DIMENSION; }); if (!doc.raw.some(r => r.type === "DIMENSION")) { const generic = "DIMENSION kept verbatim but cannot be edited here, it may depend on BLOCKS/OBJECTS/styles that are not carried (check in CAD)"; doc.loss = doc.loss.filter(x => x !== generic); lossSet.delete(generic); } doc._refreshDimensions(); } { const used = new Set(); doc.ents.forEach(e => { if (e.t === "DIM" && e.refs) e.refs.forEach(r => used.add(r.handle)); }); doc.ents.forEach(e => { if ((e.t === "CIRCLE" || e.t === "ARC") && e.handle && !used.has(e.handle)) delete e.handle; }); }
  if (doc._layP) { const cnt = {}; Object.values(doc._layP).forEach(h => cnt[h] = (cnt[h] || 0) + 1); const top = Object.keys(cnt).sort((x, y) => cnt[y] - cnt[x])[0]; Object.keys(doc._layP).forEach(n => { if (doc._layP[n] !== top) (doc._layX = doc._layX || new Set()).add(n); }); delete doc._layP; } if (doc._layX) { doc._layX.forEach(n => loss("LAYER " + n + ": transparency, plot style or an unreadable true colour is not kept")); delete doc._layX; }
  const secBody = k => { const m = new RegExp("(?:^|\\n)\\s*0\\r?\\nSECTION\\r?\\n\\s*2\\r?\\n" + k + "\\r?\\n([\\s\\S]*?)\\r?\\n\\s*0\\r?\\nENDSEC").exec(txt); return m ? m[1] : null; };
  const names = (body, code) => { const out = []; const l = body.split(/\r?\n/); for (let i = 0; i + 1 < l.length; i += 2) if (l[i].trim() === String(code)) out.push(l[i + 1].trim()); return out; };
  const IKN = [0, 5, 100, 330, 8, 2, 10, 20, 30, 41, 42, 43, 50, 6, 62];
  const insFromRaw = (r, doc) => { const m = {}; r.pairs.forEach(([k, v]) => { if (m[k] == null) m[k] = v; });
    const nm = (m[2] || "").trim(), sx = m[41] == null ? 1 : +m[41], sy = m[42] == null ? sx : +m[42], sz = m[43] == null ? sx : +m[43];
    const ok = doc.blocks[nm] && r.pairs.every(([k]) => IKN.includes(k)) && sx > 0 && Math.abs(sx - sy) < 1e-9 && Math.abs(sz - sx) < 1e-9 && !+(m[30] || 0) && !(m[6] && !/^BYLAYER$/i.test(m[6].trim()));
    if (!ok) return null;
    const ly = m[8] || "0"; const e = { t: "INSERT", name: nm, p: [+(m[10] || 0), +(m[20] || 0)], s: sx, rot: m[50] != null ? +m[50] : 0, layer: ly }; if (m[62] != null && +m[62] !== 256) e.col = +m[62]; return e; };
  const ltTabM = /(?:^|\n)\s*0\r?\nTABLE\r?\n\s*2\r?\nLTYPE\r?\n[\s\S]*?\r?\n\s*0\r?\nENDTAB/.exec(secBody("TABLES") || ""), ltTab = ltTabM ? ltTabM[0].replace(/^\r?\n/, "") : ""; const bl = secBody("BLOCKS"); const bad = new Set(); const xrawBad = new Set();
  if (bl) { const l = bl.split(/\r?\n/); let i = 0; while (i + 1 < l.length) { if (l[i].trim() === "0" && l[i + 1].trim() === "BLOCK") { let j = i + 2, name = null, bx = 0, by = 0; const hdr = []; for (; j + 1 < l.length && !(l[j].trim() === "0"); j += 2) { const k = l[j].trim(); if (k === "2" && name == null) name = l[j + 1].trim(); else if (k === "10") bx = +l[j + 1]; else if (k === "20") by = +l[j + 1]; else if (k === "70") { if (+l[j + 1] & 1) hdr.push("anon"); if (+l[j + 1] & 4) hdr.push("attdef"); if (+l[j + 1] & 32) hdr.push("xref"); } }
      const body = []; for (; j + 1 < l.length && !(l[j].trim() === "0" && l[j + 1].trim() === "ENDBLK"); j += 2) body.push(l[j], l[j + 1]);
      i = j; if (name && /^\*D\d+$/i.test(name) && (hdr.length === 1 && hdr[0] === "anon")) { const ents = []; let c2 = null; for (let k = 0; k + 1 < body.length; k += 2) { const kc = parseInt(body[k].trim(), 10); if (kc === 0) { c2 = { type: body[k + 1].trim(), pairs: [[0, body[k + 1].trim()]] }; ents.push(c2); } else if (c2) c2.pairs.push([kc, body[k + 1]]); } if (ents.length && !xrawBad.has(name)) (doc.xraw = doc.xraw || { blocks: [], dimstyles: [] }).blocks.push({ name, ents }); }
      else if (name && !name.startsWith("*")) { let ok = !hdr.length && extBlockNameOk(name) && !Object.keys(doc.blocks).some(k => k !== name && k.toLowerCase() === name.toLowerCase());
        if (ok) { let sub = null; try { sub = loadDXF((ltTab ? "0\nSECTION\n2\nTABLES\n" + ltTab + "\n0\nENDSEC\n" : "") + "0\nSECTION\n2\nENTITIES\n" + body.join("\n") + "\n0\nENDSEC\n0\nEOF\n"); } catch (er) { ok = false; }
          let brw = []; if (ok && sub.raw.length) { const rest = []; sub.raw.forEach(r => { const e = r.type === "INSERT" ? insFromRaw(r, doc) : null; if (e) sub.ents.push(e); else rest.push(r); }); if (rest.some(r => !BLKRAW.includes(r.type))) ok = false; else brw = rest.map(r => ({ type: r.type, pairs: r.pairs })); } if (ok && sub.loss.filter(x => !/^INSERT kept verbatim/.test(x) && !(brw.length && RAWLOSS.test(x))).length) ok = false;
          if (ok && (sub.ents.length || brw.length)) { sub.ents.forEach(x => delete x.id); doc.blocks[name] = { base: [bx, by], ents: sub.ents }; if (brw.length) { doc.blocks[name].raw = brw; doc._brwN = (doc._brwN || 0) + brw.length; } } else if (ok) ok = false; }
        if (!ok) bad.add(name); } } i += 2; } }
  doc.raw = doc.raw.filter(r => { if (r.type !== "INSERT") return true; const e = insFromRaw(r, doc);
    if (!e) { const mm = {}; r.pairs.forEach(([k, v]) => { if (mm[k] == null) mm[k] = v; }); loss(mm[210] != null ? "INSERT with a tilted drawing plane kept verbatim but cannot be edited here (its block, plane and transform are kept in the DXF)" : "INSERT kept verbatim but cannot be edited here (block not editable, non-uniform scale, attributes, arrays or overrides)"); return true; }
    e.id = doc.nid++; doc.ents.push(e); if (!doc.layers[e.layer]) doc.layers[e.layer] = { color: 7 }; doc.unsupported.INSERT = Math.max(0, (doc.unsupported.INSERT || 1) - 1); if (!doc.unsupported.INSERT) delete doc.unsupported.INSERT; return false; });
  if (doc._brwN) { loss(doc._brwN + " MTEXT, SPLINE, HATCH or POINT records inside blocks are kept in the DXF with their block but are not drawn or edited here"); delete doc._brwN; }
  if (bad.size) loss("BLOCKS not editable here (contain unsupported entities, attributes or special flags): " + [...bad].join(", "));
  { const tb = secBody("TABLES"); if (tb) { const l = tb.split(/\r?\n/); let inDS = false, cd = null, inSty = false, sCur = null; const out = [], SH = {}; for (let i = 0; i + 1 < l.length; i += 2) { const k = parseInt(l[i].trim(), 10), v = l[i + 1]; if (k === 0) { inDS = v.trim() === "DIMSTYLE"; inSty = v.trim() === "STYLE"; sCur = inSty ? { h: null, n: null } : null; cd = inDS ? { name: null, pairs: [] } : null; if (cd) out.push(cd); continue; } if (sCur) { if (k === 5 && sCur.h == null) sCur.h = v.trim().toUpperCase(); else if (k === 2 && sCur.n == null) sCur.n = v.trim().toUpperCase(); if (sCur.h != null && sCur.n != null) { SH[sCur.h] = sCur.n; } } if (cd) { if (k === 340 && cd.tsh == null) cd.tsh = v.trim().toUpperCase(); if (k === 2 && cd.name == null) cd.name = v.trim(); if (k !== 105 && k !== 5 && k !== 330 && k !== 340) cd.pairs.push([k, v]); } }
      if (out.length) { const x = (doc.xraw = doc.xraw || { blocks: [], dimstyles: [] }); out.forEach(d => { if (!d.name) return; const e = { name: d.name, pairs: d.pairs }; if (d.tsh != null) { const nm = SH[d.tsh]; if (nm && (nm === "STANDARD" || TS[nm])) e.tsty = nm; else if (doc.raw.some(r => r.type === "DIMENSION")) loss("DIMSTYLE " + d.name + ": its text style is not kept (handle not found or style not defined), STANDARD is written instead"); } x.dimstyles.push(e); }); } } }
  { const ds = doc.raw.filter(r => r.type === "DIMENSION"); if (ds.length) { const x = doc.xraw || { blocks: [], dimstyles: [] }; const okAll = ds.every(r => { const m = {}; r.pairs.forEach(([k, v]) => { if (m[k] == null) m[k] = v; }); return x.blocks.some(b => b.name === (m[2] || "").trim()) && x.dimstyles.some(d => d.name === (m[3] || "").trim()); });
      if (okAll) { const g0 = "DIMENSION kept verbatim but cannot be edited here, it may depend on BLOCKS/OBJECTS/styles that are not carried (check in CAD)"; const ix = doc.loss.indexOf(g0); if (ix >= 0) doc.loss.splice(ix, 1); lossSet.delete(g0); loss(ds.length + " DIMENSION entities are kept in the DXF with their drawing blocks and dimension styles, but are not drawn or edited here, and the association of each dimension with its measured objects is not kept"); } } }
  if (doc.xraw && !(doc.xraw.blocks.length && doc.raw.some(r => r.type === "DIMENSION"))) delete doc.xraw;
  const ob = secBody("OBJECTS"); if (ob) { const benign = ["DICTIONARY", "ACDBDICTIONARYWDFLT", "ACDBPLACEHOLDER", "LAYOUT", "PLOTSETTINGS", "SCALE", "MATERIAL", "VISUALSTYLE", "MLINESTYLE", "TABLESTYLE", "MLEADERSTYLE", "DICTIONARYVAR", "SORTENTSTABLE"]; const l = ob.split(/\r?\n/); const bad = new Set(); for (let i = 0; i + 1 < l.length; i += 2) if (l[i].trim() === "0" && !benign.includes(l[i + 1].trim())) bad.add(l[i + 1].trim()); if (bad.size) loss("OBJECTS section has types not carried over: " + [...bad].join(",")); }
  { const badNum = o => { if (typeof o === "number") return !isFinite(o) || Math.abs(o) > 1e9; if (Array.isArray(o)) return o.some(badNum); if (o && typeof o === "object") return Object.keys(o).some(k => k !== "id" && badNum(o[k])); return false; }; const keep = doc.ents.filter(e => !badNum(e)); const dropped = doc.ents.length - keep.length; if (dropped) { doc.ents = keep; loss(dropped + " entities with invalid or out-of-range numbers were skipped"); } }
  { const mx = doc.ents.reduce((m, e) => Math.max(m, +e.id || 0), 0); if (!(doc.nid > mx)) doc.nid = mx + 1; }
  { // text styles: only STANDARD is written, so any other style (defined or used) is listed, never silently replaced
    const names = new Set(), up = v => String(v).trim().toUpperCase(); const tb = secBody("TABLES");
    if (tb) { const L = tb.split(/\r?\n/); let inSty = false; for (let i = 0; i + 1 < L.length; i += 2) { const k = L[i].trim(), v = L[i + 1].trim(); if (k === "0") { if (v === "TABLE") inSty = L[i + 2] && L[i + 2].trim() === "2" && L[i + 3] && L[i + 3].trim() === "STYLE"; else if (v === "ENDTAB") inSty = false;  } } }
    const eb = secBody("ENTITIES"); if (eb) { const L = eb.split(/\r?\n/); let ty = ""; for (let i = 0; i + 1 < L.length; i += 2) { const k = L[i].trim(), v = L[i + 1].trim(); if (k === "0") ty = v; else if (k === "7" && /^(TEXT|MTEXT|ATTRIB|ATTDEF)$/.test(ty) && up(v) !== "STANDARD" && v && !TS[up(v)]) names.add(v); } }
    if (names.size) { const a2 = [...names]; loss("text styles that are used but not defined in the file are not kept (STANDARD is written instead for TEXT): " + a2.slice(0, 6).join(", ") + (a2.length > 6 ? ", ... (" + a2.length + " in all)" : "")); } }
  { // drawing units: keep the file's $INSUNITS (0 = unitless when absent or invalid), so a save never relabels the file as metres
    const hb = secBody("HEADER"); let iu = 0; if (hb) { const L = hb.split(/\r?\n/); for (let i = 0; i + 3 < L.length; i += 2) { if (L[i].trim() === "9" && L[i + 1].trim() === "$INSUNITS" && L[i + 2].trim() === "70") { const v = L[i + 3].trim(); if (/^\d{1,2}$/.test(v) && +v <= 20) iu = +v; break; } } } doc.insunits = iu; doc.xlt = Object.keys(LX.defs).length ? LX.defs : undefined; if (ltLost.size) { const a3 = [...ltLost]; loss("linetypes used but not kept (shown and saved as continuous, complex definitions or not defined in the file): " + a3.slice(0, 6).join(", ") + (a3.length > 6 ? ", ... (" + a3.length + " in all)" : "")); } doc.tstyles = Object.keys(TS).length ? TS : undefined; doc.hdr = Object.keys(HV).length ? HV : undefined; }
  doc._lvLoad(); return doc;
}
// View-only geometry of the kept DIMENSION blocks (*Dn): LINE, SOLID, TEXT, MTEXT read from the carried raw pairs. Nothing here is written back.
// Simple linetype definitions from the LTYPE table (dash/gap lengths only). A definition with text, shapes, offsets or an inconsistent count is "complex" and not kept.
function parseLinetypes(txt) { const defs = {}, complex = new Set(); const m = /(?:^|\n)\s*0\r?\nSECTION\r?\n\s*2\r?\nTABLES\r?\n([\s\S]*?)\r?\n\s*0\r?\nENDSEC/.exec(txt); if (!m) return { defs, complex }; const L = m[1].split(/\r?\n/); let inT = false;
  for (let i = 0; i + 1 < L.length; i += 2) { const k = L[i].trim(), v = L[i + 1].trim(); if (k !== "0") continue; if (v === "TABLE") inT = !!(L[i + 2] && L[i + 2].trim() === "2" && L[i + 3] && L[i + 3].trim() === "LTYPE"); else if (v === "ENDTAB") inT = false; else if (v === "LTYPE" && inT) {
    let name = null, desc = "", cnt = null, ok = true; const pat = []; let j = i + 2; for (; j + 1 < L.length && L[j].trim() !== "0"; j += 2) { const c = L[j].trim(), x = L[j + 1];
      if (c === "2" && name == null) name = x.trim(); else if (c === "3" && !desc) desc = x.replace(/[\r\n]/g, "").slice(0, 120); else if (c === "73" && cnt == null) cnt = parseInt(x, 10); else if (c === "49") { const q = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(x) ? parseFloat(x) : NaN; if (!isFinite(q) || Math.abs(q) > 1e6) ok = false; else pat.push(q); } else if (c === "74") { if (parseInt(x, 10) !== 0) ok = false; } else if (/^(9|44|45|46|75|340|72|70|40|5|330|100|102|1000)$/.test(c)) { } else ok = false; }
    if (!name) continue; const U = name.toUpperCase(); if (/^(CONTINUOUS|BYLAYER|BYBLOCK|DASHED|HIDDEN|CENTER)$/.test(U)) continue;
    if (ok && cnt === pat.length && cnt >= 1 && pat.some(q => q !== 0) && !/[\r\n]/.test(name) && !defs[U]) defs[U] = { name, desc: desc || name, pat }; else complex.add(name); } }
  return { defs, complex }; }
const ltDef = (doc, n) => (n && (LTYPES[n] || (doc && doc.xlt && doc.xlt[n]))) || null;
const ltOut = (doc, n) => { if (!n) return null; if (LTYPES[n] || n === "CONTINUOUS") return n; return doc && doc.xlt && doc.xlt[n] ? doc.xlt[n].name : null; };
const HDRVARS = { MEASUREMENT: [0, 1], LUNITS: [1, 5], LUPREC: [0, 8], AUNITS: [0, 4], AUPREC: [0, 8], PDMODE: [0, 100], LTSCALE: [1e-6, 1e6, 40], PDSIZE: [-1e6, 1e6, 40] };
const PDMODE_OK = new Set([0, 1, 2, 3, 4, 32, 33, 34, 35, 36, 64, 65, 66, 67, 68, 96, 97, 98, 99, 100]);
function hdrOk(k, v) { const d = HDRVARS[k]; if (!d || typeof v !== "number" || !Number.isFinite(v)) return false; if (d[2] === 40) return v >= d[0] && v <= d[1]; if (!Number.isInteger(v) || v < d[0] || v > d[1]) return false; return k !== "PDMODE" || PDMODE_OK.has(v); }
function parseHeaderVars(txt) { const out = {}; const m = /(?:^|\n)\s*0\r?\nSECTION\r?\n\s*2\r?\nHEADER\r?\n([\s\S]*?)\r?\n\s*0\r?\nENDSEC/.exec(txt); if (!m) return out; const L = m[1].split(/\r?\n/); const NUM = /^[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?$/;
  for (let i = 0; i + 3 < L.length; i += 2) { if (L[i].trim() !== "9") continue; const k = L[i + 1].trim().replace(/^\$/, "").toUpperCase(); const d = HDRVARS[k]; if (!d || out[k] != null) continue; if (L[i + 2].trim() !== String(d[2] || 70)) continue; const raw = L[i + 3].trim(); if (d[2] === 40 ? !NUM.test(raw) : !/^-?\d{1,3}$/.test(raw)) continue; const v = +raw; if (hdrOk(k, v)) out[k] = v; } return out; }
// STYLE table records (name, font file, fixed height, width factor, oblique angle, flags, last height, big font), keyed by upper-case name. A value that is not a finite number makes that style unreadable and it is left out (and listed as not kept).
function parseTextStyles(txt) { const out = {}; const m = /(?:^|\n)\s*0\r?\nSECTION\r?\n\s*2\r?\nTABLES\r?\n([\s\S]*?)\r?\n\s*0\r?\nENDSEC/.exec(txt); if (!m) return out; const L = m[1].split(/\r?\n/); let inS = false; const num = v => { const x = /^\s*[-+]?(\d+\.?\d*|\.\d+)([eE][-+]?\d+)?\s*$/.test(v) ? parseFloat(v) : NaN; return isFinite(x) && Math.abs(x) < 1e6 ? x : null; };
  for (let i = 0; i + 1 < L.length; i += 2) { const k = L[i].trim(), v = L[i + 1].trim(); if (k !== "0") continue; if (v === "TABLE") inS = !!(L[i + 2] && L[i + 2].trim() === "2" && L[i + 3] && L[i + 3].trim() === "STYLE"); else if (v === "ENDTAB") inS = false; else if (v === "STYLE" && inS) { const r = {}; let ok = true; let j = i + 2; for (; j + 1 < L.length && L[j].trim() !== "0"; j += 2) { const c = L[j].trim(), x = L[j + 1]; if (c === "2" && r.name == null) r.name = x.trim(); else if (c === "3" && r.font == null) r.font = x.trim(); else if (c === "4" && r.big == null) r.big = x.trim(); else if (/^(40|41|42|50)$/.test(c)) { const q = num(x); if (q == null) ok = false; else { const f = { 40: "h", 41: "w", 42: "last", 50: "ob" }[c]; if (r[f] == null) r[f] = q; } } else if (c === "70" || c === "71") { const q = parseInt(x, 10); if (!isFinite(q) || q < 0 || q > 255) ok = false; else { const f = c === "70" ? "f70" : "f71"; if (r[f] == null) r[f] = q; } } }
      if (ok && r.name && !/[\r\n]/.test(r.name) && (r.f70 || 0) < 2) { const K = r.name.toUpperCase(); if (!out[K]) out[K] = r; } } }
  return out; }
function dimGeom(doc) {
  const out = []; if (!doc || !doc.xraw || !doc.xraw.blocks) return out;
  const num = (m, k, d) => { const v = parseFloat(m[k]); return isFinite(v) ? v : d; };
  /* RC78: a kept dimension's drawing block can hold INSERTs - his arrowheads are _Oblique (one LINE) and
   * _ArchTick (one closed LWPOLYLINE) - so the block a drawing block points at is walked with the same
   * view-only rules, placed by the INSERT's point, scale and rotation about that block's base point.
   * LINE, SOLID, LWPOLYLINE, TEXT and MTEXT are drawn; anything else stays in the DXF and is not drawn. */
  const byName = new Map(); doc.xraw.blocks.forEach(b => { if (b && b.name) byName.set(b.name, b); });
  const ap = (m, p) => [m.a * p[0] + m.c * p[1] + m.tx, m.b * p[0] + m.d * p[1] + m.ty];
  const mul = (m, n) => ({ a: m.a * n.a + m.c * n.b, b: m.b * n.a + m.d * n.b, c: m.a * n.c + m.c * n.d, d: m.b * n.c + m.d * n.d, tx: m.a * n.tx + m.c * n.ty + m.tx, ty: m.b * n.tx + m.d * n.ty + m.ty });
  const ONE = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };
  /* editable blocks (doc.blocks) hold the app's own entities, so their LINE and PLINE geometry is placed
   * the same way; a curve type this view does not draw is left out rather than drawn wrong */
  const drawn = (ents, M) => {
    const seg = (a, c, bu) => { const pts = (bu ? rgBulgePts(a, c, bu) : [a, c]); for (let i = 1; i < pts.length; i++) out.push({ t: "LINE", a: ap(M, pts[i - 1]), b: ap(M, pts[i]) }); };
    ents.forEach(e => {
      if (!e) return;
      if (e.t === "LINE" && Array.isArray(e.a) && Array.isArray(e.b) && e.a.concat(e.b).every(isFinite)) out.push({ t: "LINE", a: ap(M, e.a), b: ap(M, e.b) });
      else if (e.t === "PLINE" && Array.isArray(e.pts) && e.pts.length > 1) {
        const bul = e.bul || [];
        for (let i = 0; i < e.pts.length - 1; i++) seg(e.pts[i], e.pts[i + 1], bul[i] || 0);
        if (e.closed) seg(e.pts[e.pts.length - 1], e.pts[0], bul[e.pts.length - 1] || 0);
      }
    });
  };
  const walk = (b, M, depth) => {
    b.ents.forEach(q => {
      const m = {}; q.pairs.forEach(([k, v]) => { if (m[k] == null) m[k] = v; });
      if (q.type === "LINE") { const a = [num(m, 10, NaN), num(m, 20, NaN)], c = [num(m, 11, NaN), num(m, 21, NaN)]; if (a.concat(c).every(isFinite)) out.push({ t: "LINE", a: ap(M, a), b: ap(M, c) }); }
      else if (q.type === "SOLID") { const p = [10, 11, 12, 13].map(k => [num(m, k, NaN), num(m, k + 10, NaN)]); if (p.every(u => isFinite(u[0]) && isFinite(u[1]))) out.push({ t: "SOLID", pts: p.map(u => ap(M, u)) }); }
      else if (q.type === "LWPOLYLINE") {
        const nv = parseInt(m[90], 10), closed = (parseInt(m[70], 10) || 0) & 1; if (!(nv > 1)) return;
        const vs = []; let cur = null;
        q.pairs.forEach(([k, v]) => { if (k === 10) { cur = [parseFloat(v), NaN]; vs.push(cur); } else if (k === 20 && cur) cur[1] = parseFloat(v); else if (k === 42 && cur) cur[2] = parseFloat(v) || 0; });
        if (vs.length < 2 || !vs.every(u => isFinite(u[0]) && isFinite(u[1]))) return;
        /* rgBulgePts returns just the first point for a straight edge, so a straight segment is one LINE */
        const seg = (a, c, bu) => { const pts = (bu ? rgBulgePts([a[0], a[1]], [c[0], c[1]], bu) : [a, c]); for (let i = 1; i < pts.length; i++) out.push({ t: "LINE", a: ap(M, pts[i - 1]), b: ap(M, pts[i]) }); };
        for (let i = 0; i < vs.length - 1; i++) seg(vs[i], vs[i + 1], vs[i][2]);
        if (closed) seg(vs[vs.length - 1], vs[0], vs[vs.length - 1][2]);
      }
      else if (q.type === "TEXT" || q.type === "MTEXT") { let s = q.pairs.filter(p => p[0] === 3).map(p => p[1]).join("") + (m[1] || ""); if (q.type === "MTEXT") s = s.replace(/\\P/g, " ").replace(/\\[A-Za-z][^;]*;/g, "").replace(/[{}]/g, ""); const p = [num(m, 10, NaN), num(m, 20, NaN)], h = num(m, 40, NaN); if (s && p.every(isFinite) && h > 0) out.push({ t: "DTEXT", p: ap(M, p), h: h * Math.hypot(M.a, M.b), s, rot: num(m, 50, 0) + Math.atan2(M.b, M.a) * 180 / Math.PI, mt: q.type === "MTEXT" }); }
      else if (q.type === "INSERT" && depth < 3) {
        const nm = String(m[2] || "").trim(), tb = byName.get(nm);
        const k = Math.abs(num(m, 41, 1)); if (!(k > 0)) return;
        const an = num(m, 50, 0) * Math.PI / 180, cs = Math.cos(an) * k, sn = Math.sin(an) * k;
        const ip = [num(m, 10, 0), num(m, 20, 0)];
        const db2 = doc.blocks && doc.blocks[nm];
        /* a saved and reloaded DXF keeps these blocks as editable blocks (doc.blocks) instead of raw ones,
         * so the same view is drawn from whichever form the document holds */
        const base = (tb && tb.base) || (db2 && db2.base) || [0, 0];
        const sub = { a: cs, b: sn, c: -sn, d: cs, tx: ip[0] - (cs * base[0] - sn * base[1]), ty: ip[1] - (sn * base[0] + cs * base[1]) };
        if (tb && Array.isArray(tb.ents)) walk(tb, mul(M, sub), depth + 1);
        else if (db2 && Array.isArray(db2.ents)) drawn(db2.ents, mul(M, sub));
      }
    });
  };
  (doc.raw || []).forEach(r => {
    if (r.type !== "DIMENSION") return; const nm = (r.pairs.find(p => p[0] === 2) || [0, ""])[1].trim();
    const b = byName.get(nm); if (!b || !Array.isArray(b.ents)) return;
    walk(b, ONE, 0);
  });
  return out;
}

// View-only drawing of kept top-level MTEXT and HATCH (read from the carried raw pairs, nothing is written back, not editable, not snappable).
// MTEXT: plain text with the common format codes removed, placed by insertion point, height, rotation and attachment. HATCH: boundary outlines only (polyline paths with bulges, line and circular arc edges); the fill pattern is not drawn. Loops with ellipse or spline edges are counted in "skipped".
const _rgCache = new WeakMap();
function mtextPlain(s) { return String(s).replace(/\\P/g, "\n").replace(/\\~/g, " ").replace(/\\[fFCcHhQqWwTtAa][^;]*;/g, "").replace(/\\[Ll]|\\[Oo]|\\[Kk]/g, "").replace(/\\S([^;^\\]*)[\^\/#]([^;]*);/g, "$1/$2").replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16))).replace(/%%[cC]/g, "\u2300").replace(/%%[dD]/g, "\u00b0").replace(/%%[pP]/g, "\u00b1").replace(/\\\\/g, "\\").replace(/\\([{}])/g, "$1").replace(/[{}]/g, ""); }
// Base direction of one MTEXT line: the first strong letter decides (Arabic, Hebrew and their presentation forms = right to left). Digits and punctuation are neutral.
function mtextRtl(line) { const m = /[A-Za-z\u00C0-\u024F\u0370-\u03FF\u0400-\u04FF\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.exec(line); return !!m && /[\u0590-\u08FF\uFB1D-\uFDFF\uFE70-\uFEFF]/.test(m[0]); }
function rgBulgePts(a, b, bu) { const out = [a]; if (!bu) return out; const ang = 4 * Math.atan(bu), dx = b[0] - a[0], dy = b[1] - a[1], ch = Math.hypot(dx, dy); if (!(ch > 0)) return out; const r = ch / (2 * Math.sin(Math.abs(ang) / 2)), mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2, h = r * Math.cos(ang / 2) * (bu > 0 ? 1 : -1) * (Math.abs(ang) > Math.PI ? -1 : 1), cxp = mx - dy / ch * h, cyp = my + dx / ch * h, a0 = Math.atan2(a[1] - cyp, a[0] - cxp), n = Math.max(4, Math.ceil(Math.abs(ang) / (Math.PI / 24))); for (let i = 1; i < n; i++) { const t = a0 + ang * i / n; out.push([cxp + r * Math.cos(t), cyp + r * Math.sin(t)]); } return out; }
// Display-only SPLINE from a raw record: control points + knots (+ weights when the record carries one per control point), flattened at a tolerance of 1/2000 of the control polygon size. Never written to a file.
function rgSpline(P) { const g = {}; P.forEach(([k, v]) => { (g[k] = g[k] || []).push(v); }); const num = a => (a || []).map(Number), f1 = x => (g[x] && g[x][0] != null ? +g[x][0] : null);
  const xs = num(g[10]), ys = num(g[20]), ctrl = []; for (let i = 0; i < xs.length; i++) ctrl.push([xs[i], ys[i]]);
  if (g[30] && num(g[30]).some(z => Math.abs(z) > 1e-12)) return { why: "3D" }; if ([210, 220, 230].some((c, i) => g[c] && Math.abs(+g[c][0] - (i === 2 ? 1 : 0)) > 1e-9)) return { why: "tilted" };
  const deg = f1(71); if (!deg || !xs.length) return { why: "no control points" }; const wt = num(g[41]), s = { degree: deg, ctrl, knots: num(g[40]), weights: wt.length === ctrl.length && wt.length ? wt : null };
  if (_SPL().validate(s).length) return { why: "invalid" }; let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity; ctrl.forEach(q => { x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); });
  const tol = Math.max(Math.hypot(x1 - x0, y1 - y0) / 2000, 1e-9), res = _SG().flatten(s, tol, { maxPts: 4000 }); if (res.errors.length || res.pts.length < 2) return { why: "flatten" }; return { pts: res.pts, layer: String((g[8] || ["0"])[0]).trim() }; }
function rawGeom(doc) {
  const base = rawGeomOne(doc), blk = rawBlockItems(doc); if (!blk.items.length && !blk.skipped) return base;
  const k = (doc.raw || []).length + "|" + blk.sig; if (_rgMix.k === k && _rgMix.b === base) return _rgMix.r;
  const r = Object.assign({}, base, { items: base.items.concat(blk.items), skipped: base.skipped + blk.skipped, inBlocks: blk.items.length }); _rgMix = { k, b: base, r }; return r; }
let _rgMix = {};
const _rbCache = new WeakMap(); let _rbOne = { k: null, r: null };
function rawBlockItems(doc) {
  const B = doc && doc.blocks; if (!B) return { items: [], skipped: 0, sig: "" }; const names = Object.keys(B).filter(n => B[n].raw && B[n].raw.length); if (!names.length) return { items: [], skipped: 0, sig: "" };
  const qk = (doc._v || 0) + "|" + (doc.ents || []).length; if (_rbOne.q === qk && _rbOne.e === doc.ents && _rbOne.d === doc.blocks) return _rbOne.r;
  const useful = new Set(names); const ins = []; const sigp = []; (doc.ents || []).forEach(e => { if (e.t === "INSERT") { ins.push(e); sigp.push(e.name + "," + e.p[0] + "," + e.p[1] + "," + (e.s || 1) + "," + (e.rot || 0) + "," + e.layer); } });
  const sig = (doc._v || 0) + "|" + ins.length + "#" + names.length + "#" + Object.keys(B).length + "|" + (ins.length ? ins[0].p[0] + "," + ins[ins.length - 1].p[1] : ""); if (_rbOne.k === sig && _rbOne.d === doc.blocks) return _rbOne.r;
  const items = [], st = { skipped: 0 }, one = n => { const b = B[n]; let h = _rbCache.get(b.raw); if (!h || h.n !== b.raw.length) { h = { n: b.raw.length, r: rawGeomOne({ raw: b.raw }), sp: [] }; b.raw.forEach(q => { if (q.type === "SPLINE") { const r = rgSpline(q.pairs || []); if (r.pts) h.sp.push(r); else h.r = Object.assign({}, h.r, { skipped: h.r.skipped + 1 }); } }); _rbCache.set(b.raw, h); } return h; };
  const mul = (M, N) => ({ a: M.a * N.a + M.c * N.b, b: M.b * N.a + M.d * N.b, c: M.a * N.c + M.c * N.d, d: M.b * N.c + M.d * N.d, tx: M.a * N.tx + M.c * N.ty + M.tx, ty: M.b * N.tx + M.d * N.ty + M.ty });
  const insM = (e, d) => { const k = e.s || 1, an = (e.rot || 0) * Math.PI / 180, c = Math.cos(an) * k, sn = Math.sin(an) * k; return { a: c, b: sn, c: -sn, d: c, tx: e.p[0] - (c * d.base[0] - sn * d.base[1]), ty: e.p[1] - (sn * d.base[0] + c * d.base[1]) }; };
  const ap = (M, q) => [M.a * q[0] + M.c * q[1] + M.tx, M.b * q[0] + M.d * q[1] + M.ty];
  const walk = (n, M, lay, dep) => { if (items.length > 30000 || dep > 8) { st.skipped++; return; } const b = B[n]; if (!b) return; const sc = Math.hypot(M.a, M.b), ang = Math.atan2(M.b, M.a) * 180 / Math.PI; const L = l => (l === "0" || !l) ? lay : l;
    if (b.raw && b.raw.length) { const h = one(n); st.skipped += h.r.skipped; h.r.items.forEach(it => { if (it.t === "HP") items.push({ t: "HP", loops: it.loops.map(lp => lp.map(q => ap(M, q))), layer: L(it.layer), solid: it.solid }); else if (it.t === "MT") items.push(Object.assign({}, it, { p: ap(M, it.p), h: it.h * sc, w: it.w * sc, rot: it.rot + ang, layer: L(it.layer) })); }); h.sp.forEach(q => items.push({ t: "SP", pts: q.pts.map(u => ap(M, u)), layer: L(q.layer) })); }
    b.ents.forEach(be => { if (be.t === "INSERT" && B[be.name]) { const d2 = B[be.name]; walk(be.name, mul(M, insM(be, d2)), L(be.layer), dep + 1); } }); };
  const reach = new Map(); const hasRaw = n => { if (reach.has(n)) return reach.get(n); reach.set(n, false); const b = B[n]; let r = !!(b && b.raw && b.raw.length); if (!r && b) r = b.ents.some(be => be.t === "INSERT" && B[be.name] && hasRaw(be.name)); reach.set(n, r); return r; };
  ins.forEach(e => { const d = B[e.name]; if (!d || !hasRaw(e.name)) return; if (doc.layers && doc.layers[e.layer] && doc.layers[e.layer].off) return; walk(e.name, insM(e, d), e.layer, 0); });
  const r = { items, skipped: st.skipped, sig }; _rbOne = { k: sig, q: qk, e: doc.ents, d: doc.blocks, r }; return r; }
function rawGeomOne(doc) {
  const raw = doc && doc.raw; if (!raw || !raw.length) return { items: [], skipped: 0, mtext: 0, hatch: 0 }; const hit = _rgCache.get(raw); if (hit && hit.n === raw.length) return hit.r;
  const items = [], r = { items, skipped: 0, mtext: 0, hatch: 0 }; const f = (x, d) => { const v = parseFloat(x); return isFinite(v) ? v : d; };
  raw.forEach(q => { if (q.type === "SPLINE") { const sp = rgSpline(q.pairs || []); if (sp.pts) items.push({ t: "SP", pts: sp.pts, layer: sp.layer }); else r.skipped++; return; } if (q.type !== "MTEXT" && q.type !== "HATCH") return; const P = q.pairs || [], g = k => { const x = P.find(p => p[0] === k); return x ? x[1] : undefined; }, layer = String(g(8) == null ? "0" : g(8)).trim();
    if (q.type === "MTEXT") { const x = f(g(10), NaN), y = f(g(20), NaN), h = f(g(40), NaN); if (!isFinite(x) || !isFinite(y) || !(h > 0)) { r.skipped++; return; } const txt = mtextPlain(P.filter(p => p[0] === 3).map(p => p[1]).join("") + (g(1) || "")); let rot = f(g(50), 0); if (g(11) != null && g(50) == null) rot = Math.atan2(f(g(21), 0), f(g(11), 1)) * 180 / Math.PI; const lines = txt.split("\n"); items.push({ t: "MT", p: [x, y], h, rot, att: parseInt(g(71)) || 1, lines, rtl: lines.map(mtextRtl), w: f(g(41), 0), layer }); r.mtext++; return; }
    // HATCH
    let i = P.findIndex(p => p[0] === 91); if (i < 0) { r.skipped++; return; } let nl = parseInt(P[i][1]) || 0, bad = false; i++; const loops = [];
    for (let l = 0; l < nl && i < P.length; l++) { while (i < P.length && P[i][0] !== 92) i++; if (i >= P.length) { bad = true; break; } const fl = parseInt(P[i][1]) || 0; i++; const pts = []; let lbad = false;
      if (fl & 2) { let bulge = 0, closed = 1, nv = 0; while (i < P.length && P[i][0] !== 93) { if (P[i][0] === 72) bulge = parseInt(P[i][1]) || 0; if (P[i][0] === 73) closed = parseInt(P[i][1]) || 0; i++; } nv = i < P.length ? parseInt(P[i][1]) || 0 : 0; i++; const vs = []; for (let k = 0; k < nv && i < P.length; k++) { if (P[i][0] !== 10) { bad = true; break; } const v = [f(P[i][1], NaN), f(P[i + 1] && P[i + 1][1], NaN), 0]; i += 2; if (bulge && P[i] && P[i][0] === 42) { v[2] = f(P[i][1], 0); i++; } vs.push(v); }
        vs.forEach((v, k) => { const nx = vs[(k + 1) % vs.length]; if (k === vs.length - 1 && !closed) pts.push([v[0], v[1]]); else rgBulgePts([v[0], v[1]], [nx[0], nx[1]], v[2]).forEach(u => pts.push(u)); }); if (closed && pts.length) pts.push(pts[0]); }
      else { let ne = 0; while (i < P.length && P[i][0] !== 93) i++; ne = i < P.length ? parseInt(P[i][1]) || 0 : 0; i++; for (let k = 0; k < ne && i < P.length; k++) { const ty = parseInt(P[i][1]) || 0; i++; if (ty === 1) { const a = [f(P[i][1], NaN), f(P[i + 1][1], NaN)], b = [f(P[i + 2][1], NaN), f(P[i + 3][1], NaN)]; i += 4; if (!pts.length) pts.push(a); pts.push(b); }
          else if (ty === 2) { const c = [f(P[i][1], NaN), f(P[i + 1][1], NaN)], rr = f(P[i + 2][1], NaN), a0 = f(P[i + 3][1], NaN), a1 = f(P[i + 4][1], NaN), ccw = parseInt(P[i + 5] && P[i + 5][1]); i += 6; let s0 = a0 * Math.PI / 180, s1 = a1 * Math.PI / 180; if (ccw === 0) { if (s1 > s0) s1 -= 2 * Math.PI; } else if (s1 < s0) s1 += 2 * Math.PI; const n = Math.max(6, Math.ceil(Math.abs(s1 - s0) / (Math.PI / 24))); for (let u = 0; u <= n; u++) { const t = s0 + (s1 - s0) * u / n; pts.push([c[0] + rr * Math.cos(t), c[1] + rr * Math.sin(t)]); } }
          else { bad = true; lbad = true; while (i < P.length && P[i][0] !== 72 && P[i][0] !== 97 && P[i][0] !== 92 && P[i][0] !== 75) i++; if (i < P.length && P[i][0] === 72) { /* next edge */ } } } }
      while (i < P.length && P[i][0] !== 92 && P[i][0] !== 75 && P[i][0] !== 97) i++; if (i < P.length && P[i][0] === 97) { const nsrc = parseInt(P[i][1]) || 0; i++; i += nsrc * 0; while (i < P.length && P[i][0] === 330) i++; }
      if (!lbad && pts.length > 1 && pts.every(u => isFinite(u[0]) && isFinite(u[1]))) loops.push(pts); else bad = true; }
    if (loops.length) { const solid = String(g(2) || "").trim().toUpperCase() === "SOLID" && parseInt(g(70)) === 1 && !(parseInt(g(450)) > 0); items.push({ t: "HP", loops, layer, solid }); r.hatch++; if (solid) r.solid = (r.solid || 0) + 1; } if (bad) r.skipped++; });
  _rgCache.set(raw, { n: raw.length, r }); return r;
}
// ---- PDF plot at a stated scale (vector linework only). No default scale or unit: both must be given. ----
const PAPERS = { A4: [210, 297], A3: [297, 420], A2: [420, 594], A1: [594, 841], A0: [841, 1189], B2: [500, 707] };
// RC64 quantity table: lengths and areas per layer with the unit stated. unit is REQUIRED (no default). Basis is as drawn: no deductions, no overlap removal, so the area columns are never added together.
function qtyTable(doc, o) {
  o = o || {}; const unit = String(o.unit == null ? "" : o.unit).trim();
  if (!unit) throw new Error("quantity table needs the drawing unit (for example m, cm, mm), no default");
  if (!/^[A-Za-z0-9 .\/\-]{1,12}$/.test(unit)) throw new Error("unit: 1 to 12 letters or digits");
  const u = unit, u2 = unit + "2", f = v => +(+v).toFixed(4);
  const COLS = [["layer", "Layer"], ["len", "Length of lines and polylines (" + u + ")"], ["arc", "Arc length (" + u + ")"], ["parea", "Closed polyline area (" + u2 + ")"], ["harea", "Hatch area (" + u2 + ")"], ["carea", "Circle area (" + u2 + ")"], ["earea", "Full ellipse area (" + u2 + ")"], ["n", "Circles"], ["ins", "Block inserts"]];
  const raw = doc.boq(), rows = raw.map(x => ({ layer: x.layer, hidden: !!x.hidden, len: f(x.length), arc: f(x.arcLength), parea: f(x.area), harea: f(x.hatchArea || 0), carea: f(x.circleArea), earea: f(x.ellipseArea || 0), n: x.circles, ins: x.inserts || 0 }));
  const tot = { layer: "TOTAL" }; ["len", "arc", "parea", "harea", "carea", "earea", "n", "ins"].forEach(k => { tot[k] = f(rows.reduce((a, r) => a + r[k], 0)); });
  const bad = raw.reduce((a, x) => a + (x.invalidAreas || 0), 0), unc = raw.reduce((a, x) => a + (x.uncheckedAreas || 0), 0), hid = rows.filter(r => r.hidden).length;
  const notes = ["Lengths in " + u + ", areas in " + u2 + ", exactly as drawn (nothing converted).", "Basis: measured from the drawing geometry, no deductions for openings and no removal of overlaps. The area columns are separate and are not added together.", "Layer rows marked * are hidden layers; they are included."];
  if (bad) notes.push(bad + " closed polyline or hatch with crossing edges has no area (counted as invalid, not in the table).");
  if (unc) notes.push(unc + " polyline area could not be checked for crossing edges and is included as drawn.");
  if (hid) notes.push(hid + " hidden layer(s) included.");
  const gd = v => { v = String(v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const all = rows.concat([tot]);
  const csv = "\ufeff" + COLS.map(c => gd(c[1])).join(",") + "\n" + all.map(r => COLS.map(c => c[0] === "layer" ? gd(r.layer + (r.hidden ? "*" : "")) : r[c[0]]).join(",")).join("\n") + "\n\n" + notes.map(n => "# " + n).join("\n") + "\n";
  // PDF: A4 landscape, Helvetica, text only. Non-Latin layer names print as ? (the CSV keeps them).
  const lat = z => String(z).replace(/[^\x20-\x7e]/g, "?"), esc = z => lat(z).replace(/[\\()]/g, "\\$&"), nonlat = rows.filter(r => /[^\x20-\x7e]/.test(r.layer)).length;
  if (nonlat) notes.push(nonlat + " layer name(s) have non-Latin letters and print as ? in the PDF; the CSV has them.");
  const W = 842, H = 595, X = [30, 190, 262, 334, 406, 478, 550, 622, 672], pages = []; let cur = null, y = 0;
  const hdr = ["Layer", "Length", "Arc len", "Poly area", "Hatch area", "Circle area", "Ellipse area", "Circles", "Inserts"];
  const np = () => { cur = []; pages.push(cur); y = H - 40; cur.push("BT /F2 14 Tf 30 " + y + " Td (" + esc("Quantity table" + (o.title ? ": " + o.title : "")) + ") Tj ET"); y -= 18; cur.push("BT /F1 9 Tf 30 " + y + " Td (" + esc("Lengths in " + u + ", areas in " + u2 + ", as drawn. Layer * = hidden.") + ") Tj ET"); y -= 20; cur.push("BT /F2 9 Tf " + hdr.map((h, i) => (i ? "1 0 0 1 " + X[i] + " " + y + " Tm" : "1 0 0 1 " + X[i] + " " + y + " Tm") + " (" + esc(h) + ") Tj").join(" ") + " ET"); y -= 14; };
  np();
  all.forEach((r, ri) => { if (y < 150 && ri < all.length - 1 || y < 40) np(); const vals = [r.layer.slice(0, 26) + (r.hidden ? "*" : ""), r.len, r.arc, r.parea, r.harea, r.carea, r.earea, r.n, r.ins]; cur.push("BT /F" + (r.layer === "TOTAL" ? 2 : 1) + " 9 Tf " + vals.map((v, i) => "1 0 0 1 " + X[i] + " " + y + " Tm (" + esc(v) + ") Tj").join(" ") + " ET"); y -= 13; });
  y -= 8; notes.forEach(n => { n.match(/.{1,130}(\s|$)/g).forEach(ln => { if (y < 30) np(); cur.push("BT /F1 8 Tf 30 " + y + " Td (" + esc(ln.trim()) + ") Tj ET"); y -= 11; }); });
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", null, "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"], kids = [];
  pages.forEach(pg => { const cs = pg.join("\n"), ci = objs.length + 1 + 1; kids.push(objs.length + 1); objs.push("<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + W + " " + H + "] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents " + ci + " 0 R >>"); objs.push("<< /Length " + cs.length + " >>\nstream\n" + cs + "\nendstream"); });
  objs[1] = "<< /Type /Pages /Kids [" + kids.map(k => k + " 0 R").join(" ") + "] /Count " + kids.length + " >>";
  let out = "%PDF-1.4\n", offs = []; objs.forEach((b, i) => { offs.push(out.length); out += (i + 1) + " 0 obj\n" + b + "\nendobj\n"; }); const xr = out.length;
  out += "xref\n0 " + (objs.length + 1) + "\n0000000000 65535 f \n" + offs.map(v => String(v).padStart(10, "0") + " 00000 n \n").join("") + "trailer\n<< /Size " + (objs.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xr + "\n%%EOF\n";
  return { rows, total: tot, notes, csv, pdf: out, pages: pages.length };
}
// ---- RC67: takeoff phase 1 (no AI, offline). Rows per layer and per block name with the entity ids behind them. Rule packs take ONLY typed inputs. ----
function takeoff(doc, o) {
  o = o || {}; const unit = String(o.unit == null ? "" : o.unit).trim();
  if (!unit) throw new Error("takeoff needs the drawing unit (for example m, cm, mm), no default");
  if (!/^[A-Za-z0-9 .\/\-]{1,12}$/.test(unit)) throw new Error("unit: 1 to 12 letters or digits");
  const f = v => +(+v).toFixed(4); CURB = doc.blocks; const ids = {};
  const addId = (l, id) => { (ids[l] || (ids[l] = new Set())).add(id); };
  doc.ents.forEach(e0 => { addId(e0.layer, e0.id); if (e0.t === "INSERT") flat(e0).forEach(e => addId(e.layer, e0.id)); });
  const rows = doc.boq().map(x => { const r = { kind: "layer", key: x.layer, hidden: !!x.hidden, len: f(x.length), arc: f(x.arcLength), parea: f(x.area), harea: f(x.hatchArea || 0), carea: f(x.circleArea), earea: f(x.ellipseArea || 0), n: x.circles, ins: x.inserts || 0, texts: x.texts || 0, bad: x.invalidAreas || 0, unc: x.uncheckedAreas || 0, ids: [...(ids[x.layer] || [])] };
    r.measurable = r.len > 0 || r.arc > 0 || r.parea > 0 || r.harea > 0 || r.carea > 0 || r.earea > 0 || r.n > 0 || r.ins > 0; r.review = []; if (!r.measurable) r.review.push(r.texts ? "texts only, nothing to measure" : "nothing measurable on this layer"); if (r.bad) r.review.push(r.bad + " closed shape(s) with crossing edges have no area"); if (r.unc) r.review.push(r.unc + " area(s) could not be checked for crossing edges"); if (r.hidden) r.review.push("hidden layer"); return r; });
  const B = {}; doc.ents.forEach(e => { if (e.t !== "INSERT") return; const b = B[e.name] || (B[e.name] = { kind: "block", key: e.name, count: 0, ids: [], layers: new Set(), review: [] }); b.count++; b.ids.push(e.id); b.layers.add(e.layer); });
  Object.keys(B).sort().forEach(k => { B[k].layers = [...B[k].layers].sort(); rows.push(B[k]); });
  return { unit, rows, notes: ["Measured from the drawing geometry in " + unit + " (areas in " + unit + "2), nothing converted. No deductions for openings and no removal of overlaps.", "Block insert counts are top-level inserts by block name; parts inside blocks are measured under their own layers in the layer rows.", "Every quantity here is computed by code from the geometry and from the inputs you typed. Nothing is guessed."] };
}
/* RC67: duplicate-line cleanup. Removes a LINE lying exactly under another LINE of the SAME layer (same infinite line, inside the other's span), exact duplicates keep the first. Float noise only: coordinates compared at 1e-6 drawing units. Partial overlaps, polylines, arcs and blocks are not touched. */
function dedupeLines(doc) {
  const R = v => Math.round(v * 1e6) / 1e6, G = {}; let seen = 0;
  doc.ents.forEach(e => { if (e.t !== "LINE" || !e.a || !e.b) return; const z0 = +e.a[2] || 0, z1 = +e.b[2] || 0; if (R(z0) !== R(z1)) return; let dx = e.b[0] - e.a[0], dy = e.b[1] - e.a[1]; const L = Math.hypot(dx, dy); if (!(L > 1e-9)) return; dx /= L; dy /= L; if (dx < -1e-12 || (Math.abs(dx) <= 1e-12 && dy < 0)) { dx = -dx; dy = -dy; } const c = -dy * e.a[0] + dx * e.a[1], t0 = dx * e.a[0] + dy * e.a[1], t1 = dx * e.b[0] + dy * e.b[1]; seen++;
    const k = e.layer + "|" + R(dx) + "|" + R(dy) + "|" + R(c) + "|" + R(z0); (G[k] || (G[k] = [])).push({ id: e.id, lo: Math.min(t0, t1), hi: Math.max(t0, t1) }); });
  const rm = []; Object.keys(G).forEach(k => { const g = G[k]; if (g.length < 2) return; g.sort((a, b) => a.lo - b.lo || b.hi - a.hi || a.id - b.id); let end = -Infinity; g.forEach(x => { if (x.hi <= end + 1e-6) rm.push(x.id); else end = Math.max(end, x.hi); }); });
  return { removed: rm, lines: seen };
}
const TK_CLASSES = ["concrete", "formwork", "rebar", "other"];
function takeoffCalc(row, rule, mPerUnit) {
  const out = { items: [], blocked: [], notes: [] }; rule = rule || {}; const cls = rule.cls || ""; const f = v => +(+v).toFixed(4); const N = v => { const s = String(v == null ? "" : v).trim(); return s === "" ? NaN : Number(s); };
  if (!cls) { out.blocked.push("no class chosen"); return out; }
  if (cls === "other") { out.notes.push("counted or measured as drawn, no rule applied"); return out; }
  if (row.kind === "block") { out.blocked.push("concrete, formwork and rebar rules work on layers, not on blocks"); return out; }
  if (!(mPerUnit > 0) || !isFinite(mPerUnit)) { out.blocked.push("drawing unit is not m, cm or mm, so rule results cannot be computed (no conversion is assumed)"); return out; }
  const k = mPerUnit;
  if (cls === "concrete") { const t = N(rule.thk); if (!(t > 0)) out.blocked.push("slab or member thickness (mm)"); const a = row.parea + row.carea; if (!(a > 0)) out.blocked.push("no closed polyline or circle area on this layer"); if (out.blocked.length) return out;
    const am = a * k * k; out.items.push({ k: "area", label: "Area (closed polylines + circles)", v: f(am), u: "m2" }, { k: "vol", label: "Concrete volume = area x thickness", v: f(am * t / 1000), u: "m3" }); out.notes.push("hatch areas and ellipses are not used; no deductions for openings"); return out; }
  if (cls === "formwork") { const h = N(rule.h); if (!(h > 0)) out.blocked.push("formwork height (mm)"); if (!(row.len > 0)) out.blocked.push("no line or polyline length on this layer"); if (out.blocked.length) return out;
    const lm = row.len * k; out.items.push({ k: "len", label: "Length of lines and polylines", v: f(lm), u: "m" }, { k: "area", label: "Formwork area = length x height", v: f(lm * h / 1000), u: "m2" }); out.notes.push("sides only as drawn: no bottoms, no deductions, no waste"); return out; }
  if (cls === "rebar") { const d = N(rule.d), n = N(rule.n), dv = N(rule.div); if (!(d > 0)) out.blocked.push("bar diameter d (mm)"); if (!(n > 0)) out.blocked.push("number of bars per drawn line"); if (!(dv > 0)) out.blocked.push("weight divisor (kg/m = d^2 / divisor)"); if (!(row.len > 0)) out.blocked.push("no line or polyline length on this layer"); if (out.blocked.length) return out;
    const lm = row.len * k * n; out.items.push({ k: "len", label: "Bar length = drawn length x bars", v: f(lm), u: "m" }, { k: "kg", label: "Weight = d^2 / " + dv + " x length", v: f(d * d / dv * lm), u: "kg" }); out.notes.push("no laps, hooks, cover or waste; the divisor is the value you typed"); return out; }
  out.blocked.push("unknown class"); return out;
}
function xlsxBuild(sheets) {
  if (!Array.isArray(sheets) || !sheets.length || sheets.length > 8) throw new Error("xlsx:sheets");
  const X = s => String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
  const col = i => { let s = ""; i++; while (i > 0) { const m = (i - 1) % 26; s = String.fromCharCode(65 + m) + s; i = Math.floor((i - 1) / 26); } return s; };
  const sx = sh => { if (sh.rows.length > 100000) throw new Error("xlsx:rows"); return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>' + sh.rows.map((r, ri) => '<row r="' + (ri + 1) + '">' + r.map((c, ci) => { if (c == null || c === "") return ""; const ref = col(ci) + (ri + 1), bold = ri === 0 && sh.header ? ' s="1"' : ""; if (typeof c === "number") { if (!isFinite(c)) return '<c r="' + ref + '" t="inlineStr"' + bold + "><is><t>" + X(String(c)) + "</t></is></c>"; return '<c r="' + ref + '"' + bold + "><v>" + c + "</v></c>"; } return '<c r="' + ref + '" t="inlineStr"' + bold + '><is><t xml:space="preserve">' + X(c) + "</t></is></c>"; }).join("") + "</row>").join("") + "</sheetData></worksheet>"; };
  const nm = sheets.map(s => X(String(s.name).replace(/[\[\]:*?\/\\]/g, "_").slice(0, 31) || "Sheet"));
  const E = [{ name: "[Content_Types].xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' + sheets.map((s, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>').join("") + "</Types>" },
    { name: "_rels/.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>' },
    { name: "xl/workbook.xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>' + nm.map((n, i) => '<sheet name="' + n + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join("") + "</sheets></workbook>" },
    { name: "xl/_rels/workbook.xml.rels", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' + sheets.map((s, i) => '<Relationship Id="rId' + (i + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join("") + '<Relationship Id="rId' + (sheets.length + 1) + '" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>' },
    { name: "xl/styles.xml", data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>' }];
  sheets.forEach((s, i) => E.push({ name: "xl/worksheets/sheet" + (i + 1) + ".xml", data: sx(s) }));
  return zipStore(E);
}
function takeoffBook(T, rules, mPerUnit) {
  const hdr = ["Kind", "Name", "Class", "Class set by", "Length (" + T.unit + ")", "Arc length (" + T.unit + ")", "Closed polyline area (" + T.unit + "2)", "Hatch area (" + T.unit + "2)", "Circle area (" + T.unit + "2)", "Ellipse area (" + T.unit + "2)", "Circles", "Block inserts", "Inputs typed", "Result 1", "Result 1 unit", "Result 2", "Result 2 unit", "Status", "Notes"];
  const rows = [hdr]; let nrev = 0;
  T.rows.forEach((r, i) => { const ru = rules[i] || {}, c = takeoffCalc(r, ru, mPerUnit), st = []; const inp = []; ["thk", "h", "d", "n", "div"].forEach(k => { if (ru[k] != null && String(ru[k]).trim() !== "") inp.push(k + "=" + String(ru[k]).trim()); });
    const rev = r.review.slice(); if (!ru.cls) rev.push("needs review: no class"); else if (c.blocked.length) rev.push("blocked, missing: " + c.blocked.join("; ")); if (rev.length) nrev++;
    const a = c.items[0], b = c.items[1]; rows.push([r.kind, r.key, ru.cls || "", ru.cls ? (ru.by || "you") : "", r.kind === "layer" ? r.len : "", r.kind === "layer" ? r.arc : "", r.kind === "layer" ? r.parea : "", r.kind === "layer" ? r.harea : "", r.kind === "layer" ? r.carea : "", r.kind === "layer" ? r.earea : "", r.kind === "layer" ? r.n : "", r.kind === "layer" ? r.ins : r.count, inp.join(" "), a ? a.v : "", a ? a.u : "", b ? b.v : "", b ? b.u : "", rev.length ? "NEEDS REVIEW" : "ok", rev.concat(c.notes).join("; ")]); });
  const notes = [["Notes"]].concat(T.notes.map(x => [x])).concat([["Rows marked NEEDS REVIEW have no class or a missing input, or the geometry has a problem. Their results are blank or partial."], ["Quantities are estimates from the drawing and the inputs typed by the user. The engineer in charge must check them."]]);
  const inputs = [["Class", "Input", "Meaning"], ["concrete", "thk (mm)", "member or slab thickness typed by the user"], ["formwork", "h (mm)", "formwork height typed by the user"], ["rebar", "d (mm)", "bar diameter typed by the user"], ["rebar", "n", "bars per drawn line typed by the user"], ["rebar", "div", "weight divisor typed by the user: kg/m = d^2 / div (the app suggests 162 as an assumed value, editable)"]];
  const gd = v => { v = String(v == null ? "" : v); if (/^[=+\-@\t\r]/.test(v)) v = "'" + v; return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }; const csv = "\ufeff" + rows.map(r => r.map(gd).join(",")).join("\n") + "\n\n" + notes.map(r => "# " + (r[0] || "")).join("\n") + "\n";
  return { csv, bytes: xlsxBuild([{ name: "Takeoff", rows, header: true }, { name: "Inputs", rows: inputs, header: true }, { name: "Notes", rows: notes, header: true }]), review: nrev, rows: rows.length - 1 };
}
function plotPDF(doc, o) {
  o = o || {}; CURB = doc.blocks;
  if (!(o.scale > 0) || !isFinite(o.scale)) throw new Error("PLOT needs a scale denominator > 0 (1:scale), no default");
  if (!(o.mmPerUnit > 0) || !isFinite(o.mmPerUnit)) throw new Error("PLOT needs mm per drawing unit > 0 (for example 1000 when the unit is metres), no default");
  const pp = PAPERS[String(o.paper || "").toUpperCase()]; if (!pp) throw new Error("PLOT needs a paper size: " + Object.keys(PAPERS).join(", "));
  let mar = o.margin == null ? 10 : o.margin; if (!(mar >= 0)) throw new Error("bad margin");
  const k = o.mmPerUnit / o.scale, P = [], skip = {}, soft = {}, TX = [], F = []; let nEnt = 0, hatchN = 0;
  const lat = z => /^[\x20-\x7e]*$/.test(String(z)); const CW = 0.6;
  const canR = typeof o.raster === "function", IMG = []; let imgPx = 0;
  const addT = (p, h, rot, lines, att, rtl) => { const ha = att ? (att - 1) % 3 : 0, va = att ? Math.floor((att - 1) / 3) : 0, lh = att ? h * 1.4 : h, tot = lh * lines.length, y0 = att ? (va === 0 ? 0 : va === 1 ? tot / 2 : tot) : 0, th = rot * Math.PI / 180, c = Math.cos(th), sn = Math.sin(th);
    lines.forEach((ln, i) => { let wd = ln.length * CW * h, img = null, bs = 0; if (!lat(ln)) { let r = null; try { r = (IMG.length < 400 && imgPx < 16e6) ? o.raster(ln, h * k, !!(rtl && rtl[i])) : null; } catch (er) { r = null; } if (!r || !(r.wMm > 0) || !(r.hMm > 0) || !/^[0-9a-f]+$/.test(r.hex)) { skip["TEXT could not be drawn"] = (skip["TEXT could not be drawn"] || 0) + 1; return; } imgPx += r.w * r.h; img = r; wd = r.wMm / k; bs = r.baseMm / k; IMG.push(r); }
      const xo = ha === 0 ? 0 : ha === 1 ? -wd / 2 : -wd, yo = att ? y0 - h * 0.8 - i * lh : 0; const wx = (a, b) => [p[0] + a * c - b * sn, p[1] + a * sn + b * c]; TX.push({ q: wx(xo, yo), h, rot, s: ln, img, box: img ? [wx(xo, yo - bs), wx(xo + wd, yo - bs + img.hMm / k)] : [wx(xo, yo - 0.25 * h), wx(xo + wd, yo + 0.8 * h)] }); }); };
  const hidden = l => doc.layers[l] && (doc.layers[l].off || doc.layers[l].frz);
  const add = pts => { if (pts.length > 1) P.push(pts); };
  doc.ents.forEach(e0 => { if (hidden(e0.layer)) return; flat(e0).forEach(e => {
    if (e.t === "LINE") add([e.a, e.b]);
    else if (e.t === "PLINE") { const s = plSegs(e); if (s.length) add([s[0][0]].concat(s.map(q => q[1]))); }
    else if (e.t === "CIRCLE") { const n = 120, q = []; for (let i = 0; i <= n; i++) q.push([e.c[0] + e.r * Math.cos(TAU * i / n), e.c[1] + e.r * Math.sin(TAU * i / n)]); add(q); }
    else if (e.t === "ARC" && (((e.a1 - e.a0) % 360) === 0)) { skip["ARC with equal angles"] = (skip["ARC with equal angles"] || 0) + 1; return; }
    else if (e.t === "ARC") { let sw = (e.a1 - e.a0) % 360; if (sw <= 0) sw += 360; const n = Math.max(4, Math.ceil(sw / 3)), q = []; for (let i = 0; i <= n; i++) { const a = (e.a0 + sw * i / n) * Math.PI / 180; q.push([e.c[0] + e.r * Math.cos(a), e.c[1] + e.r * Math.sin(a)]); } add(q); }
    else if (e.t === "ELLIPSE") add(ellPoly(e, 0));
    else if (e.t === "TEXT") { if ((!lat(e.s) && !canR) || !(e.h > 0)) { const kk = "TEXT non-Latin Arabic"; skip[kk] = (skip[kk] || 0) + 1; return; } addT(e.p, e.h, e.rot || 0, [e.s], 0, [mtextRtl(e.s)]); }
    else if (e.t === "HATCH" && e.pts && e.pts.length > 2) { add(e.pts.concat([e.pts[0]])); hatchN++; }
    else { skip[e.t] = (skip[e.t] || 0) + 1; return; }
    nEnt++; }); });
  { const rg = rawGeom(doc), dg = dimGeom(doc); rg.items.forEach(e => { if (hidden(e.layer)) return;
      if (e.t === "HP") { e.loops.forEach(lp => add(lp.concat([lp[0]]))); hatchN++; if (e.solid) F.push(e.loops); }
      else if (e.t === "SP") add(e.pts);
      else if (e.t === "MT") { if (!canR && (!e.lines.every(lat) || e.rtl.some(x => x))) { skip["MTEXT non-Latin Arabic"] = (skip["MTEXT non-Latin Arabic"] || 0) + 1; return; } const cw = 0.6 * e.h; let ml = e.lines, mr = e.rtl; if (e.w > 0 && ml.some(l => l.length * cw > e.w)) { const nl = [], nr = []; ml.forEach((l, i) => { if (l.length * cw <= e.w) { nl.push(l); nr.push(mr && mr[i]); return; } let cur = ""; l.split(" ").forEach(wd => { const tr = cur ? cur + " " + wd : wd; if (cur && tr.length * cw > e.w) { nl.push(cur); nr.push(mr && mr[i]); cur = wd; } else cur = tr; }); nl.push(cur); nr.push(mr && mr[i]); }); ml = nl; mr = nr; soft["MTEXT line breaks estimated"] = (soft["MTEXT line breaks estimated"] || 0) + 1; } addT(e.p, e.h, e.rot, ml, e.att, mr); } });
    if (rg.skipped) skip["HATCH/MTEXT not drawable"] = rg.skipped;
    dg.forEach(q => { if (q.t === "LINE") add([q.a, q.b]); else if (q.t === "SOLID") F.push([[q.pts[0], q.pts[1], q.pts[3], q.pts[2]]]); else if (q.t === "DTEXT") { if (!lat(q.s) && !canR) skip["DIMENSION text non-Latin"] = (skip["DIMENSION text non-Latin"] || 0) + 1; else addT(q.p, q.h, q.rot, [q.s], q.mt ? 5 : 0); } });
    const names = new Set(((doc.xraw && doc.xraw.blocks) || []).map(b => b.name)); let nd = 0; (doc.raw || []).forEach(r => { if (r.type === "DIMENSION") { const nm = (r.pairs.find(q => q[0] === 2) || [0, ""])[1].trim(); if (!names.has(nm)) nd++; } });
    if (nd) skip["DIMENSION without drawable geometry"] = nd; }
  (doc.raw || []).forEach(r => { if (["DIMENSION", "MTEXT", "HATCH"].includes(r.type)) return; if (r.type === "SPLINE" && rgSpline(r.pairs || []).pts) return; const k = "kept " + (r.type || "?"); skip[k] = (skip[k] || 0) + 1; });
  if (!P.length && !TX.length) throw new Error("nothing to plot (no visible LINE, PLINE, CIRCLE, ARC, ELLIPSE)");
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity; P.concat(TX.map(t => t.box), [].concat(...F)).forEach(q => q.forEach(p => { if (!isFinite(p[0]) || !isFinite(p[1])) throw new Error("non-finite coordinate, plot refused"); x0 = Math.min(x0, p[0]); y0 = Math.min(y0, p[1]); x1 = Math.max(x1, p[0]); y1 = Math.max(y1, p[1]); }));
  let winOn = false; if (o.window != null) { const wv = o.window; if (!Array.isArray(wv) || wv.length !== 4 || !wv.every(v => typeof v === "number" && isFinite(v))) throw new Error("PLOT window needs four finite numbers"); const wx0 = Math.min(wv[0], wv[2]), wx1 = Math.max(wv[0], wv[2]), wy0 = Math.min(wv[1], wv[3]), wy1 = Math.max(wv[1], wv[3]); if (!(wx1 - wx0 > 0) || !(wy1 - wy0 > 0)) throw new Error("PLOT window has no area"); if (wx1 < x0 || wx0 > x1 || wy1 < y0 || wy0 > y1) throw new Error("nothing to plot inside the window"); x0 = wx0; x1 = wx1; y0 = wy0; y1 = wy1; winOn = true; }
  const skKeys = Object.keys(skip), incomplete = skKeys.length > 0; if (incomplete && mar < 18) mar = 18;
  const w = (x1 - x0) * k, h = (y1 - y0) * k; let W = pp[0], H = pp[1];
  const fits = (a, b) => w <= a - 2 * mar + 1e-9 && h <= b - 2 * mar + 1e-9;
  if (!fits(W, H)) { if (fits(H, W)) { const t = W; W = H; H = t; } else { const uw = w / k, uh = h / k, STD = [1, 2, 5, 10, 20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 500, 750, 1000, 2000, 2500, 5000, 10000, 20000, 50000, 100000]; const okS = (S, a, b) => uw * o.mmPerUnit / S <= a - 2 * mar + 1e-9 && uh * o.mmPerUnit / S <= b - 2 * mar + 1e-9; const need = P0 => STD.find(S => okS(S, P0[0], P0[1]) || okS(S, P0[1], P0[0])) || null; const fitErr = new Error("drawing does not fit: " + w.toFixed(1) + " x " + h.toFixed(1) + " mm at 1:" + o.scale + " on " + o.paper + " with " + mar + " mm margin; choose a larger paper or a smaller scale (no automatic shrink)"); fitErr.fit = { unitsW: uw, unitsH: uh, mmPerUnit: o.mmPerUnit, scale: o.scale, paper: String(o.paper).toUpperCase(), need: need(pp), needA3: need(PAPERS.A3), needA1: need(PAPERS.A1) }; throw fitErr; } }
  const ox = (W - w) / 2, oy = (H - h) / 2, MM = 72 / 25.4, f = v => (+(v * MM).toFixed(3)).toString();
  let st = ""; const TM0 = null; const TM = pt => f(ox + (pt[0] - x0) * k) + " " + f(oy + (pt[1] - y0) * k);
  if (winOn) st += "q " + f(ox) + " " + f(oy) + " " + f(w) + " " + f(h) + " re W n\n";
  F.forEach(ls => { st += "0.75 g\n"; ls.forEach(lp => { st += lp.map((pt, i) => TM(pt) + (i ? " l" : " m")).join("\n") + "\nh\n"; }); st += "f*\n"; }); st += "0 g\n0.25 w 0 J 0 j\n";
  TX.forEach(t => { const th = t.rot * Math.PI / 180, sz = +(t.h * k * MM).toFixed(3); if (t.img) { const n = IMG.indexOf(t.img) + 1, wp = t.img.wMm * MM, hp = t.img.hMm * MM, bp = t.img.baseMm * MM, c = Math.cos(th), sn = Math.sin(th), px = (ox + (t.q[0] - x0) * k) * MM + bp * sn, py = (oy + (t.q[1] - y0) * k) * MM - bp * c, r = v => (+v.toFixed(4)).toString(); st += "q " + r(wp * c) + " " + r(wp * sn) + " " + r(-hp * sn) + " " + r(hp * c) + " " + r(px) + " " + r(py) + " cm /Im" + n + " Do Q\n"; } else if (sz > 0) st += "BT /F1 " + sz + " Tf " + (+Math.cos(th).toFixed(6)) + " " + (+Math.sin(th).toFixed(6)) + " " + (+(-Math.sin(th)).toFixed(6)) + " " + (+Math.cos(th).toFixed(6)) + " " + TM(t.q) + " Tm (" + String(t.s).replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)") + ") Tj ET\n"; });
  P.forEach(q => { st += q.map((p, i) => f(ox + (p[0] - x0) * k) + " " + f(oy + (p[1] - y0) * k) + (i ? " l" : " m")).join("\n") + "\nS\n"; });
  if (winOn) st += "Q\n";
  const esc = x => String(x).replace(/[^\x20-\x7e]/g, "?").replace(/\\/g, "\\\\").replace(/\(/g, "\\(").replace(/\)/g, "\\)"), WP = W * MM, HP = H * MM, tx = (x, y, sz, t) => "BT /F1 " + sz + " Tf " + (+x.toFixed(2)) + " " + (+y.toFixed(2)) + " Td (" + esc(t) + ") Tj ET\n";
  const note = "Scale 1:" + o.scale + " at " + o.mmPerUnit + " mm per drawing unit, paper " + String(o.paper).toUpperCase() + ". Verify with a known dimension before use." + (winOn ? " Window only: x " + (+x0.toFixed(3)) + " to " + (+x1.toFixed(3)) + ", y " + (+y0.toFixed(3)) + " to " + (+y1.toFixed(3)) + " (drawing units)." : "");
  st += tx(14, 8, 7, note); if (Object.keys(soft).length) st += tx(14, hatchN ? 26 : 17, 7, "MTEXT: line breaks are estimated, they can differ from the original wrapping."); if (hatchN) st += tx(14, 17, 7, "Hatch: outlines only, patterns and fills of non-solid hatches are not drawn.");
  if (incomplete) { const l1 = "INCOMPLETE PLOT - NOT SHOWN: " + skKeys.slice(0, 6).map(q => q + " x" + skip[q]).join(", ") + (skKeys.length > 6 ? ", ..." : ""), l2 = "Text, hatch, solid or kept entities of the drawing are missing from this sheet. NOT FOR SITE USE."; const bw = Math.min(WP - 20, Math.max(l1.length, l2.length) * 5.6 + 12);
    [[HP - 36, HP - 6], [6, 36]].forEach(([ya, yb]) => { if (ya === 6) { st += "0.5 w " + 10 + " " + 20 + " " + (+bw.toFixed(1)) + " " + 26 + " re S\n"; st += tx(16, 36, 9, l1); st += tx(16, 26, 9, l2); } else { st += "0.5 w 10 " + (HP - 36) + " " + (+bw.toFixed(1)) + " 28 re S\n"; st += tx(16, HP - 18, 9, l1); st += tx(16, HP - 30, 9, l2); } }); }
  const objs = ["<< /Type /Catalog /Pages 2 0 R >>", "<< /Type /Pages /Count 1 /Kids [4 0 R] >>", "<< /Length " + st.length + " >>\nstream\n" + st + "endstream", "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 " + f(W) + " " + f(H) + "] /Resources << /Font << /F1 5 0 R >>" + (IMG.length ? " /XObject << " + IMG.map((m, i) => "/Im" + (i + 1) + " " + (6 + i) + " 0 R").join(" ") + " >>" : "") + " >> /Contents 3 0 R >>", "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>"].concat(IMG.map(m => { const d = m.hex + ">"; return "<< /Type /XObject /Subtype /Image /Width " + m.w + " /Height " + m.h + " /ImageMask true /BitsPerComponent 1 /Filter /ASCIIHexDecode /Length " + d.length + " >>\nstream\n" + d + "\nendstream"; }));
  let out = "%PDF-1.4\n", offs = []; objs.forEach((b, i) => { offs.push(out.length); out += (i + 1) + " 0 obj\n" + b + "\nendobj\n"; });
  const xr = out.length; out += "xref\n0 " + (objs.length + 1) + "\n0000000000 65535 f \n"; offs.forEach(v => { out += String(v).padStart(10, "0") + " 00000 n \n"; }); out += "trailer\n<< /Size " + (objs.length + 1) + " /Root 1 0 R >>\nstartxref\n" + xr + "\n%%EOF\n";
  return { incomplete, pdf: out, paperMm: [W, H], drawingMm: [w, h], scale: o.scale, polylines: P.length, entities: nEnt, skipped: skip, soft, window: winOn ? [x0, y0, x1, y1] : null };
}

const PLOT_STD = [1, 2, 5, 10, 20, 25, 50, 75, 100, 125, 150, 200, 250, 300, 500, 750, 1000, 2000, 2500, 5000, 10000, 20000, 50000, 100000];
// Automatic scale: the largest standard scale (smallest denominator) at which the whole drawing, or the window, fits the chosen sheet. Refuses on bad units like plotPDF.
function plotAuto(doc, o) {
  if (!(o.mmPerUnit > 0) || !isFinite(o.mmPerUnit)) throw new Error("PLOT needs mm per drawing unit > 0 (for example 1000 when the unit is metres), no default");
  const pp = PAPERS[String(o.paper || "").toUpperCase()]; if (!pp) throw new Error("PLOT needs a paper size: " + Object.keys(PAPERS).join(", "));
  const mar = 18, S0 = PLOT_STD[PLOT_STD.length - 1]; let base; try { base = plotPDF(doc, Object.assign({}, o, { scale: S0 })); } catch (e) { if (e && e.fit) throw new Error("drawing is too large even at 1:" + S0 + " on " + o.paper + "; choose a larger paper"); throw e; }
  const uw = base.drawingMm[0] * S0 / o.mmPerUnit, uh = base.drawingMm[1] * S0 / o.mmPerUnit;
  const fit = (S, a, b) => uw * o.mmPerUnit / S <= a - 2 * mar && uh * o.mmPerUnit / S <= b - 2 * mar;
  let i = PLOT_STD.findIndex(S => fit(S, pp[0], pp[1]) || fit(S, pp[1], pp[0]));
  if (i < 0) { const e = new Error("drawing is too large even at 1:" + S0 + " on " + o.paper + "; choose a larger paper"); throw e; }
  for (; i < PLOT_STD.length; i++) { try { const r = plotPDF(doc, Object.assign({}, o, { scale: PLOT_STD[i] })); r.auto = true; return r; } catch (e) { if (!(e && e.fit)) throw e; } }
  throw new Error("no standard scale fits this drawing on " + o.paper);
}
// Block names kept from a file (R2000+ rules, EXTNAMES=1): 1..255 characters, spaces allowed, none of < > / \ " : ; ? * | , = ` and no control characters, no leading/trailing space. Names typed in the app keep the shorter 31-character rule in defineBlock.
function extBlockNameOk(n) { return typeof n === "string" && n.length >= 1 && n.length <= 255 && !/[<>\/\\":;?*|,=`\u0000-\u001f\u007f]/.test(n) && n === n.trim(); }
// RC55: CSV text for the stakeout export. order, unit and start are REQUIRED (typed by the user); returns {err} when one is missing. No datum or projection is assigned.
function stakeCsv(rows, o) {
  o = o || {}; if (o.order !== "EN" && o.order !== "NE") return { err: "order" }; const unit = String(o.unit == null ? "" : o.unit).trim(); if (!unit) return { err: "unit" };
  const st = Number(o.start); if (!Number.isInteger(st) || st < 0 || String(o.start).trim() === "") return { err: "start" };
  const guard = v => { v = String(v == null ? "" : v).replace(/[\r\n]+/g, " "); if (/^[=+\-@\t]/.test(v)) v = "'" + v; return /[",]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; };
  const n6 = v => (+v).toFixed(6), EN = o.order === "EN", cm = x => String(x).replace(/[\r\n]+/g, " ");
  const np = rows.filter(r => r.src === "PLINE").length, ni = rows.filter(r => r.src === "INSERT").length, nz = rows.filter(r => r.z == null).length;
  const L = ["# OSACAD stakeout points export (preliminary: check against the drawing before staking out)",
    "# Columns: PointNo," + (EN ? "Easting,Northing" : "Northing,Easting") + ",Elevation,Description",
    "# Drawing X is written as Easting and drawing Y as Northing. OSACAD assigns no datum, projection or origin; coordinates are the drawing's own.",
    "# Units: " + cm(unit) + " (typed by the user; no conversion applied). Values are written to 6 decimals.",
    "# Elevation is blank where the drawing entity has none (it is never filled with 0).",
    "# Point numbers: sequential from " + st + ", step 1 (assigned in drawing order). Description: layer for polyline vertices, block name for block insertions.",
    "# Rows: " + rows.length + " (" + np + " polyline vertices, " + ni + " block insertions, " + nz + " without elevation). Repeated coordinates are not removed.",
    "PointNo," + (EN ? "Easting,Northing" : "Northing,Easting") + ",Elevation,Description"];
  rows.forEach((r, i) => L.push([st + i, EN ? n6(r.x) : n6(r.y), EN ? n6(r.y) : n6(r.x), r.z == null ? "" : n6(r.z), guard(r.desc)].join(",")));
  return { text: L.join("\n") + "\n", count: rows.length };
}

// ---- RC59: .osacad package = a zip with STORED entries (no compression: photos are already compressed). Pure JS so the desktop gate can prove it. ----
const CRCT = (() => { const tb = new Uint32Array(256); for (let n = 0; n < 256; n++) { let x = n; for (let k = 0; k < 8; k++) x = x & 1 ? 0xEDB88320 ^ (x >>> 1) : x >>> 1; tb[n] = x >>> 0; } return tb; })();
function crc32(u) { let c = 0xFFFFFFFF; for (let i = 0; i < u.length; i++) c = CRCT[(c ^ u[i]) & 255] ^ (c >>> 8); return (c ^ 0xFFFFFFFF) >>> 0; }
const U8E = s => { const o = []; for (const ch of String(s)) { const c = ch.codePointAt(0); if (c < 128) o.push(c); else if (c < 2048) o.push(192 | c >> 6, 128 | c & 63); else if (c < 65536) o.push(224 | c >> 12, 128 | c >> 6 & 63, 128 | c & 63); else o.push(240 | c >> 18, 128 | c >> 12 & 63, 128 | c >> 6 & 63, 128 | c & 63); } return new Uint8Array(o); };
function zipStore(entries) {
  if (!Array.isArray(entries) || !entries.length) throw new Error("zip:empty");
  if (entries.length > 400) throw new Error("zip:many");
  const parts = [], cds = []; let off = 0;
  const d0 = new Date(); const dt = ((d0.getHours() << 11) | (d0.getMinutes() << 5) | (d0.getSeconds() >> 1)) & 0xffff, dd = (((d0.getFullYear() - 1980) << 9) | ((d0.getMonth() + 1) << 5) | d0.getDate()) & 0xffff;
  for (const e of entries) {
    const nm = U8E(e.name); if (nm.length > 200) throw new Error("zip:name");
    if (/^\//.test(e.name) || e.name.includes("..") || e.name.includes("\\") || /:\//.test(e.name)) throw new Error("zip:badname");
    const data = e.data instanceof Uint8Array ? e.data : U8E(String(e.data));
    if (data.length > 62914560) throw new Error("zip:big");
    const crc = crc32(data);
    const h = new Uint8Array(30 + nm.length), v = new DataView(h.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, 0x0800, true); v.setUint16(8, 0, true); v.setUint16(10, dt, true); v.setUint16(12, dd, true);
    v.setUint32(14, crc, true); v.setUint32(18, data.length, true); v.setUint32(22, data.length, true); v.setUint16(26, nm.length, true); v.setUint16(28, 0, true); h.set(nm, 30);
    const cd = new Uint8Array(46 + nm.length), w = new DataView(cd.buffer);
    w.setUint32(0, 0x02014b50, true); w.setUint16(4, 20, true); w.setUint16(6, 20, true); w.setUint16(8, 0x0800, true); w.setUint16(12, dt, true); w.setUint16(14, dd, true);
    w.setUint32(16, crc, true); w.setUint32(20, data.length, true); w.setUint32(24, data.length, true); w.setUint16(28, nm.length, true); w.setUint32(42, off, true); cd.set(nm, 46);
    parts.push(h, data); cds.push(cd); off += h.length + data.length;
  }
  const cdOff = off; let cdLen = 0; cds.forEach(c => { cdLen += c.length; });
  const end = new Uint8Array(22), ev = new DataView(end.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, entries.length, true); ev.setUint16(10, entries.length, true); ev.setUint32(12, cdLen, true); ev.setUint32(16, cdOff, true);
  let total = off + cdLen + 22; const out = new Uint8Array(total); let p = 0;
  parts.forEach(x => { out.set(x, p); p += x.length; }); cds.forEach(x => { out.set(x, p); p += x.length; }); out.set(end, p);
  return out;
}
function zipRead(u) {
  if (!(u instanceof Uint8Array) || u.length < 22) throw new Error("zip:small");
  let eocd = -1; const lo = Math.max(0, u.length - 65557);
  for (let i = u.length - 22; i >= lo; i--) { if (u[i] === 0x50 && u[i + 1] === 0x4b && u[i + 2] === 0x05 && u[i + 3] === 0x06) { eocd = i; break; } }
  if (eocd < 0) throw new Error("zip:eocd");
  const v = new DataView(u.buffer, u.byteOffset, u.length);
  const n = v.getUint16(eocd + 10, true), cdOff = v.getUint32(eocd + 16, true), cdLen = v.getUint32(eocd + 12, true);
  if (n > 400) throw new Error("zip:many");
  if (cdOff + cdLen > u.length) throw new Error("zip:dir");
  const out = Object.create(null); let p = cdOff, total = 0;  /* RC60: null-proto map: a __proto__ entry name cannot hijack the prototype */
  for (let k = 0; k < n; k++) {
    if (v.getUint32(p, true) !== 0x02014b50) throw new Error("zip:dir");
    const method = v.getUint16(p + 10, true), crc = v.getUint32(p + 16, true), sz = v.getUint32(p + 24, true), nl = v.getUint16(p + 28, true), el = v.getUint16(p + 30, true), cl = v.getUint16(p + 32, true), lh = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(u.subarray(p + 46, p + 46 + nl));
    if (method !== 0) throw new Error("zip:method:" + name);
    if (name.startsWith("/") || name.includes("..") || name.includes("\\") || name.includes(":")) throw new Error("zip:badname:" + name);
    if (name in out) throw new Error("zip:dup:" + name);  /* RC60: duplicate entry names refused, no silent last-wins */
    if (sz > 62914560) throw new Error("zip:big:" + name);
    total += sz; if (total > 314572800) throw new Error("zip:huge");
    if (lh + 30 > u.length || v.getUint32(lh, true) !== 0x04034b50) throw new Error("zip:local:" + name);
    const lnl = v.getUint16(lh + 26, true), lel = v.getUint16(lh + 28, true), d0 = lh + 30 + lnl + lel;
    if (d0 + sz > u.length) throw new Error("zip:data:" + name);
    const data = u.subarray(d0, d0 + sz);
    if (crc32(data) !== crc) throw new Error("zip:crc:" + name);
    out[name] = data; p += 46 + nl + el + cl;
  }
  return out;
}

const _api = { qtyTable, dedupeLines, takeoff, takeoffCalc, takeoffBook, xlsxBuild, TK_CLASSES, crc32, zipStore, zipRead, stakeCsv, dsGet, dsSet, dnum, plotAuto, PLOT_STD, extBlockNameOk,  selfInt, plotPDF, PAPERS, ltDef, dimGeom, rawGeom, mtextPlain, mtextRtl, projectDoc, use: d => { CURB = d.blocks; }, flat, segs, ellPt, ellBox, ellLen, ellPoly, ellSweep, ellFull, ellIn, plSegs, plLength, plArea, Doc, toDXF, loadDXF, snapPoints, nearestSnap, nearestSnapSlow, segInt, snapExt, snapExtSlow, constrainAngle, SNAP_ALL, LTYPES, LWS };
if (typeof module !== "undefined") module.exports = _api; else window.CAD = _api;
