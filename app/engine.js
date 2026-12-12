// BLDGEN engine (JS port of python/bldgen.py + designbasis.py). Metres. Concept drawings + geometric quantities ONLY.
(function (root) {
const DEFAULT = { type: "Residential villa", country: "Other / not listed", area: 150, aspect: 1.5, rooms: 6, floors: 2, heights: [3.2],
  ext_wall: 0.25, int_wall: 0.12, slab: 0.20, corridor: 1.2, stair_w: 2.6, exc_depth: 1.5, work_space: 0.5, parapet: 1.0, col_span: 4.0,
  blk_l: 0.40, blk_h: 0.20, blk_waste: 5, til_a: 0.60, til_b: 0.60, til_waste: 10, steel_ratio: 0, /* kg of steel per m3 of slab concrete, typed by the user; 0 = not set, no default */ // ASSUMED material-unit inputs for the take-off counts. Editable in the wizard. Not standards.
  door_w: 0.9, door_h: 2.1, win_w: 1.2, win_h: 1.2, sill: 0.9, finish_floor: "Ceramic tile", finish_wall: "Plaster + paint", finish_ceiling: "Plaster + paint" };
const GROUND = ["Living","Kitchen","Dining","Guest room","Bath","Study","Storage","Office","Laundry","Pantry"];
const UPPER = ["Bedroom 1","Bath 1","Bedroom 2","Bedroom 3","Bath 2","Bedroom 4","Study","Bedroom 5","Bath 3","Storage"];
const M = 0.15; // drawing clearance (m) between a door/window and the wall face beside it. Not a code value.
const NOTE = "CONCEPT DRAWING - NOT FOR CONSTRUCTION - NOT ENGINEER-REVIEWED";
const COUNTRIES = ["Egypt","Libya","Saudi Arabia","United Arab Emirates","Jordan","Algeria","Tunisia","Morocco","Sudan","Iraq","Kuwait","Qatar","Oman","Turkey","United States","United Kingdom","EU member state (Eurocodes)","Other / not listed"];
const CODE_LEADS = { "Egypt": "Egyptian Code of Practice (ECP 201 loads, ECP 202 soil/foundations, ECP 203 concrete) - confirm current edition",
  "Saudi Arabia": "Saudi Building Code (SBC 301 loads, SBC 304 concrete) - confirm", "United States": "IBC + ASCE 7 + ACI 318, edition per local jurisdiction - confirm",
  "United Kingdom": "Eurocodes with UK National Annexes - confirm", "EU member state (Eurocodes)": "Eurocodes EN 1990-1998 with that country's National Annex - confirm" };
const codeLead = c => CODE_LEADS[c] || "No code asserted for this country: confirm with the local licensing authority which code applies";
const ALTERNATIVES = ["Isolated footings","Strip footings","Raft (mat)","Piles"];
const CRITERIA = [["Allowable soil bearing capacity vs demand","MIN allowable capacity (>= demand)","kPa"],["Foundation settlement (total / differential)","MAX allowed","mm"],
 ["Groundwater level effect on foundation","code check (range/limit)","m"],["Concrete characteristic strength","MIN grade","MPa"],["Reinforcement steel yield strength","MIN grade","MPa"],
 ["Concrete cover to reinforcement","MIN cover","mm"],["Member deflection (slabs/beams)","MAX allowed","mm/ratio"],["Live load design value","MIN per occupancy (code)","kPa"],
 ["Wind and seismic design actions","per code zone (verify)","per code"],["Clear ceiling height","MIN","m"],["Corridor clear width","MIN","m"],["Door clear width","MIN","m"],
 ["Stair riser height","MAX","mm"],["Stair headroom (vertical clearance)","MIN","m"],["Stair landings / flight geometry","code check","per code"],["Stair tread depth","MIN","mm"],
 ["Exit travel distance","MAX","m"],["Window area for light/ventilation","MIN ratio to floor area","ratio"],["Fire resistance of elements","MIN rating","minutes"]];
function acceptanceMatrix(values) {
  return CRITERIA.map(([criterion, direction, unit]) => {
    const v = values && values[criterion]; let status = "UNVERIFIED";
    if (v && v.required != null && v.provided != null && v.source) {
      if (direction.startsWith("MIN")) status = v.provided >= v.required ? "MEETS" : "FAILS";
      else if (direction.startsWith("MAX")) status = v.provided <= v.required ? "MEETS" : "FAILS";
      else status = "UNVERIFIED (no pass/fail rule for this direction)";
    }
    return { criterion, direction, unit, status };
  });
}
// No validated calculator exists: never returns a number.
const requiredBearing = alt => ({ alternative: alt, required_min_bearing_kpa: null, status: "NOT COMPUTED: no validated calculator" });

const heights = p => { const h = p.heights.length ? p.heights : [3]; return Array.from({ length: p.floors }, (_, i) => i < h.length ? h[i] : h[h.length - 1]); };

// ---- free layout: rooms placed by the user on a board (p.free), doors and windows distributed by rule ----
// Rules (drawing conventions, not code values): a door sits at the middle of a wall shared with a neighbouring room, preferring a corridor, then a hall or living room, then any room, and only where the shared wall is at least door width + 2 x clearance; a window sits at the middle of the longest exterior wall that fits it; the entrance is on the ground floor on an exterior wall of a corridor, hall or living room.
function freeLayout(p, floor) {
  const te = p.ext_wall, ti = p.int_wall, L = Math.sqrt(p.area * p.aspect), W = p.area / L, dw = p.door_w, ww = p.win_w, EPS = 0.02, fl = p.free.floors, F = fl[Math.min(floor, fl.length - 1)] || { rooms: [] }, tag = `الدور ${floor + 1}`;
  const out = { L, W, rooms: [], stair: null, stairs: [], corridor: null, free: true, netCorridor: 0, netStair: 0, doors: [], windows: [], segs: [], errs: [], entrance: null };
  const rs = (F.rooms || []).map((r, i) => ({ name: String(r.name || ("Room " + (i + 1))).trim().slice(0, 40) || ("Room " + (i + 1)), kind: r.kind === "corridor" || r.kind === "stair" ? r.kind : "room", x: +r.x, y: +r.y, w: +r.w, h: +r.h, wantWin: r.win !== false, key: floor + "-" + i }));
  if (!rs.length) { out.errs.push(`${tag}: لا توجد غرف في المخطط`); return out; }
  for (const r of rs) if (![r.x, r.y, r.w, r.h].every(Number.isFinite) || r.w <= 0 || r.h <= 0) { out.errs.push(`${tag} "${r.name}": أبعاد غير صالحة`); return out; }
  rs.forEach(r => { if (Math.abs(r.x) <= EPS) { r.w += r.x; r.x = 0; } if (Math.abs(r.y) <= EPS) { r.h += r.y; r.y = 0; } if (Math.abs(r.x + r.w - L) <= EPS) r.w = L - r.x; if (Math.abs(r.y + r.h - W) <= EPS) r.h = W - r.y;
    if (r.x < -EPS || r.y < -EPS || r.x + r.w > L + EPS || r.y + r.h > W + EPS) out.errs.push(`${tag} "${r.name}": خارج حدود الأرض`); });
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) { const a = rs[i], b = rs[j], ox = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x), oy = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y); if (ox > EPS && oy > EPS) out.errs.push(`${tag}: تداخل بين "${a.name}" و"${b.name}"`); }
  if (out.errs.length) return out;
  rs.forEach(r => { const ext = { l: r.x <= EPS, r: r.x + r.w >= L - EPS, b: r.y <= EPS, t: r.y + r.h >= W - EPS };
    const x0 = ext.l ? te : r.x + ti / 2, x1 = ext.r ? L - te : r.x + r.w - ti / 2, y0 = ext.b ? te : r.y + ti / 2, y1 = ext.t ? W - te : r.y + r.h - ti / 2;
    out.rooms.push({ name: r.name, x: r.x, y: r.y, w: r.w, h: r.h, band: "F", win: false, door: "auto", key: r.key, kind: r.kind, ext, x0, x1, y0, y1, net: Math.max(0, (x1 - x0) * (y1 - y0)) }); });
  out.gap = Math.max(0, L * W - rs.reduce((q, r) => q + r.w * r.h, 0));
  const R = out.rooms, shared = (a, b) => { let q = null;
    if (Math.abs(a.x + a.w - b.x) <= EPS) q = { dir: "v", line: b.x, a: Math.max(a.y, b.y), b: Math.min(a.y + a.h, b.y + b.h) };
    else if (Math.abs(b.x + b.w - a.x) <= EPS) q = { dir: "v", line: a.x, a: Math.max(a.y, b.y), b: Math.min(a.y + a.h, b.y + b.h) };
    else if (Math.abs(a.y + a.h - b.y) <= EPS) q = { dir: "h", line: b.y, a: Math.max(a.x, b.x), b: Math.min(a.x + a.w, b.x + b.w) };
    else if (Math.abs(b.y + b.h - a.y) <= EPS) q = { dir: "h", line: a.y, a: Math.max(a.x, b.x), b: Math.min(a.x + a.w, b.x + b.w) };
    return q && q.b - q.a > EPS ? q : null; };
  const HALL = /hall|living|lounge|reception|corridor|ممر|صالة|ليفنج|استقبال|مدخل/i, need = dw + 2 * M, cuts = {}, have = new Set();
  const cut = (dir, line, a, b) => { const k = dir + Math.round(line * 50); (cuts[k] = cuts[k] || []).push([a, b]); };
  const score = n => n.kind === "corridor" ? 3 : n.kind === "stair" ? 0.5 : HALL.test(n.name) ? 2 : 1;
  const addDoor = (r, n, q) => { const c = (q.a + q.b) / 2, side = q.dir === "h" ? (Math.abs(r.y + r.h - q.line) <= EPS ? -1 : 1) : (Math.abs(r.x + r.w - q.line) <= EPS ? -1 : 1);
    out.doors.push(q.dir === "h" ? { x: c - dw / 2, y: q.line, dir: "h", sg: side, name: r.name, to: n.name, band: side < 0 ? "S" : "N" } : { x: q.line, y: c - dw / 2, dir: "v", sg: side, name: r.name, to: n.name, band: "E" }); cut(q.dir, q.line, c - dw / 2, c + dw / 2); have.add(R.indexOf(r) + "," + R.indexOf(n)); have.add(R.indexOf(n) + "," + R.indexOf(r)); };
  const hasDoor = i => out.doors.some(d => d.name === R[i].name && R.filter(x => x.name === d.name).length === 1) || [...have].some(k => k.split(",")[0] === String(i));
  R.forEach((r, i) => { if (r.kind === "stair" || hasDoor(i)) return; let best = null;
    R.forEach((n, j) => { if (j === i) return; const q = shared(r, n); if (!q || q.b - q.a < need) return; const sc = score(n) * 100 + (q.b - q.a); if (!best || sc > best.sc) best = { sc, n, q }; });
    if (best) addDoor(r, best.n, best.q); else out.errs.push(`${tag} "${r.name}": لا يوجد حائط مشترك مع غرفة مجاورة يتسع لباب ${dw} م`); });
  // exterior edges of a room as [dir, line, a, b, side]
  const exEdges = r => { const e = []; if (r.ext.b) e.push(["h", 0, r.x, r.x + r.w, "S"]); if (r.ext.t) e.push(["h", W, r.x, r.x + r.w, "N"]); if (r.ext.l) e.push(["v", 0, r.y, r.y + r.h, "W"]); if (r.ext.r) e.push(["v", L, r.y, r.y + r.h, "E"]); return e; };
  if (floor === 0) { const order = R.map((r, i) => i).filter(i => R[i].kind !== "stair").sort((a, b) => (R[b].kind === "corridor") - (R[a].kind === "corridor") || HALL.test(R[b].name) - HALL.test(R[a].name)); let done = false;
    for (const i of order) { const r = R[i], es = exEdges(r).filter(e => e[3] - e[2] >= need).sort((a, b) => (b[3] - b[2]) - (a[3] - a[2])); if (es.length && (r.kind === "corridor" || HALL.test(r.name) || i === order[order.length - 1] || true)) { const [dir, line, a, b, side] = es[0], c = (a + b) / 2; out.entrance = { dir, line, c, side, name: r.name, x: dir === "h" ? c - dw / 2 : line, y: dir === "h" ? line : c - dw / 2 }; r.entrance = true; done = true; break; } }
    if (!done) out.errs.push(`${tag}: لا يوجد جدار خارجي يتسع لباب المدخل ${dw} م`); }
  R.forEach(r => { if (r.kind === "stair") return; const entEdge = out.entrance && out.entrance.name === r.name ? out.entrance.side : null; const es = exEdges(r).filter(e => e[4] !== entEdge && e[3] - e[2] >= ww + 2 * M).sort((a, b) => (b[3] - b[2]) - (a[3] - a[2])); if (r.kind === "room" && wantWinOf(rs, r) && es.length) { const [dir, line, a, b, side] = es[0]; r.win = true; out.windows.push({ dir, line, side, c: (a + b) / 2, name: r.name }); } });
  const merged = {}; R.forEach(r => { [["h", r.y, r.x, r.x + r.w, r.ext.b], ["h", r.y + r.h, r.x, r.x + r.w, r.ext.t], ["v", r.x, r.y, r.y + r.h, r.ext.l], ["v", r.x + r.w, r.y, r.y + r.h, r.ext.r]].forEach(([dir, line, a, b, ex]) => { if (ex) return; const k = dir + Math.round(line * 50); (merged[k] = merged[k] || { dir, line, iv: [] }).iv.push([a, b]); }); });
  Object.keys(merged).forEach(k => { const m = merged[k]; let iv = m.iv.sort((a, b) => a[0] - b[0]), u = []; iv.forEach(([a, b]) => { const l = u[u.length - 1]; if (l && a <= l[1] + EPS) l[1] = Math.max(l[1], b); else u.push([a, b]); });
    (cuts[k] || []).sort((a, b) => a[0] - b[0]).forEach(([ca, cb]) => { const nu = []; u.forEach(([a, b]) => { if (cb <= a || ca >= b) { nu.push([a, b]); return; } if (ca > a) nu.push([a, ca]); if (cb < b) nu.push([cb, b]); }); u = nu; });
    u.forEach(([a, b]) => { if (b - a > 1e-6) out.segs.push(m.dir === "h" ? [[a, m.line], [b, m.line]] : [[m.line, a], [m.line, b]]); }); });
  R.filter(r => r.kind === "stair").forEach(r => { out.stairs.push([r.x, r.y, r.w, r.h]); out.netStair += r.net; }); out.stair = out.stairs[0] || null;
  if (p.floors > 1 && !out.stairs.length) out.errs.push(`${tag}: لا توجد كتلة سلم في المخطط`);
  return out;
}
const wantWinOf = (rs, r) => { const q = rs.find(x => x.key === r.key); return q ? q.wantWin : true; };
function layout(p, floor) {
  if (p.free && p.free.floors && p.free.floors.length) return freeLayout(p, floor);
  const te = p.ext_wall, ti = p.int_wall, L = Math.sqrt(p.area * p.aspect), W = p.area / L, R = Math.max(1, Math.floor(p.rooms)), cw = p.corridor, names = floor === 0 ? GROUND : UPPER, stair = p.floors > 1, ov = p.ov || {};
  const out = { L, W, rooms: [], stair: null, corridor: null };
  const info = k => { const o = ov[`${floor}-${k}`] || {}; return { name: (o.name && String(o.name).trim()) || names[k % names.length], weight: o.weight > 0 ? +o.weight : 1, win: o.win !== false, door: ["start", "center", "end"].includes(o.door) ? o.door : "start", key: `${floor}-${k}` }; };
  if (R === 1) { const i = info(0); out.rooms.push({ name: i.name, x: 0, y: 0, w: L, h: W, band: "S", win: i.win, door: i.door, key: i.key, x0: te, x1: L - te, y0: te, y1: W - te, net: (L - 2 * te) * (W - 2 * te) }); out.netCorridor = 0; out.netStair = 0; return out; }
  const ds = (W - cw) / 2; out.corridor = [0, ds, L, cw];
  const Rs = Math.ceil(R / 2), Rn = R - Rs, sw = stair ? p.stair_w : 0;
  out.stair = stair ? [L - sw, ds + cw, sw, ds] : null; let k = 0;
  [["S", Rs, 0, L], ["N", Rn, ds + cw, L - sw]].forEach(([band, n, y, width]) => {
    const infos = []; for (let i = 0; i < n; i++) infos.push(info(k + i)); const tw = infos.reduce((s, q) => s + q.weight, 0); let x = 0;
    infos.forEach(q => { const w = width * q.weight / tw; const last = x + w >= width - 1e-9, x0 = x <= 1e-9 ? te : x + ti / 2, x1 = (last && (band === "S" || sw === 0)) ? L - te : x + w - ti / 2, y0 = band === "S" ? te : ds + cw + ti / 2, y1 = band === "S" ? ds - ti / 2 : W - te;
      out.rooms.push({ name: q.name, x, y, w, h: ds, band, win: q.win, door: q.door, key: q.key, x0, x1, y0, y1, net: Math.max(0, (x1 - x0) * (y1 - y0)) }); x += w; }); k += n; });
  out.netCorridor = (L - 2 * te) * (cw - ti); out.netStair = stair ? Math.max(0, (sw - ti / 2 - te) * (ds - ti / 2 - te)) : 0;
  return out;
}
function wallSegments(p, lay) {
  if (lay.free) return { segs: lay.segs, doors: lay.doors };
  const segs = [], doors = [], dw = p.door_w; if (!lay.corridor) return { segs, doors };
  const [, ds, L, cw] = lay.corridor;
  [[ds, "S"], [ds + cw, "N"]].forEach(([yl, band]) => {
    const spans = [];
    lay.rooms.filter(r => r.band === band).forEach(r => { const dx = r.door === "center" ? (r.x0 + r.x1 - dw) / 2 : r.door === "end" ? r.x1 - dw - M : r.x0 + M; spans.push([dx, dx + dw]); doors.push({ x: dx, y: yl, band, name: r.name }); });
    let x = 0; spans.sort((a, b) => a[0] - b[0]).forEach(([a, b]) => { if (a > x) segs.push([[x, yl], [a, yl]]); x = b; }); if (x < L) segs.push([[x, yl], [L, yl]]);
  });
  lay.rooms.forEach(r => { if (r.x > 0.01) segs.push([[r.x, r.y], [r.x, r.y + r.h]]); });
  if (lay.stair) segs.push([[lay.stair[0], lay.stair[1]], [lay.stair[0], lay.stair[1] + lay.stair[3]]]);
  return { segs, doors };
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
const r1 = x => Math.round(x * 10) / 10;
function quantities(p) {
  const VQ = p.planRef === "villa094f" && typeof VILLA_PLAN !== "undefined";
  const l0 = layout(p, 0), L = l0.L, W = l0.W, hs = heights(p), per = 2 * (L + W); let nwin = 0, ndoor = 0, nint = 0, intFaces = 0, netRooms = 0, netFin = 0;
  if (VQ) { // real plan: room areas from the drawing's own room tags, doors/windows counted from plan entities
    for (let f = 0; f < Math.min(p.floors, VILLA_PLAN.floors.length); f++) { const fl = VILLA_PLAN.floors[f];
      netRooms += fl.rooms.reduce((s2, r) => s2 + r.area, 0);
      ndoor += fl.doors || 0; // door swings counted from the plan by the converter
      nwin += fl.windows || 0; // window symbols counted from the plan by the converter
      intFaces += Math.max(0, (fl.wallFaces || 0) - per) * hs[f]; } // both-faces length from the plan's wall outlines, external perimeter excluded
    netFin = netRooms;
  } else for (let f = 0; f < p.floors; f++) { const lay = layout(p, f), { segs, doors } = wallSegments(p, lay); ndoor += doors.length + (f === 0 ? 1 : 0); nint += doors.length; nwin += lay.rooms.filter(r => r.win).length; { const nr = lay.rooms.reduce((s, r) => s + (r.kind === "stair" ? 0 : r.net), 0); netRooms += nr; netFin += nr + lay.netCorridor; } intFaces += 2 * (segs.reduce((s, [a, b]) => s + dist(a, b), 0) + doors.length * p.door_w) * hs[f]; }
  const ex = p.work_space; const extGross = hs.reduce((s, h) => s + per * h, 0);
  const extA = extGross - nwin * p.win_w * p.win_h - (VQ ? 0 : p.door_w * p.door_h), intA = intFaces - 2 * (VQ ? ndoor : nint) * p.door_w * p.door_h;
  const rows = [["Footprint (m)", L.toFixed(2) + " x " + W.toFixed(2)], ["Footprint area per floor (m2)", r1(L * W)], ["Gross floor area (m2)", r1(L * W * p.floors)],
    ["Excavation volume (m3)", r1((L + 2 * ex) * (W + 2 * ex) * p.exc_depth)], ["Slab concrete, gross footprint x thickness, no stair void deducted (m3)", r1(L * W * p.slab * (p.floors + 1))],
    ["External wall area, outer perimeter x height minus windows and the entrance door, approx (m2)", r1(extA)], [VQ ? "Internal wall area, wall outlines in the plan, both faces, minus doors, approx (m2)" : "Internal wall area, centerline lengths, both faces, minus doors, approx (m2)", r1(intA)],
    [VQ ? "Net room area, all floors (m2, sum of the plan's room tags)" : "Net room area, all floors (m2, inside wall faces)", r1(netRooms)], [VQ ? "Floor finish area, approx = tagged room areas (m2)" : "Floor finish area: rooms + corridor, excl. stair (m2)", r1(netFin)], [VQ ? "Ceiling finish area, approx = tagged room areas (m2)" : "Ceiling finish area: rooms + corridor (m2)", r1(netFin)], [VQ ? "Doors (count, door swings in the plan)" : "Doors (count)", ndoor], [VQ ? "Windows (count, window symbols in the plan)" : "Windows (count)", nwin],
    ["Building height (m)", Math.round((hs.reduce((a, b) => a + b, 0) + p.slab + p.parapet) * 100) / 100]];
  const U = k => (p[k] == null ? DEFAULT[k] : +p[k]), okU = (v, lo, hi) => isFinite(v) && v >= lo && v <= hi;
  const bl = U("blk_l"), bh = U("blk_h"), bw = U("blk_waste"), ta = U("til_a"), tb = U("til_b"), tw = U("til_waste");
  const bOk = okU(bl, 0.05, 1.5) && okU(bh, 0.05, 1.5) && okU(bw, 0, 50), tileFin = /tile|porcelain|marble/i.test(String(p.finish_floor || "")), tOk = okU(ta, 0.05, 2) && okU(tb, 0.05, 2) && okU(tw, 0, 50);
  // The ASSUMED tag leads the label: sheet text may cut long labels, the tag must survive.
  rows.push([bOk ? "Wall blocks (pcs) ASSUMED " + bl + " x " + bh + " m, waste " + bw + "%; count = (external wall area + internal wall area / 2, one face of each wall) / block face x (1 + waste); no lintel, parapet or mortar allowance" : "Wall blocks (pcs) NOT COMPUTED: block size or waste input out of range", bOk ? Math.ceil((extA + intA / 2) / (bl * bh) * (1 + bw / 100) - 1e-9) : "-"]);
  rows.push([!tileFin ? "Floor tiles (pcs) not computed: floor finish is '" + p.finish_floor + "', not a tile" : tOk ? "Floor tiles (pcs) ASSUMED " + ta + " x " + tb + " m, waste " + tw + "%; count = floor finish area / tile x (1 + waste); no cutting pattern, no wall tiles" : "Floor tiles (pcs) NOT COMPUTED: tile size or waste input out of range", tileFin && tOk ? Math.ceil(netFin / (ta * tb) * (1 + tw / 100) - 1e-9) : "-"]);
  { const sr = U("steel_ratio"), srOk = isFinite(sr) && sr > 0 && sr <= 500, vol = L * W * p.slab * (p.floors + 1);
    rows.push([srOk ? "Slab steel (kg) ASSUMED " + sr + " kg/m3, typed by you; = ratio x slab concrete " + r1(vol) + " m3 (gross footprint x thickness x (floors + 1)); slabs only, no footings, columns or beams; a rule-of-thumb estimate, not a bar schedule" : (sr === 0 || sr == null) ? "Slab steel (kg) NOT COMPUTED: no steel ratio typed (kg per m3), no default. Real bar quantities come from the Rebar schedule tool" : "Slab steel (kg) NOT COMPUTED: steel ratio must be above 0 and at most 500 kg/m3", srOk ? Math.ceil(sr * r1(vol) - 1e-9) : "-"]); }
  return rows;
}
function schedules(p) {
  if (p.planRef === "villa094f" && typeof VILLA_PLAN !== "undefined") { const rows = [];
    for (let f = 0; f < Math.min(p.floors, VILLA_PLAN.floors.length); f++) VILLA_PLAN.floors[f].rooms.forEach((r, i) => rows.push([`L${f + 1}-${i + 1}`, r.name, r.area.toFixed(1), p.finish_floor, p.finish_wall, p.finish_ceiling]));
    return rows; }
  const rows = []; for (let f = 0; f < p.floors; f++) layout(p, f).rooms.forEach((r, i) => rows.push([`L${f + 1}-${i + 1}`, r.name, r.net.toFixed(1), p.finish_floor, p.finish_wall, p.finish_ceiling]));
  return rows;
}

function validate(p) {
  const err = [], hs = heights(p), R = Math.max(1, Math.floor(p.rooms));
  if (p.ext_wall > 0.8 || p.int_wall > 0.5 || p.slab > 0.8 || p.ext_wall < 0.05 || p.int_wall < 0.05 || p.slab < 0.05) err.push("سمك الجدار/البلاطة خارج النطاق المعقول للإدخال (0.05 إلى 0.8 م للخارجي والبلاطة، حتى 0.5 م للداخلي). هذا حد إدخال وليس قيمة كود.");
  if (p.floors > 1 && R < 2) err.push("عدد الغرف 1 مع أكثر من دور: لا يمكن رسم ممر وسلم. زِد الغرف إلى 2 أو أكثر أو اجعل دورًا واحدًا.");
  for (let f = 0; f < p.floors; f++) {
    const lay = layout(p, f), tag = `الدور ${f + 1}`, h = hs[f]; if (lay.free) lay.errs.forEach(e => err.push(e));
    if (p.door_h > h - 0.1) err.push(`${tag}: ارتفاع الباب ${p.door_h} م لا يناسب ارتفاع الدور ${h} م`);
    if (p.sill + p.win_h > h - 0.1) err.push(`${tag}: الوزرة + ارتفاع الشباك (${(p.sill + p.win_h).toFixed(2)} م) أعلى من ارتفاع الدور ${h} م`);
    if (lay.corridor) {
      const [, , , cw] = lay.corridor;
      if (cw - p.int_wall <= 0.2) err.push(`${tag}: عرض الممر صغير جدًا`);
      if (f === 0 && p.door_w > cw - 0.2) err.push(`باب المدخل (${p.door_w} م) أعرض من الممر (${cw} م)`);
      if (lay.netStair <= 0 && p.floors > 1) err.push(`${tag}: فتحة السلم لا تتسع (عرض ${p.stair_w} م)`);
    }
    lay.rooms.forEach(r => {
      const nw = r.x1 - r.x0, nd = r.y1 - r.y0, n = `${tag} "${r.name}"`;
      if (!(nw > 0) || !(nd > 0)) { err.push(`${n}: لا توجد مساحة صافية. غيّر العرض النسبي أو المساحة أو سمك الجدران.`); return; }
      if (lay.corridor && nw < p.door_w + 2 * M) err.push(`${n}: عرض الغرفة الصافي ${nw.toFixed(2)} م لا يتسع للباب ${p.door_w} م. زِد عرضها النسبي.`);
      if (lay.corridor && nd < p.door_w + 0.1) err.push(`${n}: عمق الغرفة الصافي ${nd.toFixed(2)} م لا يتسع لفتح الباب. زِد المساحة أو قلّل عرض الممر.`);
      if (r.win && !lay.free && nw < p.win_w + 2 * M) err.push(`${n}: الشباك ${p.win_w} م أعرض من الغرفة (${nw.toFixed(2)} م). ألغِ الشباك أو صغّره.`);
    });
  }
  return err;
}
// ---- entity builder ----
class Sheet { constructor(no, title) { this.no = no; this.title = title; this.e = []; this.labBoxes = []; this.labelSkips = 0; }
  // RC74x: a room label is placed inside its own room and never on top of another label.
  // Width estimate matches the rest of the sheet: 0.62 x text height x characters.
  labW(s, h) { return 0.62 * h * String(s).length; }
  labFree(b) { return !this.labBoxes.some(q => b[0] < q[2] && b[2] > q[0] && b[1] < q[3] && b[3] > q[1]); }
  roomLabel(r) {
    const pad = 0.1, cx = r.x + r.w / 2, cy = r.y + r.h / 2;
    const area = r.net.toFixed(1) + " m2 (net)";
    const cand = [{ s: r.name, h: 0.3, y: cy + 0.2 }, { s: area, h: 0.25, y: cy - 0.25 }];
    cand.forEach(c => {
      // shrink the text until it fits the room, then give up rather than overlap
      let h = c.h;
      while (h >= 0.12) {
        // the text box is the same one bbox() uses for a text: (x, y) to (x + w, y + h)
        const w = this.labW(c.s, h), x = cx - w / 2, b = [x, c.y, x + w, c.y + h];
        if (x >= r.x + pad && x + w <= r.x + r.w - pad && b[1] >= r.y + pad && b[3] <= r.y + r.h - pad && this.labFree(b)) {
          this.text(c.s, x, c.y, h); this.labBoxes.push(b); return;
        }
        h -= 0.02;
      }
      this.labelSkips++;
    });
  }
  line(a, b, l, lt) { this.e.push({ t: "L", a, b, l, lt: lt || "C" }); }
  rect(x, y, w, h, l, lt) { const P = [[x, y], [x + w, y], [x + w, y + h], [x, y + h]]; for (let i = 0; i < 4; i++) this.line(P[i], P[(i + 1) % 4], l, lt); }
  text(s, x, y, h, l, rot) { this.e.push({ t: "T", s: String(s), x, y, h: h || 0.25, l: l || "A-ANNO-TEXT", rot: rot || 0 }); }
  arc(x, y, r, a0, a1, l) { this.e.push({ t: "A", x, y, r, a0, a1, l }); }
  pl(pts, closed, l) { this.e.push({ t: "PL", pts, closed: !!closed, l }); }
  hatch(pts, l) { this.e.push({ t: "H", pts, l }); }
  circ(x, y, r, l) { this.e.push({ t: "CI", x, y, r, l }); }
  wall(a, b, t, l) { if (Math.abs(a[1] - b[1]) < 1e-6) this.rect(Math.min(a[0], b[0]), a[1] - t / 2, Math.abs(b[0] - a[0]), t, l); else this.rect(a[0] - t / 2, Math.min(a[1], b[1]), t, Math.abs(b[1] - a[1]), l); }
  frame(p, x0, y0, x1, y1, scale) { y0 -= 3.5; y1 += 3.5; x0 -= 3; x1 += 3; this.rect(x0, y0, x1 - x0, y1 - y0, "A-TITLE"); this.text(`SHEET ${this.no}: ${this.title}`, x0 + 0.5, y0 + 1.6, 0.55, "A-TITLE"); this.text(`${p.type} - ${scale} - metres`, x0 + 0.5, y0 + 0.9, 0.3, "A-TITLE"); this.text(NOTE, x0 + 0.5, y0 + 0.35, 0.3, "A-ANNO-NOTE"); }
  table(x, y, hdr, rows, cw, title) { const rh = 0.55, ht = 0.24; this.text(title, x, y + 0.8, 0.4); const all = [hdr, ...rows.map(r => r.map(String))], tw = cw.reduce((a, b) => a + b, 0);
    all.forEach((r, i) => { const yy = y - i * rh; this.line([x, yy], [x + tw, yy], "A-ANNO-TABL"); let cx = x; r.forEach((c, j) => { this.text(c.slice(0, Math.max(1, Math.floor(cw[j] / (ht * 0.62)))), cx + 0.08, yy - rh * 0.7, ht, "A-ANNO-TABL"); cx += cw[j]; }); });
    const yy = y - all.length * rh; this.line([x, yy], [x + tw, yy], "A-ANNO-TABL"); let cx = x; [...cw, 0].forEach(w => { this.line([cx, y], [cx, yy], "A-ANNO-TABL"); cx += w; }); return yy; }
}
function drawPlanFree(s, p, lay, level) {
  const L = lay.L, W = lay.W, te = p.ext_wall, ti = p.int_wall, dw = p.door_w, ww = p.win_w;
  s.rect(0, 0, L, W, "A-WALL-EXT"); s.rect(te, te, L - 2 * te, W - 2 * te, "A-WALL-EXT"); lay.segs.forEach(([a, b]) => s.wall(a, b, ti, "A-WALL-INT"));
  lay.doors.forEach(d => { if (d.dir === "h") { s.line([d.x, d.y], [d.x, d.y + d.sg * dw], "A-DOOR"); if (d.sg < 0) s.arc(d.x, d.y, dw, 270, 360, "A-DOOR"); else s.arc(d.x, d.y, dw, 0, 90, "A-DOOR"); } else { s.line([d.x, d.y], [d.x + d.sg * dw, d.y], "A-DOOR"); if (d.sg > 0) s.arc(d.x, d.y, dw, 0, 90, "A-DOOR"); else s.arc(d.x, d.y, dw, 90, 180, "A-DOOR"); } });
  lay.windows.forEach(w => { [0, te / 2, te].forEach(t => { if (w.dir === "h") { const y = w.side === "S" ? t : W - te + t; s.line([w.c - ww / 2, y], [w.c + ww / 2, y], "A-GLAZ"); } else { const x = w.side === "W" ? t : L - te + t; s.line([x, w.c - ww / 2], [x, w.c + ww / 2], "A-GLAZ"); } }); });
  if (lay.entrance) { const e = lay.entrance; if (e.dir === "h") { s.line([e.x, e.line], [e.x + dw, e.line], "A-DOOR"); s.text("ENTRANCE", e.c - 0.9, e.side === "S" ? -0.6 : W + 0.4, 0.3); } else { s.line([e.line, e.y], [e.line, e.y + dw], "A-DOOR"); s.text("ENTRANCE", e.side === "W" ? -2.6 : L + 0.3, e.c - 0.1, 0.3); } }
  lay.rooms.forEach(r => { if (r.kind === "stair") return; s.roomLabel(r); });
  lay.stairs.forEach(([sx, sy, sw, sh]) => { s.rect(sx + 0.1, sy + 0.1, sw - 0.2, sh - 0.2, "A-STAIR"); s.line([sx + 0.1, sy + 0.1], [sx + sw - 0.1, sy + sh - 0.1], "A-STAIR"); s.line([sx + 0.1, sy + sh - 0.1], [sx + sw - 0.1, sy + 0.1], "A-STAIR"); s.text("STAIR SHAFT", sx + 0.2, sy + sh / 2 + 0.5, 0.25, "A-STAIR"); s.text("NOT DESIGNED", sx + 0.2, sy + sh / 2 - 0.1, 0.16, "A-ANNO-NOTE"); });
  if (lay.gap > 0.05) s.text("UNASSIGNED AREA " + lay.gap.toFixed(1) + " m2 on this floor (gaps between rooms, not drawn as rooms)", 0, -2.0, 0.22, "A-ANNO-NOTE");
  s.text("Doors and windows placed automatically by rule (see CHANGES): check every opening", 0, -1.4, 0.22, "A-ANNO-NOTE");
  s.line([0, W + 0.8], [L, W + 0.8], "A-ANNO-DIMS"); s.text(L.toFixed(2), L / 2 - 0.4, W + 1.0, 0.3, "A-ANNO-DIMS"); s.line([-4.2, 0], [-4.2, W], "A-ANNO-DIMS"); s.text(W.toFixed(2), -4.8, W / 2, 0.3, "A-ANNO-DIMS", 90);
}
function drawPlan(s, p, lay, level) {
  if (lay.free) return drawPlanFree(s, p, lay, level);
  const L = lay.L, W = lay.W, te = p.ext_wall, ti = p.int_wall, hs = heights(p)[level];
  s.rect(0, 0, L, W, "A-WALL-EXT"); s.rect(te, te, L - 2 * te, W - 2 * te, "A-WALL-EXT");
  const { segs, doors } = wallSegments(p, lay); segs.forEach(([a, b]) => s.wall(a, b, ti, "A-WALL-INT"));
  doors.forEach(d => { const sg = d.band === "S" ? -1 : 1; s.line([d.x, d.y], [d.x, d.y + sg * p.door_w], "A-DOOR"); if (sg < 0) s.arc(d.x, d.y, p.door_w, 270, 360, "A-DOOR"); else s.arc(d.x, d.y, p.door_w, 0, 90, "A-DOOR"); });
  lay.rooms.forEach(r => { const cx = r.x + r.w / 2, cy = r.y + r.h / 2; s.roomLabel(r);
    const wy = (lay.corridor && r.band === "N") ? W - te : 0, wx = cx - p.win_w / 2; if (r.win) [0, te / 2, te].forEach(t => s.line([wx, wy + t], [wx + p.win_w, wy + t], "A-GLAZ")); });
  if (lay.stair) { const [sx, sy, sw, sh] = lay.stair; s.rect(sx + 0.1, sy + 0.1, sw - 0.2, sh - 0.2, "A-STAIR"); s.line([sx + 0.1, sy + 0.1], [sx + sw - 0.1, sy + sh - 0.1], "A-STAIR"); s.line([sx + 0.1, sy + sh - 0.1], [sx + sw - 0.1, sy + 0.1], "A-STAIR");
    s.text("STAIR SHAFT", sx + 0.2, sy + sh / 2 + 0.5, 0.25, "A-STAIR"); s.text("NOT DESIGNED", sx + 0.2, sy + sh / 2 - 0.1, 0.16, "A-ANNO-NOTE"); }
  if (lay.corridor) { const [, cy, , cw] = lay.corridor; if (level === 0) { s.line([0, cy + 0.1], [0, cy + cw - 0.1], "A-DOOR"); s.text("ENTRANCE", -2.6, cy + cw / 2 - 0.1, 0.3); } s.text("Corridor", 0.4, cy + cw / 2 - 0.1, 0.25); }
  s.line([0, W + 0.8], [L, W + 0.8], "A-ANNO-DIMS"); s.text(L.toFixed(2), L / 2 - 0.4, W + 1.0, 0.3, "A-ANNO-DIMS"); s.line([-4.2, 0], [-4.2, W], "A-ANNO-DIMS"); s.text(W.toFixed(2), -4.8, W / 2, 0.3, "A-ANNO-DIMS", 90);
}
function generate(p) {
  { const er = validate(p); if (er.length) { const x = new Error(er.join(" | ")); x.errors = er; throw x; } }
  const sheets = [], hs = heights(p), l0 = layout(p, 0), L = l0.L, W = l0.W, ex = p.work_space, d = p.exc_depth, q = quantities(p); let n;
  const VP = p.planRef === "villa094f" && typeof VILLA_PLAN !== "undefined" && p.floors === 2 ? VILLA_PLAN : null;
  const CREDIT = "Plan base: Innerscene Free Parts Library, two-storey villa plan drawing (094f9bb5), CC0-1.0";
  let s = new Sheet("01", "EXCAVATION PLAN (extent only)"); s.frame(p, -ex, -ex, L + ex, W + ex, "geometry from inputs");
  s.rect(-ex, -ex, L + 2 * ex, W + 2 * ex, "C-EXCAVATION", "D"); s.rect(0, 0, L, W, "A-WALL-EXT"); s.text(`Building footprint ${L.toFixed(2)} x ${W.toFixed(2)}`, 1, W / 2, 0.4);
  s.text(`Excavation depth ${d.toFixed(2)} (input), working space ${ex.toFixed(2)} (input)`, 1, W / 2 - 0.8, 0.3); s.text("Slopes, shoring, dewatering: BY GEOTECHNICAL/STRUCTURAL ENGINEER", 1, W / 2 - 1.5, 0.3, "A-ANNO-NOTE"); sheets.push(s);
  s = new Sheet("02", "COLUMN GRID & FOUNDATION - PLACEHOLDER"); s.frame(p, 0, -6, L + 3, W + 4, "grid axes only");
  const nx = Math.max(1, Math.round(L / p.col_span)), ny = Math.max(1, Math.round(W / p.col_span));
  const AX = VP ? VP.grid.x : Array.from({ length: nx + 1 }, (_, i) => L * i / nx), AY = VP ? VP.grid.y : Array.from({ length: ny + 1 }, (_, j) => W * j / ny);
  for (let i = 0; i < AX.length; i++) { const x = AX[i]; s.line([x, -1.5], [x, W + 1.5], "S-GRID-PLACEHOLDER", "D"); s.text(String.fromCharCode(65 + i % 26), x - 0.15, -2.2, 0.45, "S-GRID-PLACEHOLDER"); }
  for (let j = 0; j < AY.length; j++) { const y = AY[j]; s.line([-1.5, y], [L + 1.5, y], "S-GRID-PLACEHOLDER", "D"); s.text(String(j + 1), -2.4, y - 0.2, 0.45, "S-GRID-PLACEHOLDER"); }
  s.rect(0, 0, L, W, "A-WALL-EXT"); s.text("FOUNDATION TYPE, FOOTINGS, COLUMNS, REBAR: NOT DESIGNED", 0.3, W + 2.2, 0.4, "A-ANNO-NOTE"); s.text("Grid = architectural spacing guide only. Needs soil report, loads, code, qualified review.", 0.3, W + 1.5, 0.28, "A-ANNO-NOTE");
  s.text("PLACEHOLDER", L * 0.3, W / 2 - 0.5, 1.2, "A-ANNO-NOTE"); sheets.push(s);
  for (let f = 0; f < p.floors; f++) { s = new Sheet(String(3 + f).padStart(2, "0"), `FLOOR PLAN LEVEL ${f + 1} (floor height ${hs[f].toFixed(2)})`);
    if (VP) { const fl = VP.floors[f];
      fl.ents.forEach(e => { const o = Object.assign({}, e); s.e.push(o); });
      s.text(CREDIT, 0.3, -5.4, 0.28, "A-ANNO-NOTE"); s.text("CC0 plan redrawn at real scale (metres). Schematic, not for construction; engineer to design and check against the current code.", 0.3, -5.95, 0.26, "A-ANNO-NOTE");
      const bb = bbox(s); s.frame(p, bb[0], bb[1] - 1.2, bb[2], bb[3], "real plan, metres");
    } else { s.frame(p, 0, 0, L, W, "concept layout"); drawPlan(s, p, layout(p, f), f); }
    sheets.push(s); }
  n = 3 + p.floors; const sl = p.slab, te = p.ext_wall, tot = hs.reduce((a, b) => a + b, 0) + (p.floors + 1) * sl + p.parapet;
  s = new Sheet(String(n).padStart(2, "0"), "SECTION A-A (concept)"); s.frame(p, 0, -d - 1, L, tot, "foundation by engineer");
  s.line([-3, 0], [L + 3, 0], "A-SECT"); s.rect(-ex, -d, L + 2 * ex, d, "C-EXCAVATION", "D"); s.text("FOUNDATION: BY ENGINEER", L / 2 - 3, -d / 2, 0.4, "A-ANNO-NOTE");
  let base = 0; for (let f = 0; f < p.floors; f++) { s.rect(0, base, L, sl, "A-SECT"); s.rect(0, base + sl, te, hs[f], "A-SECT"); s.rect(L - te, base + sl, te, hs[f], "A-SECT"); s.text(`Level ${f + 1}  +${base.toFixed(2)}`, L + 0.4, base, 0.3, "A-ANNO-DIMS"); s.text(`h=${hs[f].toFixed(2)}`, L / 2 - 0.5, base + sl + hs[f] / 2, 0.35); base += sl + hs[f]; }
  s.rect(0, base, L, sl, "A-SECT"); s.rect(0, base + sl, te, p.parapet, "A-SECT"); s.rect(L - te, base + sl, te, p.parapet, "A-SECT"); s.text(`Roof +${base.toFixed(2)}`, L + 0.4, base, 0.3, "A-ANNO-DIMS"); sheets.push(s);
  s = new Sheet(String(n + 1).padStart(2, "0"), "SOUTH ELEVATION (concept)"); s.frame(p, 0, 0, L, tot, "concept"); base = 0;
  for (let f = 0; f < p.floors; f++) { s.rect(0, base, L, hs[f] + sl, "A-ELEV"); { const lf = layout(p, f); (lf.free ? lf.windows.filter(w => w.side === "S").map(w => w.c - p.win_w / 2) : lf.rooms.filter(r => r.band === "S" && r.win).map(r => r.x + r.w / 2 - p.win_w / 2)).forEach(wx => s.rect(wx, base + sl + p.sill, p.win_w, p.win_h, "A-GLAZ")); } base += sl + hs[f]; }
  s.rect(0, base, L, sl + p.parapet, "A-ELEV"); s.text((p.free ? "Main entrance: see ground plan" : "Main entrance is on the west end (see ground plan)"), 0.5, -1.0, 0.3); sheets.push(s);
  const rows = schedules(p), ty = rows.length * 0.55 + 8; s = new Sheet(String(n + 2).padStart(2, "0"), "SCHEDULES & PRELIMINARY QUANTITIES");
  s.table(0, ty, ["Room", "Name", "Area m2", "Floor", "Wall", "Ceiling"], rows, [2.2, 3.2, 2.0, 3.6, 3.8, 3.8], "ROOM & FINISH SCHEDULE");
  s.table(20, ty, ["Mark", "W m", "H m", "Qty", "Note"], [["D1", p.door_w, p.door_h, q.find(x => x[0].startsWith("Doors (count"))[1], "Type/material: by designer"]], [1.5, 1.5, 1.5, 1.5, 7], "DOOR SCHEDULE");
  const y3 = s.table(20, ty - 4, ["Mark", "W", "H", "Sill", "Qty", "Note"], [["W1", p.win_w, p.win_h, p.sill, q.find(x => x[0].startsWith("Windows (count"))[1], "Glazing/material: by designer"]], [1.5, 1.2, 1.2, 1.4, 1.5, 7], "WINDOW SCHEDULE");
  const qrows = q.map(([k, v]) => [k, v, /^Slab steel/.test(k) ? "assumed" : "geometric"]).concat([["Footing sizes", "NOT COMPUTED", "engineer"], ["Reinforcement", "NOT COMPUTED", "engineer"], ["Structural concrete frame", "NOT COMPUTED", "engineer"], ["MEP", "NOT GENERATED", "specialist"], ["Prices/cost", "need user rates", "none"]]);
  const yq = s.table(20, y3 - 4, ["Item", "Value", "Basis"], qrows, [9, 4, 3.5], "PRELIMINARY QUANTITIES"); const yr = ty - (rows.length + 1) * 0.55; s.frame(p, 0, Math.min(yq, yr) - 1, 38, ty + 2, "tables"); sheets.push(s);
  const mat = acceptanceMatrix(), y0 = mat.length * 0.55 + 4; s = new Sheet(String(n + 3).padStart(2, "0"), "DESIGN ACCEPTANCE MATRIX");
  const yb = s.table(0, y0, ["Criterion", "Direction", "Unit", "Required value", "Provided", "Status"], mat.map(r => [r.criterion, r.direction, r.unit, "UNVERIFIED", "-", r.status]), [8.5, 6.5, 2.5, 3.6, 2.5, 3.4], "ACCEPTANCE MATRIX (requirements, none verified)"); s.frame(p, 0, yb - 1, 28, y0 + 2, "table"); sheets.push(s);
  return { sheets, quantities: q, schedule: rows, matrix: mat, gate: { code_lead: codeLead(p.country), professional_review: "NOT REVIEWED" }, required_bearing: ALTERNATIVES.map(requiredBearing) };
}
// ---- exporters ----
const COLORS = { "A-WALL": 7, "A-FURN": 8, "A-GRID": 6, "A-DIMS": 1, "A-TEXT": 2, "A-WALL-EXT": 7, "A-WALL-INT": 8, "A-DOOR": 3, "A-GLAZ": 4, "A-STAIR": 5, "A-ANNO-TEXT": 2, "A-ANNO-DIMS": 1, "S-GRID-PLACEHOLDER": 6, "C-EXCAVATION": 30, "A-SECT": 7, "A-ELEV": 7, "A-ANNO-TABL": 7, "A-ANNO-NOTE": 1, "A-TITLE": 7, "S-GRID": 6, "S-FOOT": 30, "S-COL": 1, "S-BEAM": 4, "S-SLAB": 3 };
function toDXF(sheet) {
  const o = []; const g = (c, v) => o.push(String(c), String(v)); const f = x => (Math.round(x * 10000) / 10000).toString();
  g(0, "SECTION"); g(2, "HEADER"); g(9, "$ACADVER"); g(1, sheet.e.some(e => e.t === "H") ? "AC1024" : "AC1009"); g(9, "$INSUNITS"); g(70, 6); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "TABLES"); g(0, "TABLE"); g(2, "LTYPE"); g(70, 2); g(0, "LTYPE"); g(2, "CONTINUOUS"); g(70, 0); g(3, "Solid"); g(72, 65); g(73, 0); g(40, 0);
  g(0, "LTYPE"); g(2, "DASHED"); g(70, 0); g(3, "Dashed"); g(72, 65); g(73, 2); g(40, 0.75); g(49, 0.5); g(49, -0.25); g(0, "ENDTAB");
  g(0, "TABLE"); g(2, "LAYER"); g(70, Object.keys(COLORS).length); Object.entries(COLORS).forEach(([n, c]) => { g(0, "LAYER"); g(2, n); g(70, 0); g(62, c); g(6, "CONTINUOUS"); }); g(0, "ENDTAB"); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "ENTITIES");
  sheet.e.forEach(e => { if (e.t === "L") { g(0, "LINE"); g(8, e.l); g(6, e.lt === "D" ? "DASHED" : "CONTINUOUS"); g(10, f(e.a[0])); g(20, f(e.a[1])); g(30, 0); g(11, f(e.b[0])); g(21, f(e.b[1])); g(31, 0); }
    else if (e.t === "T") { g(0, "TEXT"); g(8, e.l); g(10, f(e.x)); g(20, f(e.y)); g(30, 0); g(40, f(e.h)); g(1, e.s.replace(/[\r\n]/g, " ")); if (e.rot) g(50, e.rot); }
    else if (e.t === "PL") { g(0, "LWPOLYLINE"); g(8, e.l); g(90, e.pts.length); g(70, e.closed ? 1 : 0); e.pts.forEach(pt => { g(10, f(pt[0])); g(20, f(pt[1])); }); }
    else if (e.t === "H") { g(0, "HATCH"); g(8, e.l); g(10, 0); g(20, 0); g(30, 0); g(210, 0); g(220, 0); g(230, 1); g(2, "SOLID"); g(70, 1); g(71, 0); g(91, 1); g(92, 3); g(72, 0); g(73, 1); g(93, e.pts.length); e.pts.forEach(pt => { g(10, f(pt[0])); g(20, f(pt[1])); }); g(97, 0); g(75, 0); g(76, 1); g(47, 1); g(98, 0); }
    else if (e.t === "CI") { g(0, "CIRCLE"); g(8, e.l); g(10, f(e.x)); g(20, f(e.y)); g(30, 0); g(40, f(e.r)); }
    else { g(0, "ARC"); g(8, e.l); g(10, f(e.x)); g(20, f(e.y)); g(30, 0); g(40, f(e.r)); g(50, e.a0); g(51, e.a1); } });
  g(0, "ENDSEC"); g(0, "EOF"); return o.join("\n") + "\n";
}
function bbox(sh) { let a = [1e9, 1e9, -1e9, -1e9]; sh.e.forEach(e => { const pts = e.t === "L" ? [e.a, e.b] : e.t === "T" ? [[e.x, e.y], [e.x + e.s.length * e.h * 0.62, e.y + e.h]] : e.t === "PL" || e.t === "H" ? e.pts : [[e.x - e.r, e.y - e.r], [e.x + e.r, e.y + e.r]]; pts.forEach(([x, y]) => { a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)]; }); }); return a; }
function toSVG(sh) {
  const b = bbox(sh), pad = 0.5, W = b[2] - b[0] + 2 * pad, H = b[3] - b[1] + 2 * pad, X = x => (x - b[0] + pad).toFixed(3), Y = y => (b[3] - y + pad).toFixed(3);
  const col = l => (l.includes("NOTE") || l === "A-ANNO-DIMS") ? "#c00" : l === "A-GLAZ" ? "#07a" : l === "A-DOOR" ? "#080" : l === "A-STAIR" ? "#850" : l.startsWith("S-GRID") ? "#a0a" : l === "C-EXCAVATION" ? "#b60" : "#111";
  let o = `<svg xmlns="http://www.w3.org/2000/svg" direction="ltr" viewBox="0 0 ${W.toFixed(2)} ${H.toFixed(2)}" style="background:#fff">`;
  sh.e.forEach(e => { if (e.t === "PL" || e.t === "H") { o += `<polygon points="${e.pts.map(p => X(p[0]) + "," + Y(p[1])).join(" ")}" fill="${e.t === "H" ? col(e.l) : "none"}" stroke="${col(e.l)}" stroke-width="0.05"/>`; return; }
    if (e.t === "CI") { o += `<circle cx="${X(e.x)}" cy="${Y(e.y)}" r="${e.r}" fill="none" stroke="${col(e.l)}" stroke-width="0.05"/>`; return; }
    if (e.t === "L") o += `<line x1="${X(e.a[0])}" y1="${Y(e.a[1])}" x2="${X(e.b[0])}" y2="${Y(e.b[1])}" stroke="${col(e.l)}" stroke-width="0.05"${e.lt === "D" ? ' stroke-dasharray="0.5 0.25"' : ""}/>`;
    else if (e.t === "T") o += `<text x="${X(e.x)}" y="${Y(e.y)}" font-size="${e.h}" font-family="sans-serif" fill="${col(e.l)}"${e.rot ? ` transform="rotate(${-e.rot} ${X(e.x)} ${Y(e.y)})"` : ""}>${e.s.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text>`;
    else { const r = e.r, a0 = e.a0 * Math.PI / 180, a1 = e.a1 * Math.PI / 180, x0 = e.x + r * Math.cos(a0), y0 = e.y + r * Math.sin(a0), x1 = e.x + r * Math.cos(a1), y1 = e.y + r * Math.sin(a1); o += `<path d="M${X(x0)} ${Y(y0)} A${r} ${r} 0 0 0 ${X(x1)} ${Y(y1)}" fill="none" stroke="${col(e.l)}" stroke-width="0.05"/>`; } });
  return o + "</svg>";
}
const toCSV = (hdr, rows) => "\ufeff" + [hdr, ...rows].map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(",")).join("\n");
const api = { validate, layout, DEFAULT, COUNTRIES, ALTERNATIVES, generate, quantities, toDXF, toSVG, toCSV, acceptanceMatrix, layout, heights, codeLead, Sheet };
if (typeof module !== "undefined") module.exports = api; else root.BLDGEN = api;
})(this);
