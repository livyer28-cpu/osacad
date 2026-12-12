const G = require("./gridvol.js"); let pass = 0, fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? pass++ : fail++; };
const near = (a, b, e) => Math.abs(a - b) <= (e || 1e-9);
// flat ground 2 m above the level: 10 x 10 m cell = 200 m3 cut
let r = G.derive({ dx: 10, dy: 10, level: 100, rows: [[102, 102], [102, 102]] }); ok(r.out && near(r.out.cut, 200) && near(r.out.fill, 0) && near(r.out.net, 200) && near(r.out.area, 100), "flat 2 m high over 100 m2 = 200 m3 cut");
r = G.derive({ dx: 5, dy: 4, level: 100, rows: [[99, 99, 99], [99, 99, 99]] }); ok(near(r.out.fill, 1 * 5 * 4 * 2) && near(r.out.cut, 0) && r.out.cells === 2, "flat 1 m low over 40 m2 = 40 m3 fill, 2 cells");
// planar slope from -1 to +1 across a 10 m cell (x direction): half the area cut and half fill, 100 m2 x 0.5 m mean depth x 0.5 = 25 m3 each
r = G.derive({ dx: 10, dy: 10, level: 0, rows: [[-1, 1], [-1, 1]] }); ok(near(r.out.cut, 25, 1e-9) && near(r.out.fill, 25, 1e-9) && near(r.out.net, 0, 1e-9), "plane -1..+1: cut 25, fill 25, net 0: " + JSON.stringify([r.out.cut, r.out.fill]));
// independent numeric integration over the same triangulated surface
function numeric(s, N) { let cut = 0, fill = 0; const R = s.rows.length, C = s.rows[0].length;
  for (let i = 0; i < R - 1; i++) for (let j = 0; j < C - 1; j++) { const h = (u, v) => { // u along columns, v along rows in [0,1]; diagonal (0,0)-(1,1)
      const z00 = s.rows[i][j], z01 = s.rows[i][j + 1], z10 = s.rows[i + 1][j], z11 = s.rows[i + 1][j + 1];
      return (u >= v ? z00 + (z01 - z00) * u + (z11 - z01) * v : z00 + (z11 - z10) * u + (z10 - z00) * v) - s.level; };
    const dA = s.dx * s.dy / (N * N); for (let a = 0; a < N; a++) for (let b = 0; b < N; b++) { const d = h((a + 0.5) / N, (b + 0.5) / N); if (d > 0) cut += d * dA; else fill -= d * dA; } }
  return { cut, fill }; }
let bad = 0, worst = 0; for (let t = 0; t < 60; t++) { const R = 2 + Math.floor(Math.random() * 3), C = 2 + Math.floor(Math.random() * 3), s = { dx: 1 + Math.random() * 9, dy: 1 + Math.random() * 9, level: 0, rows: Array.from({ length: R }, () => Array.from({ length: C }, () => Math.round((Math.random() * 6 - 3) * 100) / 100)) };
  const q = G.derive(s).out, n = numeric(s, 400), e = Math.max(Math.abs(q.cut - n.cut), Math.abs(q.fill - n.fill)); worst = Math.max(worst, e / (s.dx * s.dy * (R - 1) * (C - 1))); if (e > 0.01 * (R - 1) * (C - 1) * s.dx * s.dy * 0.2 + 0.05) bad++; }
ok(bad === 0, "60 random mixed-sign grids match numeric integration of the same surface (mismatches " + bad + ", worst per-m2 error " + worst.toExponential(2) + ")");
// zero heights and exact-level cases do not blow up
r = G.derive({ dx: 1, dy: 1, level: 5, rows: [[5, 5], [5, 5]] }); ok(r.out && r.out.cut === 0 && r.out.fill === 0, "ground exactly at the level: 0 and 0");
r = G.derive({ dx: 1, dy: 1, level: 5, rows: [[5, 6], [5, 5]] }); ok(r.out && r.out.cut > 0 && r.out.fill === 0, "vertex on the level, others not below: only cut");
for (const [m, s] of [["no rows", { dx: 1, dy: 1, level: 0, rows: [] }], ["1 row", { dx: 1, dy: 1, level: 0, rows: [[1, 2]] }], ["ragged", { dx: 1, dy: 1, level: 0, rows: [[1, 2], [1]] }], ["NaN", { dx: 1, dy: 1, level: 0, rows: [[1, NaN], [1, 2]] }], ["dx 0", { dx: 0, dy: 1, level: 0, rows: [[1, 2], [1, 2]] }], ["no level", { dx: 1, dy: 1, rows: [[1, 2], [1, 2]] }], ["null", null]]) { const q = G.derive(s); ok(q.out === null && q.errors.length > 0, "refused: " + m); }
const p = G.parseRows("1, 2, 3\n\n4 5 6\nx,1\n1,,2"); ok(p.rows.length === 2 && p.errors.length === 2, "parseRows: 2 rows, 2 errors");
console.log(fail ? "FAILED " + fail : "ALL PASS " + pass); process.exit(fail ? 1 : 0);
