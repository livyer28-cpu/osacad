// P3 tests: expected values computed by hand (see comments). Run: node test_snaps.js
const assert = require("assert"), C = require("./cadcore.js");
const near = (a, b, m) => assert(Math.abs(a - b) < 1e-9, (m || "") + " " + a + " vs " + b);
const at = (s, k, x, y) => { assert(s, "no snap for " + k); assert.strictEqual(s.k, k); near(s.p[0], x, k + " x"); near(s.p[1], y, k + " y"); };
const only = k => ({ types: [k] });
// perpendicular on a line: foot of (3,4) on y=0 is (3,0)
{ const d = new C.Doc(); d.line([0, 0], [10, 0]);
  at(C.snapExt(d, [3.05, 0.1], 0.3, { types: ["per"], from: [3, 4] }), "per", 3, 0);
  assert.strictEqual(C.snapExt(d, [8, 0.1], 0.3, { types: ["per"], from: [3, 4] }), null, "foot is far from the pick");
  assert.strictEqual(C.snapExt(d, [12, 0], 0.3, { types: ["per"], from: [12, 4] }), null, "foot outside the segment is refused");
  // nearest: (4,0.2) -> (4,0); but an endpoint in range wins over nearest
  at(C.snapExt(d, [4, 0.2], 0.5, only("nea")), "nea", 4, 0);
  at(C.snapExt(d, [10.1, 0.1], 0.5), "end", 10, 0);
  // extension beyond the end: pick (12,0.2) -> (12,0); before the start: (-3,0.1) -> (-3,0); inside the line is not an extension
  at(C.snapExt(d, [12, 0.2], 0.5, only("ext")), "ext", 12, 0);
  at(C.snapExt(d, [-3, 0.1], 0.5, only("ext")), "ext", -3, 0);
  assert.strictEqual(C.snapExt(d, [5, 0.1], 0.5, only("ext")), null); }
// circle r=3 at origin: quadrant (0,3); perpendicular from (6,0) -> (3,0) and (-3,0); tangent from (5,0): acos(3/5)=53.1301 deg -> (1.8, +-2.4)
{ const d = new C.Doc(); d.circle([0, 0], 3);
  at(C.snapExt(d, [0.1, 3.05], 0.3, only("qua")), "qua", 0, 3);
  at(C.snapExt(d, [3.05, 0.05], 0.3, { types: ["per"], from: [6, 0] }), "per", 3, 0);
  at(C.snapExt(d, [-3, 0.05], 0.3, { types: ["per"], from: [6, 0] }), "per", -3, 0);
  at(C.snapExt(d, [1.85, 2.45], 0.3, { types: ["tan"], from: [5, 0] }), "tan", 1.8, 2.4);
  at(C.snapExt(d, [1.85, -2.45], 0.3, { types: ["tan"], from: [5, 0] }), "tan", 1.8, -2.4);
  assert.strictEqual(C.snapExt(d, [1, 1], 0.3, { types: ["tan"], from: [2, 0] }), null, "no tangent from a point inside the circle");
  const n = C.snapExt(d, [2.1, 2.2], 0.5, only("nea")); assert(n); near(Math.hypot(n.p[0], n.p[1]), 3, "nea on circle"); near(n.p[0] * 2.2, n.p[1] * 2.1, "nea on the radial line"); }
// arc r=2, 0..90 deg: quadrants only at (2,0) and (0,2); (-2,0) is outside the arc; endpoints and midpoint (45 deg)
{ const d = new C.Doc(); d.arc([0, 0], 2, 0, 90);
  at(C.snapExt(d, [2.05, 0.05], 0.3, only("qua")), "qua", 2, 0);
  at(C.snapExt(d, [0.02, 2.05], 0.3, only("qua")), "qua", 0, 2);
  assert.strictEqual(C.snapExt(d, [-2, 0], 0.3, only("qua")), null);
  const m = Math.SQRT2; at(C.snapExt(d, [m + 0.05, m], 0.3, only("mid")), "mid", m, m);
  assert.strictEqual(C.snapExt(d, [-2, 0], 0.3, only("nea")), null, "nearest refuses points outside the arc range");
  // wrap-around arc 300..60 deg contains 0 deg
  const e = new C.Doc(); e.arc([0, 0], 2, 300, 60); at(C.snapExt(e, [2, 0.05], 0.3, only("qua")), "qua", 2, 0); assert.strictEqual(C.snapExt(e, [0, 2], 0.3, only("qua")), null); }
// intersection still found by snapExt: x-shaped lines cross at (5,0)
{ const d = new C.Doc(); d.line([0, -5], [10, 5]); d.line([0, 5], [10, -5]); at(C.snapExt(d, [5.1, 0.05], 0.3, only("int")), "int", 5, 0); }
// hidden layer geometry gives no snaps
{ const d = new C.Doc(); const id = d.line([0, 0], [10, 0]); d.layers[d.get(id).layer].off = true; assert.strictEqual(C.snapExt(d, [0, 0], 1), null); }
// ORTHO and polar lock: base (0,0). ortho (10,1) -> (10,0); (1,10) -> (0,10); (-10,-2) -> (-10,0). polar 45 at (10,9): angle 41.99 -> 45 deg, t = 19*sqrt(2)/2 -> (9.5,9.5). polar 15 at (10,1): 5.71 deg -> 0
{ const p = (a, b, o) => C.constrainAngle([0, 0], [a, b], o);
  let r = p(10, 1, { mode: "ortho" }); near(r[0], 10); near(r[1], 0, "o1");
  r = p(1, 10, { mode: "ortho" }); near(r[0], 0, "o2"); near(r[1], 10);
  r = p(-10, -2, { mode: "ortho" }); near(r[0], -10); near(r[1], 0, "o3");
  r = p(10, 9, { mode: "polar", inc: 45 }); near(r[0], 9.5); near(r[1], 9.5);
  r = p(10, 1, { mode: "polar", inc: 15 }); near(r[0], 10 * Math.cos(0) , "p15x"); near(r[1], 0, "p15y");
  r = C.constrainAngle([5, 5], [5, 5], { mode: "ortho" }); near(r[0], 5); near(r[1], 5); }
// property: a snap is never farther than the pick radius (fuzz 3000 picks over mixed geometry)
{ const d = new C.Doc(); d.line([0, 0], [10, 0]); d.line([0, 0], [0, 10]); d.circle([5, 5], 3); d.arc([2, 8], 2, 30, 200); d.pline([[1, 1], [8, 2], [9, 9]], false);
  let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648; let hits = 0;
  for (let i = 0; i < 3000; i++) { const pt = [rnd() * 14 - 2, rnd() * 14 - 2], tol = 0.05 + rnd() * 0.5, from = [rnd() * 14 - 2, rnd() * 14 - 2];
    const s = C.snapExt(d, pt, tol, { from }); if (s) { hits++; assert(Math.hypot(s.p[0] - pt[0], s.p[1] - pt[1]) <= tol + 1e-9, "snap outside the pick radius: " + s.k); } }
  assert(hits > 100, "fuzz produced too few snaps: " + hits); }
console.log("snaps ok");
