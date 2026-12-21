// BLDGEN engine (JS port of python/bldgen.py + designbasis.py). Metres. Concept drawings + geometric quantities ONLY.
(function (root) {
/* 0.31.561 (his words, 21/12, screenshot of the project form: «عدل الافتراضى ل٥ غرف»): five rooms a floor is the default.
   The board, the form and the generator all read this one number, so it is changed here and nowhere else. */
const DEFAULT = { type: "Residential villa", country: "Other / not listed", area: 150, aspect: 1.5, rooms: 5, floors: 2, heights: [3.2],
  ext_wall: 0.25, int_wall: 0.12, slab: 0.20, corridor: 1.2, stair_w: 2.6, exc_depth: 1.5, work_space: 0.5, parapet: 1.0, col_span: 4.0,
  blk_l: 0.40, blk_h: 0.20, blk_waste: 5, til_a: 0.60, til_b: 0.60, til_waste: 10, steel_ratio: 0, /* kg of steel per m3 of slab concrete, typed by the user; 0 = not set, no default */ // ASSUMED material-unit inputs for the take-off counts. Editable in the wizard. Not standards.
  door_w: 0.9, door_h: 2.1, win_w: 1.2, win_h: 1.2, sill: 0.9, finish_floor: "Ceramic tile", finish_wall: "Plaster + paint", finish_ceiling: "Plaster + paint" };
const GROUND = ["Living","Kitchen","Dining","Guest room","Bath","Study","Storage","Office","Laundry","Pantry"];
const UPPER = ["Bedroom 1","Bath 1","Bedroom 2","Bedroom 3","Bath 2","Bedroom 4","Study","Bedroom 5","Bath 3","Storage"];
// Display names for rooms and countries come from the app dictionary. The engine's own id stays the stored value,
// so a project is never rewritten by a language switch, and node tests (no dictionary loaded) keep the ids.
const ROOM_TEXT = { "Living": "room_living", "Living room": "room_living", "Kitchen": "room_kitchen", "Dining": "room_dining", "Guest room": "room_guest", "Bath": "room_bath", "Study": "room_study", "Study /": "room_studylounge", "Study / lounge": "room_studylounge", "Storage": "room_storage", "Store": "room_store", "Office": "room_office", "Laundry": "room_laundry", "Pantry": "room_pantry", "Family room": "room_family", "Hall / stair": "room_hall_stair", "Hall/ stair": "room_hall_stair", "Master bedroom": "room_master", "En-suite": "room_ensuite", "Walk-in wardrobe": "room_walkin", "Family bathroom": "room_familybath", "WC": "room_wc", "Utility": "room_utility", "Landing": "room_landing" };
const COUNTRY_TEXT = { "Egypt": "country_eg", "Libya": "country_ly", "Saudi Arabia": "country_sa", "United Arab Emirates": "country_ae", "Jordan": "country_jo", "Algeria": "country_dz", "Tunisia": "country_tn", "Morocco": "country_ma", "Sudan": "country_sd", "Iraq": "country_iq", "Kuwait": "country_kw", "Qatar": "country_qa", "Oman": "country_om", "Turkey": "country_tr", "United States": "country_us", "United Kingdom": "country_gb", "EU member state (Eurocodes)": "country_eu", "Other / not listed": "country_other" };
function dictText(k, fallback) { try { if (typeof t === "function") { const v = t(k); if (v && v !== k) return v; } } catch (e) { } return fallback; }
function roomText(n) { const s2 = String(n == null ? "" : n).trim(); if (!s2) return s2; const m = /^(Bedroom|Bath)\s*(\d+)$/i.exec(s2); if (m) { const v = dictText(m[1].toLowerCase() === "bedroom" ? "room_bedroom" : "room_bath", ""); if (v) return v.indexOf("%1") >= 0 ? v.replace("%1", m[2]) : v + " " + m[2]; }
  const key = ROOM_TEXT[s2]; return key ? dictText(key, s2) : s2; }
function countryText(c) { const s2 = String(c == null ? "" : c).trim(); const key = COUNTRY_TEXT[s2]; return key ? dictText(key, s2) : s2; }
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

/* 0.31.500 (outside review, taken): the save was verified against IndexedDB alone, but autosave can legitimately land in
   localStorage or in the gzip tier, so a good save was reported as a failure. These helpers give the caller one canonical
   string for the board, and a comparison that reads it back instead of guessing at room names and locks. */
function stableJson(v) {
  if (Array.isArray(v)) return "[" + v.map(stableJson).join(",") + "]";
  if (v && typeof v === "object") return "{" + Object.keys(v).filter(k => v[k] !== undefined).sort().map(k => JSON.stringify(k) + ":" + stableJson(v[k])).join(",") + "}";
  return JSON.stringify(v);
}
function boardSnapshot(fb) {
  const rooms = r => ({ name: String(r.name || ""), key: r.key == null ? "" : String(r.key), custom: !!r.custom,
    x: +r.x, y: +r.y, w: +r.w, h: +r.h, pts: Array.isArray(r.pts) ? r.pts.map(p => [+p[0], +p[1]]) : null,
    kind: r.kind || "room", win: r.win !== false, lock: !!r.lock, adj: r.adj || "", approx: !!r.approx });
  return stableJson({ L: +fb.L, W: +fb.W, p: fb.p || {}, floors: (fb.floors || []).map(f => (f.rooms || []).map(rooms)) });
}
function boardSaveMatches(expected, actual) { try { return typeof expected === "string" && boardSnapshot(actual) === expected; } catch (e) { return false; } }
function pinFloors(floors) { let changed = 0; (floors || []).forEach(f => (f.rooms || []).forEach(r => { if (!r.lock) { r.lock = true; changed++; } })); return changed; }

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
// ---- free layout with polygon rooms: the same rules, applied to outlines instead of boxes ----
// A room is any closed polygon. Its walls are real segments: a wall two rooms share takes a door, a wall on the
// edge of the plot takes a window or the entrance, and what is left after the openings is what gets built.
function freeLayoutPoly(p, floor) {
  const te = p.ext_wall, ti = p.int_wall, L = Math.sqrt(p.area * p.aspect), W = p.area / L, dw = p.door_w, ww = p.win_w, EPS = 0.02,
    fl = p.free.floors, F = fl[Math.min(floor, fl.length - 1)] || { rooms: [] }, tag = `الدور ${floor + 1}`;
  const P = (typeof global !== "undefined" && global.POLY) || (typeof window !== "undefined" && window.POLY);
  const out = { L, W, rooms: [], stair: null, stairs: [], corridor: null, free: true, poly: true, netCorridor: 0, netStair: 0, doors: [], windows: [], segs: [], errs: [], entrance: null };
  if (!P) { out.errs.push(`${tag}: محرك الأشكال المتعددة الأضلاع غير محمّل`); return out; }
  const rs = (F.rooms || []).map((r, i) => {
    const nm = String(r.name || ("Room " + (i + 1))).trim().slice(0, 40) || ("Room " + (i + 1));
    const pts = (Array.isArray(r.pts) && r.pts.length >= 3) ? r.pts.map(q => [+q[0], +q[1]]) : P.rect(+r.x, +r.y, +r.w, +r.h);
    return { name: nm, kind: r.kind === "corridor" || r.kind === "stair" ? r.kind : "room", pts: P.norm(pts), wantWin: r.win !== false, key: r.key };
  });
  if (!rs.length) { out.errs.push(`${tag}: لا توجد غرف في المخطط`); return out; }
  // an outline has to be a real closed shape and stay inside the plot
  rs.forEach(r => {
    if (r.pts.length < 3) out.errs.push(`${tag} "${r.name}": الشكل أقل من ثلاث زوايا`);
    else if (P.area(r.pts) <= EPS) out.errs.push(`${tag} "${r.name}": مساحة الشكل صفر`);
    if (r.pts.some(q => q[0] < -EPS || q[1] < -EPS || q[0] > L + EPS || q[1] > W + EPS)) out.errs.push(`${tag} "${r.name}": خارج حدود الأرض`);
  });
  // rooms may touch, never overlap: a shared corner or wall is fine, a crossed area is not
  const seg = (a, b, c, d) => { const o = (p1, p2, p3) => (p2[0] - p1[0]) * (p3[1] - p1[1]) - (p2[1] - p1[1]) * (p3[0] - p1[0]);
    const d1 = o(c, d, a), d2 = o(c, d, b), d3 = o(a, b, c), d4 = o(a, b, d);
    return ((d1 > EPS && d2 < -EPS) || (d1 < -EPS && d2 > EPS)) && ((d3 > EPS && d4 < -EPS) || (d3 < -EPS && d4 > EPS)); };
  for (let i = 0; i < rs.length; i++) for (let j = i + 1; j < rs.length; j++) {
    const a = rs[i], b = rs[j], ba = P.bbox(a.pts), bb = P.bbox(b.pts);
    if (ba.x + ba.w <= bb.x + EPS || bb.x + bb.w <= ba.x + EPS || ba.y + ba.h <= bb.y + EPS || bb.y + bb.h <= ba.y + EPS) continue;
    let hit = false;
    for (const ea of P.edges(a.pts)) for (const eb of P.edges(b.pts)) if (seg(ea[0], ea[1], eb[0], eb[1])) hit = true;
    // a vertex sitting on the other room's wall is a shared wall, not an overlap: only a vertex strictly inside counts
    const onEdgeOf = (pts, q) => P.edges(pts).some(e => { const dx = e[1][0] - e[0][0], dy = e[1][1] - e[0][1], l = Math.hypot(dx, dy) || 1;
      const t = ((q[0] - e[0][0]) * dx + (q[1] - e[0][1]) * dy) / l;
      return Math.abs(((q[0] - e[0][0]) * dy - (q[1] - e[0][1]) * dx) / l) <= EPS && t >= -EPS && t <= l + EPS; });
    if (!hit) hit = b.pts.some(q => P.inside(a.pts, q[0], q[1]) && !onEdgeOf(a.pts, q)) || a.pts.some(q => P.inside(b.pts, q[0], q[1]) && !onEdgeOf(b.pts, q));
    if (hit) out.errs.push(`${tag} "${a.name}" و"${b.name}": الغرفتان متداخلتان`);
  }
  if (out.errs.length) return out;
  // which walls are on the edge of the plot, and how much wall each room has
  const walls = r => P.onBoundary(r.pts, L, W, EPS);
  const HALL = /hall|living|lounge|reception|corridor|ممر|صالة|ليفنج|استقبال|مدخل/i, need = dw + 2 * M;
  const score = n => n.kind === "corridor" ? 3 : n.kind === "stair" ? 0.5 : HALL.test(n.name) ? 2 : 1;
  const cuts = [];   // { edge:[p,q], at, len } one entry per opening, on the wall it cuts
  const onEdge = (e, q) => { const [p1, p2] = e, dx = p2[0] - p1[0], dy = p2[1] - p1[1], l = Math.hypot(dx, dy) || 1;
    const t = ((q[0] - p1[0]) * dx + (q[1] - p1[1]) * dy) / l; return Math.abs(((q[0] - p1[0]) * dy - (q[1] - p1[1]) * dx) / l) <= EPS && t >= -EPS && t <= l + EPS ? t : null; };
  const edgeOf = (r, q) => { for (const e of P.edges(r.pts)) { const t = onEdge(e, q); if (t != null) return { e, t }; } return null; };
  rs.forEach(r => { r.area = P.area(r.pts); r.cen = P.centroid(r.pts); r.walls = walls(r);
    const perB = r.walls.filter(w => w.side).reduce((n, w) => n + w.len, 0), perI = r.walls.filter(w => !w.side).reduce((n, w) => n + w.len, 0);
    r.net = Math.max(0, r.area - te * perB - (ti / 2) * perI);
    const bb = P.bbox(r.pts); out.rooms.push({ name: r.name, pts: r.pts, kind: r.kind, area: r.area, net: r.net, cen: r.cen, key: r.key, x: bb.x, y: bb.y, w: bb.w, h: bb.h, x0: bb.x, x1: bb.x + bb.w, y0: bb.y, y1: bb.y + bb.h }); });
  out.gap = Math.max(0, L * W - rs.reduce((q, r) => q + r.area, 0));
  // a door on the longest shared wall, preferring a corridor, then a hall, then any room
  const done = new Set();
  rs.forEach((r, i) => {
    if (r.kind === "stair" || done.has(i)) return;
    let best = null;
    rs.forEach((n, j) => { if (j === i) return; P.shared(r.pts, n.pts, EPS).forEach(sh => { if (sh.len < need) return;
      const c = [(sh.a[0] + sh.b[0]) / 2, (sh.a[1] + sh.b[1]) / 2], sc = score(n) * 100 + sh.len; if (!best || sc > best.sc) best = { sc, n, j, sh, c }; }); });
    if (!best) { out.errs.push(`${tag} "${r.name}": لا يوجد حائط مشترك مع غرفة مجاورة يتسع لباب ${dw} م`); return; }
    const half = dw / 2, ux = (best.sh.b[0] - best.sh.a[0]) / (best.sh.len || 1), uy = (best.sh.b[1] - best.sh.a[1]) / (best.sh.len || 1);
    const from = [best.c[0] - ux * half, best.c[1] - uy * half];
    const er = edgeOf(r, from), en = edgeOf(best.n, from);
    if (!er || !en) { out.errs.push(`${tag} "${r.name}": تعذّر تحديد الحائط المشترك`); return; }
    out.doors.push({ name: r.name, to: best.n.name, c: best.c, len: dw, from, dir: Math.abs(ux) > Math.abs(uy) ? "h" : "v" });
    cuts.push({ p: from, q: [best.c[0] + ux * half, best.c[1] + uy * half] });
    done.add(i); done.add(best.j);
  });
  // the entrance: on the plot edge, on the room that scores highest, where the wall is long enough
  if (floor === 0) {
    let best = null;
    rs.forEach((r, i) => { if (r.kind === "stair") return; r.walls.forEach(w => { if (!w.side || w.len < need) return;
      const sc = score(r) * 100 + w.len; if (!best || sc > best.sc) best = { sc, r, w, i }; }); });
    if (best) { const w = best.w, c = P.along(w.e, w.len / 2), half = dw / 2, ux = (w.e[1][0] - w.e[0][0]) / (w.len || 1), uy = (w.e[1][1] - w.e[0][1]) / (w.len || 1);
      const from = [c[0] - ux * half, c[1] - uy * half], er = edgeOf(best.r, from);
      if (er) { out.entrance = { name: best.r.name, side: w.side, c, len: dw, from, dir: Math.abs(ux) > Math.abs(uy) ? "h" : "v" };
        cuts.push({ p: from, q: [c[0] + ux * half, c[1] + uy * half] }); best.r.entEdge = w.e; } }
    else out.errs.push(`${tag}: لا يوجد جدار خارجي يتسع لباب المدخل ${dw} م`);
  }
  // windows: one on each plot-edge wall long enough, away from the entrance wall
  rs.forEach(r => { if (r.kind === "stair" || r.kind === "corridor" || !r.wantWin) return;
    r.walls.filter(w => w.side && w.len >= ww + 2 * M && w.e !== r.entEdge).forEach(w => {
      const c = P.along(w.e, w.len / 2), half = ww / 2, ux = (w.e[1][0] - w.e[0][0]) / (w.len || 1), uy = (w.e[1][1] - w.e[0][1]) / (w.len || 1);
      const from = [c[0] - ux * half, c[1] - uy * half], er = edgeOf(r, from);
      if (!er) return;
      out.windows.push({ name: r.name, side: w.side, c, len: ww, from, dir: Math.abs(ux) > Math.abs(uy) ? "h" : "v" });
      cuts.push({ p: from, q: [c[0] + ux * half, c[1] + uy * half] }); }); });
  // every wall of every room, its openings taken out, collinear pieces built once
  const all = [];
  const tOn = (e, q) => { const [p1, p2] = e, dx = p2[0] - p1[0], dy = p2[1] - p1[1], l = Math.hypot(dx, dy) || 1;
    const t = ((q[0] - p1[0]) * dx + (q[1] - p1[1]) * dy) / l;
    return Math.abs(((q[0] - p1[0]) * dy - (q[1] - p1[1]) * dx) / l) <= EPS && t >= -EPS && t <= l + EPS ? t : null; };
  rs.forEach(r => P.edges(r.pts).forEach(e => {
    // an opening cuts this wall only when both of its ends sit on this wall, whichever way the wall runs
    const iv = [];
    cuts.forEach(c => { const t1 = tOn(e, c.p), t2 = tOn(e, c.q); if (t1 == null || t2 == null) return;
      const a = Math.min(t1, t2), b = Math.max(t1, t2); if (b - a > EPS) iv.push({ at: a, len: b - a }); });
    P.wallSegs(e, iv, EPS).forEach(sg => all.push(sg)); }));
  out.segs = P.mergeEdges(all, EPS).map(sg => [sg.a, sg.b]);
  /* a wall that lies on the edge of the plot is an exterior wall; everything else is interior */
  out.walls = out.segs.map(sg => { const mx = (sg[0][0] + sg[1][0]) / 2, my = (sg[0][1] + sg[1][1]) / 2;
    const onEdge = (Math.abs(my) <= EPS || Math.abs(my - W) <= EPS) && Math.abs(sg[0][1] - sg[1][1]) <= EPS
      || (Math.abs(mx) <= EPS || Math.abs(mx - L) <= EPS) && Math.abs(sg[0][0] - sg[1][0]) <= EPS;
    return { a: sg[0], b: sg[1], ext: onEdge }; });
  R_STAIRS: rs.filter(r => r.kind === "stair").forEach(r => { out.stairs.push(P.bbox(r.pts)); out.netStair += r.net; });
  out.stair = out.stairs[0] || null;
  if (p.floors > 1 && !out.stairs.length) out.errs.push(`${tag}: لا توجد كتلة سلم في المخطط`);
  out.wallLen = out.segs.reduce((n, sg) => n + Math.hypot(sg[1][0] - sg[0][0], sg[1][1] - sg[0][1]), 0);
  return out;
}
const wantWinOf = (rs, r) => { const q = rs.find(x => x.key === r.key); return q ? q.wantWin : true; };
function layout(p, floor) {
  /* 0.31.557 (main, 21/12, harness on 556): the design was laid out on this module's synthetic three-band plan while
     the sheet drew VILLA_PLAN - two different buildings, 122.5 m2 against 147.6 m2 and four names in common out of
     twelve. When the project carries the plan it is drawn from, the rooms are the drawing's own rooms: name, area
     and box read from the plan (planrooms.js). Nothing is generated over it. */
  if (p.planFloors && p.planFloors[floor] && typeof PLANROOMS !== "undefined") {
    const pl = PLANROOMS.fromFloor(p.planFloors[floor]);
    if (pl && pl.rooms && pl.rooms.length) return { L: pl.L, W: pl.W, rooms: pl.rooms, stair: null, corridor: null, fromPlan: true, wall: pl.wall, gx: pl.gx, gy: pl.gy, gla: pl.gla };
  }
  if (p.free && p.free.floors && p.free.floors.length) {
    const anyPoly = p.free.floors.some(F => (F.rooms || []).some(r => Array.isArray(r.pts) && r.pts.length >= 3));
    return anyPoly ? freeLayoutPoly(p, floor) : freeLayout(p, floor);
  }
  const te = p.ext_wall, ti = p.int_wall, L = Math.sqrt(p.area * p.aspect), W = p.area / L, R = Math.max(1, Math.floor(p.rooms)), cw = p.corridor, names = floor === 0 ? GROUND : UPPER, stair = p.floors > 1, ov = p.ov || {};
  const out = { L, W, rooms: [], stair: null, corridor: null };
  const info = k => { const o = ov[`${floor}-${k}`] || {}; return { name: (o.name && String(o.name).trim()) || names[k % names.length], weight: o.weight > 0 ? +o.weight : 1, win: o.win !== false, door: ["start", "center", "end"].includes(o.door) ? o.door : "start", key: `${floor}-${k}` }; };
  if (R === 1) { const i = info(0); out.rooms.push({ name: i.name, x: 0, y: 0, w: L, h: W, band: "S", win: i.win, door: i.door, key: i.key, x0: te, x1: L - te, y0: te, y1: W - te, net: (L - 2 * te) * (W - 2 * te) }); out.netCorridor = 0; out.netStair = 0; return out; }
  const ds = (W - cw) / 2; out.corridor = [0, ds, L, cw];
  const Rs = Math.ceil(R / 2), Rn = R - Rs, sw = stair ? p.stair_w : 0;
  out.stair = stair ? [L - sw, ds + cw, sw, ds] : null; let k = 0;
  [["S", Rs, 0, L], ["N", Rn, ds + cw, L - sw]].forEach(([band, n, y, width]) => {
    const infos = []; for (let i = 0; i < n; i++) infos.push(info(k + i));
    /* 0.31.537 (his rule of 2026-12-20: a bath cannot come out the size of a bedroom): a wet room, a store, a pantry or a
       laundry is small, so it never takes a whole band slot 5.4 m deep. Small rooms are paired into one column at the end
       of the band: the one on the corridor side keeps its door to the corridor, the one behind it opens off it, and each
       ends up about 2.2 x 2.7 m instead of 18.7 m2. The big rooms keep their full depth and their window wall. */
    const SMALL = /^(bath|wc|store|storage|pantry|laundry|cloak|linen)/i;
    const smalls = infos.filter(q => SMALL.test(q.name)), bigs = infos.filter(q => !SMALL.test(q.name));
    const cols = []; for (let i2 = 0; i2 < smalls.length; i2 += 2) cols.push(smalls.slice(i2, i2 + 2));
    /* an odd small room would leave half a column empty: the other half becomes a store, so the band stays filled and no
       unassigned area is left behind a bath. */
    /* 0.31.561 (his words 21/12: «عدل الافتراضى ل٥ غرف» - the count he types is the count he gets). An odd small room
       used to be paired with a store the engine invented, so five rooms came out as six boxes. The lone small room takes
       the whole column depth instead: no invented room, and the count matches the form. */
    const Ws = bigs.length ? Math.min(width * 0.45, cols.length * 2.2) : 0;
    const bigW = width - Ws, twb = bigs.reduce((s2, q) => s2 + q.weight, 0) || 1;
    let x = 0;
    bigs.forEach(q => { const w = bigW * q.weight / twb; const last = x + w >= bigW - 1e-9, x0 = x <= 1e-9 ? te : x + ti / 2, x1 = (last && !cols.length && (band === "S" || sw === 0)) ? L - te : x + w - ti / 2, y0 = band === "S" ? te : ds + cw + ti / 2, y1 = band === "S" ? ds - ti / 2 : W - te;
      out.rooms.push({ name: q.name, x, y, w, h: ds, band, win: q.win, door: q.door, key: q.key, x0, x1, y0, y1, net: Math.max(0, (x1 - x0) * (y1 - y0)) }); x += w; });
    const cw2 = cols.length ? Ws / cols.length : 0, half = ds / 2;
    cols.forEach((pair, ci) => {
      const cx = bigW + ci * cw2;
      pair.forEach((q, pi) => {
        const lone = pair.length === 1;
        const inner = pi === 0, a = lone ? 0 : (inner ? 0 : half), b = lone ? ds : (inner ? half : ds);
        const yA = band === "S" ? ds - b : ds + cw + a, yB = band === "S" ? ds - a : ds + cw + b;
        const x0 = cx <= 1e-9 ? te : cx + ti / 2, x1 = (cx + cw2 >= width - 1e-9 && (band === "S" || sw === 0)) ? L - te : cx + cw2 - ti / 2;
        const yy0 = (band === "S" && !inner) ? te : yA + ti / 2, yy1 = (band === "N" && !inner) ? W - te : yB - ti / 2;
        out.rooms.push({ name: q.name, x: cx, y: yA, w: cw2, h: b - a, band, inner, win: inner ? false : q.win, door: q.door, key: q.key, x0, x1, y0: yy0, y1: yy1, pEdge: inner ? null : (band === "S" ? yB : yA), net: Math.max(0, (x1 - x0) * (yy1 - yy0)) });
      });
    });
    k += n; });

  out.netCorridor = (L - 2 * te) * (cw - ti); out.netStair = stair ? Math.max(0, (sw - ti / 2 - te) * (ds - ti / 2 - te)) : 0;
  return out;
}
function wallSegments(p, lay) {
  if (lay.free) return { segs: lay.segs, doors: lay.doors };
  const segs = [], doors = [], dw = p.door_w, ti = p.int_wall; if (!lay.corridor) return { segs, doors };
  const [, ds, L, cw] = lay.corridor;
  [[ds, "S"], [ds + cw, "N"]].forEach(([yl, band]) => {
    const spans = [];
    lay.rooms.filter(r => r.band === band && r.inner !== false).forEach(r => { const dx = r.door === "center" ? (r.x0 + r.x1 - dw) / 2 : r.door === "end" ? r.x1 - dw - M : r.x0 + M; spans.push([dx, dx + dw]); doors.push({ x: dx, y: yl, band, name: r.name }); });
    let x = 0; spans.sort((a, b) => a[0] - b[0]).forEach(([a, b]) => { if (a > x) segs.push([[x, yl], [a, yl]]); x = b; }); if (x < L) segs.push([[x, yl], [L, yl]]);
  });
  lay.rooms.forEach(r => { if (r.x > 0.01) segs.push([[r.x, r.y], [r.x, r.y + r.h]]); });
  /* the small room behind its neighbour opens off it: a partition at their shared edge with one door in it */
  lay.rooms.filter(r => r.inner === false && r.pEdge != null).forEach(r => { const dx = r.door === "center" ? (r.x0 + r.x1 - dw) / 2 : r.door === "end" ? r.x1 - dw - M : r.x0 + M;
    segs.push([[r.x0 - ti / 2, r.pEdge], [dx, r.pEdge]]); segs.push([[dx + dw, r.pEdge], [r.x1 + ti / 2, r.pEdge]]); doors.push({ x: dx, y: r.pEdge, band: r.band, name: r.name }); });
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
    for (let f = 0; f < Math.min(p.floors, VILLA_PLAN.floors.length); f++) VILLA_PLAN.floors[f].rooms.forEach((r, i) => rows.push([`L${f + 1}-${i + 1}`, roomText(r.name), r.area.toFixed(1), p.finish_floor, p.finish_wall, p.finish_ceiling]));
    return rows; }
  const rows = []; for (let f = 0; f < p.floors; f++) layout(p, f).rooms.forEach((r, i) => rows.push([`L${f + 1}-${i + 1}`, roomText(r.name), r.net.toFixed(1), p.finish_floor, p.finish_wall, p.finish_ceiling]));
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
    const cand = [{ s: roomText(r.name), h: 0.3, y: cy + 0.2 }, { s: area, h: 0.25, y: cy - 0.25 }];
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
  /* 0.31.549 (the tester on 548: the default project is the generator's own output, and the generator was writing
     texts as the short type "T", which no writer and no checker knows - fourteen of them blocked the save). A text
     is a TEXT here now, with the short fields kept beside it so every existing reader still finds x/y/l. */
  text(s, x, y, h, l, rot) { const _l = l || "A-ANNO-TEXT"; this.e.push({ t: "TEXT", s: String(s), x, y, h: h || 0.25, l: _l, rot: rot || 0, p: [x, y], layer: _l }); }
  arc(x, y, r, a0, a1, l) { this.e.push({ t: "A", x, y, r, a0, a1, l }); }
  pl(pts, closed, l) { this.e.push({ t: "PL", pts, closed: !!closed, l }); }
  hatch(pts, l) { this.e.push({ t: "H", pts, l }); }
  circ(x, y, r, l) { this.e.push({ t: "CI", x, y, r, l }); }
  wall(a, b, t, l) { if (Math.abs(a[1] - b[1]) < 1e-6) this.rect(Math.min(a[0], b[0]), a[1] - t / 2, Math.abs(b[0] - a[0]), t, l); else this.rect(a[0] - t / 2, Math.min(a[1], b[1]), t, Math.abs(b[1] - a[1]), l); }
  frame(p, x0, y0, x1, y1, scale) {
    /* 0.31.505 (the reviewer's R12 findings: no date, no explicit scale, nowhere to sign): the existing A-TITLE block grows
       two lines rather than gaining a second frame - the sheet date, the scale spelled out, and the two signature places. */
    /* 0.31.537 (his A3 plot, measured 2026-12-20: the width dimension on the left and the length dimension on top were
       printed outside the frame - the band sits at x -4.8 and y +1.0 while the frame only padded 3). The frame has to
       contain the dimension band, not just the plan: the padding now clears the band on every side. */
    /* 0.31.537 (main's decision, 2026-12-20): a sheet that carries text, not a drawing, has no scale. It is marked here so
       the plot can label it NTS instead of inventing a scale for it. */
    this.kind = /^(text|tables?|table|notes?|text notes|review)$/i.test(String(scale)) ? "text" : "geo";
    y0 -= 5; y1 += 4.5; x0 -= 6; x1 += 6; this.rect(x0, y0, x1 - x0, y1 - y0, "A-TITLE");
    this.text(`SHEET ${this.no}: ${this.title}`, x0 + 0.5, y0 + 2.9, 0.55, "A-TITLE");
    this.text(`${p.type} - ${scale} - metres`, x0 + 0.5, y0 + 2.1, 0.3, "A-TITLE");
    const _d = new Date(); const _iso = `${_d.getFullYear()}-${String(_d.getMonth() + 1).padStart(2, "0")}-${String(_d.getDate()).padStart(2, "0")}`;
    this.text(`DATE: ${_iso}`, x0 + 0.5, y0 + 1.35, 0.3, "A-TITLE");
    this.text(`SCALE: 1:${TITLE.scale}`, x0 + 9.5, y0 + 1.35, 0.3, "A-TITLE");
    this.text("SIGNATURE - Prepared by: ____________________", x0 + 0.5, y0 + 0.75, 0.26, "A-TITLE");
    this.text("Reviewed by: ____________________", x0 + 9.5, y0 + 0.75, 0.26, "A-TITLE");
    /* 0.31.537: the disclaimer belongs to the title block, not to the drawing. On A-ANNO-NOTE it stayed behind at the old
       frame's bottom corner when the plot moved the border to the sheet edge, and it dragged the drawing off centre. */
    this.text(NOTE, x0 + 0.5, y0 + 0.25, 0.3, "A-TITLE"); }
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
  /* 0.31.538 (main, 2026-12-20: the stair shaft read as a block drawn outside the building, with the wall broken at it):
     the shaft outline was inset a flat 0.1 whatever the walls are, so it sat inside the wall band and cut the wall open. Each
     side is now set back by the wall that is actually there - the external thickness on the outline, half the internal
     thickness where the shaft meets a partition. */
  lay.stairs.forEach(([sx, sy, sw, sh]) => { const ex = (v, e) => (Math.abs(v) < 0.01 || Math.abs(v - e) < 0.01 ? te : ti / 2);
    const ax0 = sx + ex(sx, L), ax1 = sx + sw - ex(sx + sw, L), ay0 = sy + ex(sy, W), ay1 = sy + sh - ex(sy + sh, W);
    s.rect(ax0, ay0, ax1 - ax0, ay1 - ay0, "A-STAIR"); s.line([ax0, ay0], [ax1, ay1], "A-STAIR"); s.line([ax0, ay1], [ax1, ay0], "A-STAIR"); s.text("STAIR SHAFT", sx + 0.2, sy + sh / 2 + 0.5, 0.25, "A-STAIR"); s.text("NOT DESIGNED", sx + 0.2, sy + sh / 2 - 0.1, 0.16, "A-ANNO-NOTE"); });
  if (lay.gap > 0.05) s.text("UNASSIGNED AREA " + lay.gap.toFixed(1) + " m2 on this floor (gaps between rooms, not drawn as rooms)", 0, -2.0, 0.22, "A-ANNO-NOTE");
  s.text("Doors and windows placed automatically by rule (see CHANGES): check every opening", 0, -1.4, 0.22, "A-ANNO-NOTE");
  s.line([0, W + 0.8], [L, W + 0.8], "A-ANNO-DIMS"); s.text(L.toFixed(2), L / 2 - 0.4, W + 1.0, 0.3, "A-ANNO-DIMS"); s.line([-4.2, 0], [-4.2, W], "A-ANNO-DIMS"); s.text(W.toFixed(2), -4.8, W / 2, 0.3, "A-ANNO-DIMS", 90);
}
function drawPlanFreePoly(s, p, lay, level) {
  const L = lay.L, W = lay.W, te = p.ext_wall, ti = p.int_wall, dw = p.door_w, ww = p.win_w;
  /* a wall of any direction: two faces plus the ends, so a diagonal outline is drawn as a wall and not as a box */
  const wallSeg = (a, b, t, l) => { const dx = b[0] - a[0], dy = b[1] - a[1], len = Math.hypot(dx, dy) || 1, nx = -dy / len * t / 2, ny = dx / len * t / 2;
    s.line([a[0] + nx, a[1] + ny], [b[0] + nx, b[1] + ny], l); s.line([a[0] - nx, a[1] - ny], [b[0] - nx, b[1] - ny], l);
    s.line([a[0] + nx, a[1] + ny], [a[0] - nx, a[1] - ny], l); s.line([b[0] + nx, b[1] + ny], [b[0] - nx, b[1] - ny], l); };
  (lay.walls || []).forEach(w => wallSeg(w.a, w.b, w.ext ? te : ti, w.ext ? "A-WALL-EXT" : "A-WALL-INT"));
  /* a door: the leaf line across the opening plus the swing arc, on the wall's own direction */
  const opening = (o, isDoor) => { const dx = Math.cos(Math.atan2((o.q || o.from)[1] - o.from[1], (o.q || o.from)[0] - o.from[0])), dy = Math.sin(Math.atan2((o.q || o.from)[1] - o.from[1], (o.q || o.from)[0] - o.from[0]));
    const ux = o.dir === "h" ? 1 : 0, uy = o.dir === "h" ? 0 : 1, a = o.from, b = [a[0] + ux * o.len, a[1] + uy * o.len];
    if (isDoor) { s.line(a, b, "A-DOOR"); s.arc(a[0], a[1], o.len, 0, 90, "A-DOOR"); }
    else { [-te / 2, 0, te / 2].forEach(t => { const n = [-uy * t, ux * t]; s.line([a[0] + n[0], a[1] + n[1]], [b[0] + n[0], b[1] + n[1]], "A-GLAZ"); }); } };
  lay.doors.forEach(d => opening(d, true));
  lay.windows.forEach(w => opening(w, false));
  if (lay.entrance) { const e = lay.entrance, ux = e.dir === "h" ? 1 : 0, uy = e.dir === "h" ? 0 : 1;
    s.line(e.from, [e.from[0] + ux * e.len, e.from[1] + uy * e.len], "A-DOOR"); s.text("ENTRANCE", e.c[0] - 0.9, e.c[1] + 0.6, 0.3, "A-DOOR"); }
  lay.rooms.forEach(r => { if (r.kind === "stair") return; s.roomLabel({ name: r.name, x: r.cen[0] - 1.2, y: r.cen[1] - 0.9, w: 2.4, h: 1.8, net: r.net }); });
  lay.stairs.forEach(b => { const [x0, y0, x1, y1] = [b.x, b.y, b.x + b.w, b.y + b.h];
    s.line([x0, y0], [x1, y1], "A-STAIR"); s.line([x0, y1], [x1, y0], "A-STAIR"); s.text("STAIR SHAFT", x0 + 0.2, y0 + b.h / 2, 0.25, "A-STAIR"); });
  if (lay.gap > 0.05) s.text("UNASSIGNED AREA " + lay.gap.toFixed(1) + " m2 on this floor (gaps between rooms, not drawn as rooms)", 0, -2.0, 0.22, "A-ANNO-NOTE");
  s.text("Doors and windows placed automatically by rule (see CHANGES): check every opening", 0, -1.4, 0.22, "A-ANNO-NOTE");
  s.line([0, W + 0.8], [L, W + 0.8], "A-ANNO-DIMS"); s.text(L.toFixed(2), L / 2 - 0.4, W + 1.0, 0.3, "A-ANNO-DIMS");
  s.line([-4.2, 0], [-4.2, W], "A-ANNO-DIMS"); s.text(W.toFixed(2), -4.8, W / 2, 0.3, "A-ANNO-DIMS", 90);
}
function drawPlan(s, p, lay, level) {
  if (lay.free) return lay.poly ? drawPlanFreePoly(s, p, lay, level) : drawPlanFree(s, p, lay, level);
  const L = lay.L, W = lay.W, te = p.ext_wall, ti = p.int_wall, hs = heights(p)[level];
  s.rect(0, 0, L, W, "A-WALL-EXT"); s.rect(te, te, L - 2 * te, W - 2 * te, "A-WALL-EXT");
  const { segs, doors } = wallSegments(p, lay); segs.forEach(([a, b]) => s.wall(a, b, ti, "A-WALL-INT"));
  doors.forEach(d => { const sg = d.band === "S" ? -1 : 1; s.line([d.x, d.y], [d.x, d.y + sg * p.door_w], "A-DOOR"); if (sg < 0) s.arc(d.x, d.y, p.door_w, 270, 360, "A-DOOR"); else s.arc(d.x, d.y, p.door_w, 0, 90, "A-DOOR"); });
  lay.rooms.forEach(r => { const cx = r.x + r.w / 2, cy = r.y + r.h / 2; s.roomLabel(r);
    const wy = (lay.corridor && r.band === "N") ? W - te : 0, wx = cx - p.win_w / 2; if (r.win) [0, te / 2, te].forEach(t => s.line([wx, wy + t], [wx + p.win_w, wy + t], "A-GLAZ")); });
  if (lay.stair) { const [sx, sy, sw, sh] = lay.stair;
    /* 0.31.539 (main, 2026-12-20: the shaft read as a block drawn outside the building with the wall broken at it): the
       outline was set in a flat 0.10 m on every side whatever the walls are, so with a 0.20 m wall it sat inside the wall
       band and cut the wall open. Each side is set back by the wall that is really there: the full external thickness on
       the outline, half the internal thickness where the shaft meets a partition. */
    const near = (v, e) => Math.abs(v - e) < 0.01;
    const ax0 = sx + (Math.abs(sx) < 0.01 ? te : ti / 2), ax1 = sx + sw - (near(sx + sw, L) ? te : ti / 2);
    const ay0 = sy + (Math.abs(sy) < 0.01 ? te : ti / 2), ay1 = sy + sh - (near(sy + sh, W) ? te : ti / 2);
    s.rect(ax0, ay0, ax1 - ax0, ay1 - ay0, "A-STAIR"); s.line([ax0, ay0], [ax1, ay1], "A-STAIR"); s.line([ax0, ay1], [ax1, ay0], "A-STAIR"); s.text("STAIR SHAFT", sx + 0.2, sy + sh / 2 + 0.5, 0.25, "A-STAIR"); s.text("NOT DESIGNED", sx + 0.2, sy + sh / 2 - 0.1, 0.16, "A-ANNO-NOTE"); }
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
  /* 0.31.554 (the tester: columns in the middle of rooms). This placeholder sheet drew the axes as equal bays, which is
     what put a grid line at 3.75 m inside a 5 m room. The axes follow the walls now, the same way the structural design
     does, so the grid sheet and the structural sheet agree. */
  const _wallAx = (edges, span, maxBay) => { const a = edges.slice().sort((x, y) => x - y), u = [];
    a.forEach(v => { if (v < -1e-9 || v > span + 1e-9) return; if (!u.length || v - u[u.length - 1] > 0.30) u.push(v); });
    if (!u.length || Math.abs(u[0]) > 1e-9) u.unshift(0); if (Math.abs(u[u.length - 1] - span) > 1e-9) u.push(span);
    const o = [u[0]]; for (let i = 1; i < u.length; i++) { const d = u[i] - u[i - 1]; if (d <= 1e-9) continue; const n = Math.max(1, Math.ceil(d / maxBay - 1e-9)); for (let k = 1; k <= n; k++) o.push(u[i - 1] + d * k / n); } return o; };
  const _axesFromWalls = () => { const rs = (l0.rooms || []).filter(r => r.w > 0 && r.h > 0); if (!rs.length) return null;
    const cx = {}, cy = {}; rs.forEach(r => { [r.x, r.x + r.w].forEach(v => { cx[v] = (cx[v] || 0) + r.h; }); [r.y, r.y + r.h].forEach(v => { cy[v] = (cy[v] || 0) + r.w; }); });
    const major = (m, span, need) => Object.keys(m).map(Number).filter(v => v > 1e-9 && v < span - 1e-9 && m[v] >= need);
    const mb = Math.max(1, p.col_span * 1.5);
    return { x: _wallAx([0, L].concat(major(cx, L, 0.40 * W)), L, mb), y: _wallAx([0, W].concat(major(cy, W, 0.40 * L)), W, mb) }; };
  const _wa = VP ? null : _axesFromWalls();
  const AX = VP ? VP.grid.x : (_wa ? _wa.x : Array.from({ length: nx + 1 }, (_, i) => L * i / nx)), AY = VP ? VP.grid.y : (_wa ? _wa.y : Array.from({ length: ny + 1 }, (_, j) => W * j / ny));
  for (let i = 0; i < AX.length; i++) { const x = AX[i]; s.line([x, -1.5], [x, W + 1.5], "S-GRID-PLACEHOLDER", "D"); s.text(String.fromCharCode(65 + i % 26), x - 0.15, -2.2, 0.45, "S-GRID-PLACEHOLDER"); }
  for (let j = 0; j < AY.length; j++) { const y = AY[j]; s.line([-1.5, y], [L + 1.5, y], "S-GRID-PLACEHOLDER", "D"); s.text(String(j + 1), -2.4, y - 0.2, 0.45, "S-GRID-PLACEHOLDER"); }
  s.rect(0, 0, L, W, "A-WALL-EXT"); s.text("FOUNDATION TYPE, FOOTINGS, COLUMNS, REBAR: NOT DESIGNED", 0.3, W + 2.2, 0.4, "A-ANNO-NOTE"); s.text("Grid = architectural spacing guide only. Needs soil report, loads, code, qualified review.", 0.3, W + 1.5, 0.28, "A-ANNO-NOTE");
  s.text("PLACEHOLDER", L * 0.3, W / 2 - 0.5, 1.2, "A-ANNO-NOTE"); sheets.push(s);
  /* 0.31.468 (his report «الرسم مرسوم مرتين», and the plan sheets are the two copies: level 2 is seeded as a copy of
     level 1, which is how a project starts, so the SET prints storeys whose rooms are identical as ONE plan sheet marked
     as the typical floor with its count, and gives a storey its own sheet the moment it differs. */
  const _fpKey = (f) => { try {
      const lay = layout(p, f); const rs = (lay.rooms || []).map(r => [r.x, r.y, r.w, r.h].map(v => Math.round(v * 100) / 100).join("|")).sort();
      return rs.join(";") + "|c" + (lay.corridor ? lay.corridor.map(v => Math.round(v * 100) / 100).join(",") : "-") + "|s" + (lay.stair ? lay.stair.map(v => Math.round(v * 100) / 100).join(",") : "-");
    } catch (e) { return "f" + f; } };
  const _groups = []; for (let f = 0; f < p.floors; f++) { const k = VP ? "v" + f : _fpKey(f); const g = _groups.find(q => q.k === k); if (g) g.fs.push(f); else _groups.push({ k, fs: [f] }); }
  let _sheetNo = 3;
  for (const grp of _groups) { const f = grp.fs[0], rep = grp.fs.length;
    s = new Sheet(String(_sheetNo++).padStart(2, "0"), rep > 1 ? `FLOOR PLAN (TYPICAL) x${rep} - LEVELS ${grp.fs.map(i => i + 1).join(", ")} (floor height ${hs[f].toFixed(2)})` : `FLOOR PLAN LEVEL ${f + 1} (floor height ${hs[f].toFixed(2)})`);
    if (rep > 1) s.text(`\u0646\u0645\u0648\u0630\u062c\u064a \u00d7${rep}`, 0.3, W + 1.9, 0.5, "A-ANNO-NOTE");
    if (VP) { const fl = VP.floors[f];
      fl.ents.forEach(e => { const o = Object.assign({}, e); s.e.push(o); });
      s.text(CREDIT, 0.3, -5.4, 0.28, "A-ANNO-NOTE"); s.text("CC0 plan redrawn at real scale (metres). Schematic, not for construction; engineer to design and check against the current code.", 0.3, -5.95, 0.26, "A-ANNO-NOTE");
      const bb = bbox(s); s.frame(p, bb[0], bb[1] - 1.2, bb[2], bb[3], "real plan, metres");
    } else { s.frame(p, 0, 0, L, W, "concept layout"); drawPlan(s, p, layout(p, f), f); }
    sheets.push(s); }
  n = _sheetNo; const sl = p.slab, te = p.ext_wall, tot = hs.reduce((a, b) => a + b, 0) + (p.floors + 1) * sl + p.parapet;
  s = new Sheet(String(n).padStart(2, "0"), "SECTION A-A (concept)"); s.frame(p, 0, -d - 1, L, tot, "foundation by engineer");
  s.line([-3, 0], [L + 3, 0], "A-SECT"); s.rect(-ex, -d, L + 2 * ex, d, "C-EXCAVATION", "D"); s.text("FOUNDATION: BY ENGINEER", L / 2 - 3, -d / 2, 0.4, "A-ANNO-NOTE");
  let base = 0; for (let f = 0; f < p.floors; f++) { s.rect(0, base, L, sl, "A-SECT"); s.rect(0, base + sl, te, hs[f], "A-SECT"); s.rect(L - te, base + sl, te, hs[f], "A-SECT"); s.text(`Level ${f + 1}  +${base.toFixed(2)}`, L + 0.4, base, 0.3, "A-ANNO-DIMS"); s.text(`h=${hs[f].toFixed(2)}`, L / 2 - 0.5, base + sl + hs[f] / 2, 0.35); base += sl + hs[f]; }
  s.rect(0, base, L, sl, "A-SECT"); s.rect(0, base + sl, te, p.parapet, "A-SECT"); s.rect(L - te, base + sl, te, p.parapet, "A-SECT"); s.text(`Roof +${base.toFixed(2)}`, L + 0.4, base, 0.3, "A-ANNO-DIMS"); sheets.push(s);
  s = new Sheet(String(n + 1).padStart(2, "0"), "SOUTH ELEVATION (concept)"); s.frame(p, 0, 0, L, tot, "concept"); base = 0;
  for (let f = 0; f < p.floors; f++) { s.rect(0, base, L, hs[f] + sl, "A-ELEV"); { const lf = layout(p, f);
      /* 0.31.559 (main, 21/12: the plan-room fix cost the south elevation its windows - it drew them from rooms that
         carried band "S" and win, and a plan room carries neither). A plan-derived floor takes the glazed spans from
         the drawing's own A-GLAZ layer, so the elevation is tied to the drawing rather than to a flag on a room. */
      const spans = (lf.fromPlan && lf.gla && lf.gla.S) ? lf.gla.S : null;
      if (spans && spans.length) spans.forEach(q => s.rect(q[0], base + sl + p.sill, q[1] - q[0], p.win_h, "A-GLAZ"));
      else (lf.free ? lf.windows.filter(w => w.side === "S").map(w => w.c - p.win_w / 2) : lf.rooms.filter(r => r.band === "S" && r.win).map(r => r.x + r.w / 2 - p.win_w / 2)).forEach(wx => s.rect(wx, base + sl + p.sill, p.win_w, p.win_h, "A-GLAZ")); } base += sl + hs[f]; }
  s.rect(0, base, L, sl + p.parapet, "A-ELEV"); s.text((p.free ? "Main entrance: see ground plan" : "Main entrance is on the west end (see ground plan)"), 0.5, -1.0, 0.3); sheets.push(s);
  const rows = schedules(p), ty = rows.length * 0.55 + 8; s = new Sheet(String(n + 2).padStart(2, "0"), "SCHEDULES & PRELIMINARY QUANTITIES");
  s.table(0, ty, ["Room", "Name", "Area m2", "Floor", "Wall", "Ceiling"], rows, [2.2, 3.2, 2.0, 3.6, 3.8, 3.8], "ROOM & FINISH SCHEDULE");
  s.table(20, ty, ["Mark", "W m", "H m", "Qty", "Note"], [["D1", p.door_w, p.door_h, q.find(x => x[0].startsWith("Doors (count"))[1], "Type/material: by designer"]], [1.5, 1.5, 1.5, 1.5, 7], "DOOR SCHEDULE");
  const y3 = s.table(20, ty - 4, ["Mark", "W", "H", "Sill", "Qty", "Note"], [["W1", p.win_w, p.win_h, p.sill, q.find(x => x[0].startsWith("Windows (count"))[1], "Glazing/material: by designer"]], [1.5, 1.2, 1.2, 1.4, 1.5, 7], "WINDOW SCHEDULE");
  const qrows = q.map(([k, v]) => [k, v, /^Slab steel/.test(k) ? "assumed" : "geometric"]).concat([["Footing sizes", "NOT COMPUTED", "engineer"], ["Reinforcement", "NOT COMPUTED", "engineer"], ["Structural concrete frame", "NOT COMPUTED", "engineer"], ["MEP", "NOT GENERATED", "specialist"], ["Prices/cost", "need user rates", "none"]]);
  const yq = s.table(20, y3 - 4, ["Item", "Value", "Basis"], qrows, [9, 4, 3.5], "PRELIMINARY QUANTITIES"); const yr = ty - (rows.length + 1) * 0.55; s.frame(p, 0, Math.min(yq, yr) - 1, 38, ty + 2, "tables"); sheets.push(s);
  const mat = acceptanceMatrix(), y0 = mat.length * 0.55 + 4; s = new Sheet(String(n + 3).padStart(2, "0"), "DESIGN ACCEPTANCE MATRIX");
  const yb = s.table(0, y0, ["Criterion", "Direction", "Unit", "Required value", "Provided", "Status"], mat.map(r => [r.criterion, r.direction, r.unit, "UNVERIFIED", "-", r.status]), [8.5, 6.5, 2.5, 3.6, 2.5, 3.4], "ACCEPTANCE MATRIX (requirements, none verified)"); s.frame(p, 0, yb - 1, 28, y0 + 2, "table"); sheets.push(s);
  /* 0.31.508 (the tester: a reviewer cannot tell a measurement from a rule of thumb). Four statuses, and this comment is
     the rule the code follows: MEASURED is a value read off the drawing's own geometry (footprint, areas, room areas,
     counts of doors and windows, building height) - MEASURED_ROWS lists them by label; ASSUMED is a value the engine had to
     assume and the row carries the assumed value; ESTIMATE (rule-based) is anything derived by a rule from measurements and
     inputs (concrete volume, excavation volume); NOT COMPUTED is what the engine did not do at all. The status never
     over-claims: an unlisted row falls to ESTIMATE. */
  s = new Sheet(String(n + 4).padStart(2, "0"), "REVIEW CHECKLIST");
  const MEASURED_ROWS = ["Footprint (m)", "Footprint area per floor (m2)", "Gross floor area (m2)", "Net room area, all floors (m2, inside wall faces)", "Floor finish area: rooms + corridor, excl. stair (m2)", "Ceiling finish area: rooms + corridor (m2)", "Doors (count)", "Windows (count)", "Building height (m)", "External wall area, outer perimeter x height minus windows and the entrance door, approx (m2)", "Internal wall area, centerline lengths, both faces, minus doors, approx (m2)"];
  const _status = text => { const t2 = String(text);
    if (/ASSUMED/i.test(t2)) return "ASSUMED";
    if (/not computed|NOT COMPUTED|NOT DESIGNED|placeholder/i.test(t2)) return "NOT COMPUTED";
    if (MEASURED_ROWS.some(k => t2 === k)) return "MEASURED";
    return "ESTIMATE (rule-based)"; };
  const review = q.map(([label]) => [String(label), _status(label), "SCHEDULES & PRELIMINARY QUANTITIES"]);
  const soilInputs = p.struct && (p.struct.inputs || (p.struct.res && p.struct.res.inputs));
  const soilBearing = soilInputs && isFinite(+soilInputs.sbc) ? +soilInputs.sbc : null;
  review.push(["Soil bearing capacity" + (soilBearing == null ? "" : ": ASSUMED " + soilBearing + " kPa"), "ASSUMED", "02 COLUMN GRID & FOUNDATION - PLACEHOLDER"]);
  review.push(["Footings / foundations", "NOT COMPUTED", "02 COLUMN GRID & FOUNDATION - PLACEHOLDER"]);
  review.push(["Columns and reinforcement", "NOT COMPUTED", "02 COLUMN GRID & FOUNDATION - PLACEHOLDER"]);
  review.push(["Stair flight", "NEEDS ENGINEER SIGN-OFF", "FLOOR PLAN / SECTION"]);
  const gaps = Array.from({ length: p.floors }, (_, f) => layout(p, f).gap || 0).filter(x => x > 0.05);
  if (gaps.length) review.push(["UNASSIGNED AREA (> 0.05 m2)", "MEASURED", "FLOOR PLAN"]);
  const reviewTableBottom = s.table(0, review.length * 0.55 + 8, ["Item", "Status", "Sheet"], review, [11, 5, 9], "REVIEW CHECKLIST");
  const ysig = reviewTableBottom - 2.2; s.text("Prepared by: ____________________", 0, ysig, 0.3, "A-ANNO-NOTE"); s.text("Reviewed by: ____________________", 10, ysig, 0.3, "A-ANNO-NOTE"); s.text("Date: ____________________", 22, ysig, 0.3, "A-ANNO-NOTE");
  s.text("Not a stamped calculation. Engineer must review before approval.", 0, ysig - 1, 0.3, "A-ANNO-NOTE");
  s.frame(p, -1, ysig - 2, 31, review.length * 0.55 + 10, "review"); sheets.push(s);
  /* the generator lays these sheets out in metres, so it says so on the sheet instead of leaving the writer to assume it */
  sheets.forEach(s => { if (!Number.isInteger(s && s.units)) s.units = 6; });
  return { sheets, quantities: q, schedule: rows, matrix: mat, gate: { code_lead: codeLead(p.country), professional_review: "NOT REVIEWED" }, required_bearing: ALTERNATIVES.map(requiredBearing) };
}
// ---- exporters ----
const COLORS = { "A-WALL": 7, "A-FURN": 8, "A-GRID": 6, "A-DIMS": 1, "A-TEXT": 2, "A-WALL-EXT": 7, "A-WALL-INT": 8, "A-DOOR": 3, "A-GLAZ": 4, "A-STAIR": 5, "A-ANNO-TEXT": 2, "A-ANNO-DIMS": 1, "S-GRID-PLACEHOLDER": 6, "C-EXCAVATION": 30, "A-SECT": 7, "A-ELEV": 7, "A-ANNO-TABL": 7, "A-ANNO-NOTE": 1, "A-TITLE": 7, "S-GRID": 6, "S-FOOT": 30, "S-COL": 1, "S-BEAM": 4, "S-SLAB": 3 };
/* 0.31.522 (main, 20/12): the header wrote $INSUNITS 6 by hand, so every exported sheet declared metres whatever the
   drawing was in. The unit is read off the sheet now; a sheet that does not state one is written unitless (0), which is
   what DXF says for "no unit" - the writer never guesses a unit on the file's behalf. */
function sheetUnit(sheet) { const u = sheet && sheet.units; return (Number.isInteger(u) && u >= 0 && u <= 20) ? u : 0; }
function toDXF(sheet) {
  const o = []; const g = (c, v) => o.push(String(c), String(v)); const f = x => (Math.round(x * 10000) / 10000).toString();
  g(0, "SECTION"); g(2, "HEADER"); g(9, "$ACADVER"); g(1, sheet.e.some(e => e.t === "H") ? "AC1024" : "AC1009"); g(9, "$INSUNITS"); g(70, sheetUnit(sheet)); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "TABLES"); g(0, "TABLE"); g(2, "LTYPE"); g(70, 2); g(0, "LTYPE"); g(2, "CONTINUOUS"); g(70, 0); g(3, "Solid"); g(72, 65); g(73, 0); g(40, 0);
  g(0, "LTYPE"); g(2, "DASHED"); g(70, 0); g(3, "Dashed"); g(72, 65); g(73, 2); g(40, 0.75); g(49, 0.5); g(49, -0.25); g(0, "ENDTAB");
  g(0, "TABLE"); g(2, "LAYER"); g(70, Object.keys(COLORS).length); Object.entries(COLORS).forEach(([n, c]) => { g(0, "LAYER"); g(2, n); g(70, 0); g(62, c); g(6, "CONTINUOUS"); }); g(0, "ENDTAB"); g(0, "ENDSEC");
  g(0, "SECTION"); g(2, "ENTITIES");
  sheet.e.forEach(e => { if (e.t === "L") { g(0, "LINE"); g(8, e.l); g(6, e.lt === "D" ? "DASHED" : "CONTINUOUS"); g(10, f(e.a[0])); g(20, f(e.a[1])); g(30, 0); g(11, f(e.b[0])); g(21, f(e.b[1])); g(31, 0); }
    else if (e.t === "T" || e.t === "TEXT") { g(0, "TEXT"); g(8, e.l); g(10, f(e.x)); g(20, f(e.y)); g(30, 0); g(40, f(e.h)); g(1, e.s.replace(/[\r\n]/g, " ")); if (e.rot) g(50, e.rot); }
    else if (e.t === "PL") { g(0, "LWPOLYLINE"); g(8, e.l); g(90, e.pts.length); g(70, e.closed ? 1 : 0); e.pts.forEach(pt => { g(10, f(pt[0])); g(20, f(pt[1])); }); }
    else if (e.t === "H") { g(0, "HATCH"); g(8, e.l); g(10, 0); g(20, 0); g(30, 0); g(210, 0); g(220, 0); g(230, 1); g(2, "SOLID"); g(70, 1); g(71, 0); g(91, 1); g(92, 3); g(72, 0); g(73, 1); g(93, e.pts.length); e.pts.forEach(pt => { g(10, f(pt[0])); g(20, f(pt[1])); }); g(97, 0); g(75, 0); g(76, 1); g(47, 1); g(98, 0); }
    else if (e.t === "CI") { g(0, "CIRCLE"); g(8, e.l); g(10, f(e.x)); g(20, f(e.y)); g(30, 0); g(40, f(e.r)); }
    else { g(0, "ARC"); g(8, e.l); g(10, f(e.x)); g(20, f(e.y)); g(30, 0); g(40, f(e.r)); g(50, e.a0); g(51, e.a1); } });
  g(0, "ENDSEC"); g(0, "EOF"); return o.join("\n") + "\n";
}
function bbox(sh) { let a = [1e9, 1e9, -1e9, -1e9]; sh.e.forEach(e => { const pts = e.t === "L" ? [e.a, e.b] : (e.t === "T" || e.t === "TEXT") ? [[e.x, e.y], [e.x + e.s.length * e.h * 0.62, e.y + e.h]] : e.t === "PL" || e.t === "H" ? e.pts : [[e.x - e.r, e.y - e.r], [e.x + e.r, e.y + e.r]]; pts.forEach(([x, y]) => { a = [Math.min(a[0], x), Math.min(a[1], y), Math.max(a[2], x), Math.max(a[3], y)]; }); }); return a; }
function toSVG(sh) {
  const b = bbox(sh), pad = 0.5, W = b[2] - b[0] + 2 * pad, H = b[3] - b[1] + 2 * pad, X = x => (x - b[0] + pad).toFixed(3), Y = y => (b[3] - y + pad).toFixed(3);
  const col = l => (l.includes("NOTE") || l === "A-ANNO-DIMS") ? "#c00" : l === "A-GLAZ" ? "#07a" : l === "A-DOOR" ? "#080" : l === "A-STAIR" ? "#850" : l.startsWith("S-GRID") ? "#a0a" : l === "C-EXCAVATION" ? "#b60" : "#111";
  let o = `<svg xmlns="http://www.w3.org/2000/svg" direction="ltr" viewBox="0 0 ${W.toFixed(2)} ${H.toFixed(2)}" style="background:#fff">`;
  sh.e.forEach(e => { if (e.t === "PL" || e.t === "H") { o += `<polygon points="${e.pts.map(p => X(p[0]) + "," + Y(p[1])).join(" ")}" fill="${e.t === "H" ? col(e.l) : "none"}" stroke="${col(e.l)}" stroke-width="0.05"/>`; return; }
    if (e.t === "CI") { o += `<circle cx="${X(e.x)}" cy="${Y(e.y)}" r="${e.r}" fill="none" stroke="${col(e.l)}" stroke-width="0.05"/>`; return; }
    if (e.t === "L") o += `<line x1="${X(e.a[0])}" y1="${Y(e.a[1])}" x2="${X(e.b[0])}" y2="${Y(e.b[1])}" stroke="${col(e.l)}" stroke-width="0.05"${e.lt === "D" ? ' stroke-dasharray="0.5 0.25"' : ""}/>`;
    else if (e.t === "T" || e.t === "TEXT") o += `<text x="${X(e.x)}" y="${Y(e.y)}" font-size="${e.h}" font-family="sans-serif" fill="${col(e.l)}"${e.rot ? ` transform="rotate(${-e.rot} ${X(e.x)} ${Y(e.y)})"` : ""}>${e.s.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</text>`;
    else { const r = e.r, a0 = e.a0 * Math.PI / 180, a1 = e.a1 * Math.PI / 180, x0 = e.x + r * Math.cos(a0), y0 = e.y + r * Math.sin(a0), x1 = e.x + r * Math.cos(a1), y1 = e.y + r * Math.sin(a1); o += `<path d="M${X(x0)} ${Y(y0)} A${r} ${r} 0 0 0 ${X(x1)} ${Y(y1)}" fill="none" stroke="${col(e.l)}" stroke-width="0.05"/>`; } });
  return o + "</svg>";
}
const toCSV = (hdr, rows) => "\ufeff" + [hdr, ...rows].map(r => r.map(c => '"' + String(c).replace(/"/g, '""') + '"').join(",")).join("\n");
const TITLE = { scale: 50 };
function setTitleScale(n) { if (+n > 0 && isFinite(+n)) TITLE.scale = +n; return TITLE.scale; }
const api = { setTitleScale, sheetScale: () => TITLE.scale, validate, layout, freeLayout, freeLayoutPoly, DEFAULT, COUNTRIES, roomText, countryText, ALTERNATIVES, generate, quantities, toDXF, toSVG, toCSV, acceptanceMatrix, layout, heights, codeLead, Sheet, stableJson, boardSnapshot, boardSaveMatches, pinFloors };
if (typeof module !== "undefined") module.exports = api; else root.BLDGEN = api;
/* 0.31.295: in the page this IIFE runs where `this` is not the window, so root.BLDGEN never landed and every screen that
   uses the engine (openStruct, openWizard) threw "BLDGEN is not defined". The window gets it explicitly now. */
try { if (typeof window !== "undefined") window.BLDGEN = api; } catch (e) { }
})(this);
