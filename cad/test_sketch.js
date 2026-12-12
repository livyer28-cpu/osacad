// Offline sketch-to-rooms: synthetic hand-drawn sketches (jittery lines, slight tilt, uneven light, paper noise). Hand-checked expectations.
const S = require("./sketch.js"); let f = 0; const ok = (m, c) => { if (!c) { f++; console.log("FAIL " + m); } else console.log("PASS " + m); };
let seed = 7; const rnd = () => (seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296;
function mk(W, H, lines, opt) { opt = opt || {}; const g = new Float64Array(W * H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[y * W + x] = 215 + 30 * (x / W) - 25 * (y / H) + (rnd() - 0.5) * 14;
  const ang = (opt.tilt || 0) * Math.PI / 180, cx = W / 2, cy = H / 2, tr = (x, y) => [cx + (x - cx) * Math.cos(ang) - (y - cy) * Math.sin(ang), cy + (x - cx) * Math.sin(ang) + (y - cy) * Math.cos(ang)];
  const seg = (a, b, c, d, th) => { const n = Math.ceil(Math.hypot(c - a, d - b)); let jx = 0, jy = 0; for (let i = 0; i <= n; i++) { jx += (rnd() - 0.5) * 0.9; jy += (rnd() - 0.5) * 0.9; jx = Math.max(-2.5, Math.min(2.5, jx)); jy = Math.max(-2.5, Math.min(2.5, jy)); const [px, py] = tr(a + (c - a) * i / n + jx, b + (d - b) * i / n + jy); for (let u = -th; u <= th; u++) for (let v = -th; v <= th; v++) { const X = Math.round(px + u), Y = Math.round(py + v); if (X >= 0 && Y >= 0 && X < W && Y < H) g[Y * W + X] = 60 + rnd() * 25; } } };
  lines.forEach(l => seg(l[0], l[1], l[2], l[3], opt.th || 2)); const o = new Uint8Array(W * H); for (let i = 0; i < o.length; i++) o[i] = Math.max(0, Math.min(255, g[i])); return o; }
// 3 x 2 grid of rooms inside a 520 x 380 outline starting at (40,40). Columns at x = 40, 213, 387, 560(=40+520); rows at y = 40, 230, 420(=40+380).
const X = [40, 213, 387, 560], Y = [40, 230, 420], W = 600, H = 460, lines = [];
X.forEach(x => lines.push([x, Y[0], x, Y[2]])); Y.forEach(y => lines.push([X[0], y, X[3], y]));
for (const tilt of [0, 2.5]) { const g = mk(W, H, lines, { tilt }); const r = S.rooms(g, W, H);
  ok(`tilt ${tilt}: 6 enclosed rooms found (got ${r.rooms.length})`, r.rooms.length === 6);
  const t = S.fit(r, 12, 9); ok(`tilt ${tilt}: fitted to 12 x 9 m, 6 rooms`, t.rooms.length === 6);
  const area = t.rooms.reduce((s, q) => s + q.w * q.h, 0); ok(`tilt ${tilt}: total area within 4% of 108 m2 (got ${area.toFixed(1)})`, Math.abs(area - 108) / 108 < 0.04);
  const ws = t.rooms.map(q => q.w).sort((a, b) => a - b); ok(`tilt ${tilt}: widths about 4 m (got ${ws.join(",")})`, ws.every(v => Math.abs(v - 4) < 0.45));
  const hs = t.rooms.map(q => q.h).sort((a, b) => a - b); ok(`tilt ${tilt}: depths about 4.5 m (got ${hs.join(",")})`, hs.every(v => Math.abs(v - 4.5) < 0.5));
  let ov = 0; for (let i = 0; i < t.rooms.length; i++) for (let j = i + 1; j < t.rooms.length; j++) { const a = t.rooms[i], b = t.rooms[j]; if (Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x) > 0.06 && Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y) > 0.06) ov++; }
  ok(`tilt ${tilt}: no overlapping rooms after snapping`, ov === 0);
  console.log("xedges", [...new Set(t.rooms.flatMap(q => [q.x, Math.round((q.x + q.w) * 20) / 20]))].sort((a,b)=>a-b).join(","));
  ok(`tilt ${tilt}: shared edges snap to the same value (distinct x edges = 4)`, new Set(t.rooms.flatMap(q => [q.x, Math.round((q.x + q.w) * 20) / 20])).size === 4); }
// a door gap smaller than the closing radius still gives 2 rooms; a big gap merges them (documented limit)
{ const l2 = [[40, 40, 560, 40], [560, 40, 560, 420], [560, 420, 40, 420], [40, 420, 40, 40], [300, 40, 300, 200], [300, 215, 300, 420]]; const r = S.rooms(mk(W, H, l2), W, H); ok("a 15 px door gap in the partition: still 2 rooms (got " + r.rooms.length + ")", r.rooms.length === 2);
  const l3 = [[40, 40, 560, 40], [560, 40, 560, 420], [560, 420, 40, 420], [40, 420, 40, 40], [300, 40, 300, 100], [300, 280, 300, 420]]; const r3 = S.rooms(mk(W, H, l3), W, H); ok("a 180 px opening: rooms merge into 1 (documented limit; got " + r3.rooms.length + ")", r3.rooms.length === 1); }
// an L-shaped region is flagged approximate
{ const l4 = [[40, 40, 560, 40], [560, 40, 560, 200], [560, 200, 300, 200], [300, 200, 300, 420], [300, 420, 40, 420], [40, 420, 40, 40]]; const r = S.rooms(mk(W, H, l4), W, H); const t = S.fit(r, 12, 9); ok("L-shape: 1 room, flagged approximate (got " + r.rooms.length + ", approx " + (t.rooms[0] && t.rooms[0].approx) + ")", r.rooms.length === 1 && t.rooms[0].approx === true); }
// blank page: nothing found
{ const r = S.rooms(mk(W, H, []), W, H); ok("blank paper: 0 rooms", r.rooms.length === 0); }
process.exit(f ? 1 : 0);
