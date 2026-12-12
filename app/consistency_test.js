// Cross-checks plan/section/elevation/schedule/CSV/DXF/quantities after editor changes, plus an independent area identity.
const B = require("./engine.js"), assert = require("assert");
function dxfEntities(txt) { const L = txt.split("\n"), ents = []; let cur = null; for (let i = 0; i + 1 < L.length; i += 2) { const c = L[i], v = L[i + 1]; if (c === "0") { if (cur) ents.push(cur); cur = { type: v }; } else if (cur) { if (c === "8") cur.layer = v; else if (c === "1") cur.text = v; } } if (cur) ents.push(cur); return ents.filter(e => ["LINE", "TEXT", "ARC"].includes(e.type)); }
const cases = [
  {}, { rooms: 7, floors: 3 }, { rooms: 4, floors: 1 },
  { ov: { "0-0": { name: "Majlis", weight: 2, door: "end" }, "0-1": { win: false, door: "center" }, "1-2": { win: false, name: "Store" }, "0-4": { weight: 0.5 } } },
  { rooms: 9, floors: 2, ov: { "0-3": { name: "Hall", weight: 3, win: false }, "1-0": { door: "end" } } }];
let checks = 0;
cases.forEach((c, ci) => {
  const p = Object.assign({}, B.DEFAULT, c), g = B.generate(p), q = Object.fromEntries(g.quantities), hs = B.heights(p);
  const plans = g.sheets.filter(s => s.title.startsWith("FLOOR PLAN")), elev = g.sheets.find(s => s.title.startsWith("SOUTH"));
  // windows: plan glazing lines /3 == quantity
  let planWin = 0; plans.forEach(s => planWin += s.e.filter(e => e.t === "L" && e.l === "A-GLAZ").length / 3);
  assert.strictEqual(planWin, q["Windows (count)"], `case ${ci}: plan windows`); checks++;
  // each plan window sits on a room that has win=true: count of win rooms
  let winRooms = 0, southWin = 0; for (let f = 0; f < p.floors; f++) { const lay = B.layout(p, f); winRooms += lay.rooms.filter(r => r.win).length; southWin += lay.rooms.filter(r => r.band === "S" && r.win).length; }
  assert.strictEqual(winRooms, planWin); checks++;
  // elevation windows (4 lines per rect on A-GLAZ)
  assert.strictEqual(elev.e.filter(e => e.t === "L" && e.l === "A-GLAZ").length / 4, southWin, `case ${ci}: elevation windows`); checks++;
  // section has no window openings by design
  const sec = g.sheets.find(s => s.title.startsWith("SECTION")); assert.strictEqual(sec.e.filter(e => e.l === "A-GLAZ").length, 0); checks++;
  // plan text labels + DXF text + CSV
  const csv = B.toCSV(["room", "name", "area_m2", "floor", "wall", "ceiling"], g.schedule).split("\n").slice(1);
  let row = 0; plans.forEach((s, f) => { const lay = B.layout(p, f), dx = dxfEntities(B.toDXF(s)).filter(e => e.type === "TEXT").map(e => e.text);
    lay.rooms.forEach(r => { assert(dx.includes(r.name), `case ${ci}: DXF missing ${r.name}`); assert(dx.includes(r.net.toFixed(1) + " m2 (net)")); const cells = csv[row++].replace(/"/g, "").split(","); assert.strictEqual(cells[1], r.name); assert.strictEqual(cells[2], r.net.toFixed(1)); checks += 3; }); });
  // schedule sheet DXF contains each room name too
  const sch = dxfEntities(B.toDXF(g.sheets.find(s => s.title.startsWith("SCHEDULES")))).filter(e => e.type === "TEXT").map(e => e.text); B.layout(p, 0).rooms.forEach(r => { assert(sch.some(t => t === r.name.slice(0, 40))); checks++; });
  // EXACT area partition: wall union + room nets + corridor + stair + door gaps must tile the footprint with no overlap
  for (let f = 0; f < p.floors; f++) { const lay = B.layout(p, f), L = lay.L, W = lay.W, te = p.ext_wall, ti = p.int_wall, dw = p.door_w;
    const walls = [[0, 0, L, te], [0, W - te, L, W], [0, 0, te, W], [L - te, 0, L, W]]; // ring as 4 rects
    const rooms = lay.rooms.map(r => [r.x0, r.y0, r.x1, r.y1]); let gaps = [], extra = [];
    if (lay.corridor) { const [, ds, , cw] = lay.corridor; wallSegs(p, lay).forEach(([a, b]) => { if (Math.abs(a[1] - b[1]) < 1e-9) walls.push([Math.min(a[0], b[0]), a[1] - ti / 2, Math.max(a[0], b[0]), a[1] + ti / 2]); else walls.push([a[0] - ti / 2, Math.min(a[1], b[1]), a[0] + ti / 2, Math.max(a[1], b[1])]); });
      lay.rooms.forEach(r => { const dx = r.door === "center" ? (r.x0 + r.x1 - dw) / 2 : r.door === "end" ? r.x1 - dw - 0.15 : r.x0 + 0.15, yl = r.band === "S" ? ds : ds + cw; gaps.push([dx, yl - ti / 2, dx + dw, yl + ti / 2]); });
      extra.push([te, ds + ti / 2, L - te, ds + cw - ti / 2]); if (lay.stair) extra.push([L - p.stair_w + ti / 2, ds + cw + ti / 2, L - te, W - te]); }
    const A = r => (r[2] - r[0]) * (r[3] - r[1]), wallU = unionArea(walls), sum = wallU + rooms.concat(extra, gaps).reduce((s, r) => s + A(r), 0);
    const all = unionArea(walls.concat(rooms, extra, gaps));
    assert(Math.abs(all - L * W) < 1e-9, `case ${ci} f${f}: union ${all} != footprint ${L * W} (gap/hole in coverage)`);
    assert(Math.abs(sum - all) < 1e-9, `case ${ci} f${f}: pieces overlap or double count: sum ${sum} vs union ${all}`);
    const netSum = lay.rooms.reduce((s, r) => s + r.net, 0) + lay.netCorridor + lay.netStair; assert(Math.abs(netSum - (rooms.concat(extra).reduce((s, r) => s + A(r), 0))) < 1e-9, "net fields match rect areas"); checks += 4; }
});
function unionArea(rs) { const xs = [...new Set(rs.flatMap(r => [r[0], r[2]]))].sort((a, b) => a - b); let tot = 0; for (let i = 0; i + 1 < xs.length; i++) { const x0 = xs[i], x1 = xs[i + 1], iv = rs.filter(r => r[0] <= x0 + 1e-12 && r[2] >= x1 - 1e-12).map(r => [r[1], r[3]]).sort((a, b) => a[0] - b[0]); let cur = null, len = 0; iv.forEach(([a, b]) => { if (!cur) cur = [a, b]; else if (a <= cur[1]) cur[1] = Math.max(cur[1], b); else { len += cur[1] - cur[0]; cur = [a, b]; } }); if (cur) len += cur[1] - cur[0]; tot += len * (x1 - x0); } return tot; }
function wallSegs(p, lay) { // independent re-derivation of interior wall segments (doors excluded as gaps) from public layout data
  const segs = [], [, ds, L, cw] = lay.corridor, dw = p.door_w;
  [[ds, "S"], [ds + cw, "N"]].forEach(([yl, band]) => { const spans = lay.rooms.filter(r => r.band === band).map(r => { const dx = r.door === "center" ? (r.x0 + r.x1 - dw) / 2 : r.door === "end" ? r.x1 - dw - 0.15 : r.x0 + 0.15; return [dx, dx + dw]; }).sort((a, b) => a[0] - b[0]); let x = 0; spans.forEach(([a, b]) => { if (a > x) segs.push([[x, yl], [a, yl]]); x = b; }); if (x < L) segs.push([[x, yl], [L, yl]]); });
  lay.rooms.forEach(r => { if (r.x > 0.01) segs.push([[r.x, r.y], [r.x, r.y + r.h]]); }); if (lay.stair) segs.push([[lay.stair[0], lay.stair[1]], [lay.stair[0], lay.stair[1] + lay.stair[3]]]); return segs; }
const bad = [{ rooms: 1, floors: 2 }, { win_w: 6 }, { door_w: 3 }, { corridor: 0.3 }, { stair_w: 0.2 }, { aspect: 6, area: 40, rooms: 8 }, { door_h: 3.2 }, { sill: 2.5 }, { rooms: 6, ov: { "0-0": { weight: 0.02 } } }, { ext_wall: 2 }];
bad.forEach((c, i) => { const p = Object.assign({}, B.DEFAULT, c); const er = B.validate(p); assert(er.length > 0, `bad case ${i} not rejected: ${JSON.stringify(c)}`); assert.throws(() => B.generate(p)); checks += 2; });
cases.forEach(c => assert.strictEqual(B.validate(Object.assign({}, B.DEFAULT, c)).length, 0)); checks += cases.length;
console.log("CONSISTENCY OK", checks, "checks across", cases.length, "cases");
