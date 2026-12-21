/* OFFSET geometry tests: Doc.offsetAt / Doc.offset / GM.offset, run on the verbatim extract (offsetat-*.js) through its OffsetHost adapter.
   node offsetat_test.js [path-to-extract.js]     (default: ./offsetat-patched.js)
   Every expected value is worked out here from the geometry, not read back from the code under test.
   What this covers: LINE, LWPOLYLINE (straight, bulged, open, closed, either direction), ARC, CIRCLE - the result, the distance, the side - and the refusals.
   What it does NOT cover: 3D, ELLIPSE/SPLINE (refused by design), self-intersecting polylines, and the app's wiring (the host in the app is not this adapter). */
'use strict';
const path = require('path');
const M = require(path.resolve(process.argv[2] || path.join(__dirname, 'offsetat-patched.js')));
let pass = 0, fail = 0; const sec = {};
const ok = (s, name, c, got) => { sec[s] = sec[s] || { p: 0, f: 0 }; if (c) { pass++; sec[s].p++; } else { fail++; sec[s].f++; console.log('FAIL [' + s + '] ' + name + (got !== undefined ? '  got: ' + String(got).slice(0, 160) : '')); } };
const near = (a, b, t) => Math.abs(a - b) <= (t || 1e-9);
const pnear = (p, q, t) => p && q && near(p[0], q[0], t) && near(p[1], q[1], t);
const J = JSON.stringify;
const run = (ent, d, pt) => { const h = new M.OffsetHost([Object.assign({ id: 'src' }, JSON.parse(J(ent)))]); const before = J(h.get('src')); try { const id = h.offsetAt('src', d, pt); return { h, e: h.get(id), n: h.ents.length, untouched: J(h.get('src')) === before }; } catch (x) { return { err: x.message, n: h.ents.length, untouched: J(h.get('src')) === before }; } };
const cross = (a, b, p) => (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]);
const area = (pts) => { let s = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; s += p[0] * q[1] - q[0] * p[1]; } return s / 2; };
const NOSIDE = /no side|فلا جهة لها/;

/* ---------------- LINE ---------------- */
{ const S = 'LINE'; let r;
  r = run({ t: 'LINE', a: [0, 0], b: [10, 0] }, 2, [5, 7]); ok(S, 'pick above: line moves to y=+2, same length and direction', !r.err && pnear(r.e.a, [0, 2]) && pnear(r.e.b, [10, 2]), J(r));
  ok(S, 'the source is untouched and exactly one entity was added', r.untouched && r.n === 2);
  r = run({ t: 'LINE', a: [0, 0], b: [10, 0] }, 2, [5, -7]); ok(S, 'pick below: y=-2', !r.err && pnear(r.e.a, [0, -2]) && pnear(r.e.b, [10, -2]), J(r));
  // slanted: normal worked out by hand: direction (4,3)/5, left normal (-3,4)/5; d=5 -> shift (-3,4) on the left, (3,-4) on the right
  r = run({ t: 'LINE', a: [0, 0], b: [4, 3] }, 5, [-1, 5]); ok(S, 'slanted, pick on the left: shift (-3,4)', !r.err && pnear(r.e.a, [-3, 4]) && pnear(r.e.b, [1, 7]), J(r));
  r = run({ t: 'LINE', a: [0, 0], b: [4, 3] }, 5, [4, -1]); ok(S, 'slanted, pick on the right: shift (3,-4)', !r.err && pnear(r.e.a, [3, -4]) && pnear(r.e.b, [7, -1]), J(r));
  // the side is the pick side whichever way the line was drawn: distance d from the source and on the same side as the pick
  for (const [a, b, pt] of [[[0, 0], [10, 0], [5, 3]], [[10, 0], [0, 0], [5, 3]], [[2, 2], [-6, 9], [10, 10]], [[-6, 9], [2, 2], [10, 10]], [[0, 0], [0, 8], [-1, 4]], [[0, 8], [0, 0], [-1, 4]]]) {
    r = run({ t: 'LINE', a, b }, 1.5, pt); const L = Math.hypot(b[0] - a[0], b[1] - a[1]);
    const dd = r.err ? NaN : Math.abs(cross(a, b, r.e.a)) / L, sameSide = r.err ? false : Math.sign(cross(a, b, r.e.a)) === Math.sign(cross(a, b, pt));
    ok(S, 'drawn ' + J(a) + '->' + J(b) + ', pick ' + J(pt) + ': distance 1.5 and on the pick side', !r.err && near(dd, 1.5, 1e-9) && sameSide, J(r.e || r.err)); }
  r = run({ t: 'LINE', a: [0, 0], b: [10, 0], layer: 'WALLS', col: 3, lt: 'DASHED' }, 1, [5, 1]); ok(S, 'layer, colour and linetype are carried to the copy', !r.err && r.e.layer === 'WALLS' && r.e.col === 3 && r.e.lt === 'DASHED', J(r.e));
  // a point on the line has no side - it used to be given the left side without a word
  r = run({ t: 'LINE', a: [0, 0], b: [10, 0] }, 2, [5, 0]); ok(S, 'pick ON the line is refused (no side), nothing added', NOSIDE.test(r.err || '') && r.n === 1, J(r));
  r = run({ t: 'LINE', a: [0, 0], b: [10, 0] }, 2, [15, 0]); ok(S, 'pick on the line\'s extension has no side either: refused', NOSIDE.test(r.err || ''), J(r));
  r = run({ t: 'LINE', a: [0, 0], b: [10, 0] }, 2, [5, 1e-12]); ok(S, 'pick 1e-12 off the line is still "on" it: refused', NOSIDE.test(r.err || ''), J(r));
  r = run({ t: 'LINE', a: [0, 0], b: [10, 0] }, 2, [5, 1e-6]); ok(S, 'pick 1e-6 off the line has a clear side: +y', !r.err && near(r.e.a[1], 2), J(r));
  r = run({ t: 'LINE', a: [0, 0], b: [10, 0] }, 0, [5, 3]); ok(S, 'distance 0 is refused, nothing added', !!r.err && r.n === 1, J(r));
  r = run({ t: 'LINE', a: [0, 0], b: [10, 0] }, -2, [5, 3]); ok(S, 'a negative distance means its absolute value here (the LISP command refuses it before it gets this far)', !r.err && near(r.e.a[1], 2), J(r));
  r = run({ t: 'LINE', a: [0, 0], b: [10, 0] }, NaN, [5, 3]); ok(S, 'distance NaN refused', !!r.err, J(r));
  r = run({ t: 'LINE', a: [0, 0], b: [0, 0] }, 1, [5, 3]); ok(S, 'a zero-length line is refused', !!r.err, J(r));
  r = run({ t: 'LINE', a: [0, 0], b: [10, 0] }, 1e6, [5, 3]); ok(S, 'a very large distance is fine for a line: y=1e6', !r.err && near(r.e.a[1], 1e6, 1e-6), J(r));
}
/* ---------------- CIRCLE ---------------- */
{ const S = 'CIRCLE'; let r; const c = { t: 'CIRCLE', c: [1, 2], r: 5 };
  r = run(c, 2, [10, 2]); ok(S, 'pick outside, d=2: r=7, same centre', !r.err && near(r.e.r, 7) && pnear(r.e.c, [1, 2]), J(r.e || r.err));
  r = run(c, 2, [1, 3]); ok(S, 'pick inside, d=2: r=3', !r.err && near(r.e.r, 3), J(r.e || r.err));
  r = run(c, 100, [20, 20]); ok(S, 'outside with a large distance: r=105', !r.err && near(r.e.r, 105), J(r.e || r.err));
  r = run(c, 5, [1, 3]); ok(S, 'inward by exactly r: radius 0 is refused', !!r.err && r.n === 1, J(r));
  r = run(c, 6, [1, 3]); ok(S, 'inward by more than r (radius -1) is refused', !!r.err && r.n === 1, J(r));
  r = run(c, 4.9999, [1, 3]); ok(S, 'inward by 4.9999: r=0.0001 is a valid circle', !r.err && near(r.e.r, 0.0001, 1e-9), J(r.e || r.err));
  r = run(c, 0, [10, 2]); ok(S, 'distance 0 refused', !!r.err, J(r));
  r = run(c, 2, [6, 2]); ok(S, 'pick ON the circle has no side: refused', NOSIDE.test(r.err || ''), J(r));
  r = run(c, 2, [1, 2]); ok(S, 'pick at the centre is inside: r=3', !r.err && near(r.e.r, 3), J(r.e || r.err));
  r = run({ t: 'CIRCLE', c: [0, 0], r: 5, layer: 'L1', col: 2 }, 1, [9, 0]); ok(S, 'props carried', !r.err && r.e.layer === 'L1' && r.e.col === 2, J(r.e));
}
/* ---------------- ARC ---------------- */
{ const S = 'ARC'; let r; const a = { t: 'ARC', c: [0, 0], r: 5, a0: 0, a1: 90 };
  r = run(a, 1, [10, 10]); ok(S, 'pick outside: r=6, angles unchanged (0..90)', !r.err && near(r.e.r, 6) && near(r.e.a0, 0) && near(r.e.a1, 90) && pnear(r.e.c, [0, 0]), J(r.e || r.err));
  r = run(a, 1, [1, 1]); ok(S, 'pick inside: r=4, angles unchanged', !r.err && near(r.e.r, 4) && near(r.e.a0, 0) && near(r.e.a1, 90), J(r.e || r.err));
  r = run(a, 1, [-10, 0]); ok(S, 'pick outside but beside the arc\'s span (angle 180): the side is still decided by the radius -> r=6', !r.err && near(r.e.r, 6), J(r.e || r.err));
  r = run(a, 1, [-5, 0]); ok(S, 'pick on the arc\'s circle (outside its span): no side, refused', NOSIDE.test(r.err || ''), J(r));
  r = run(a, 5, [1, 1]); ok(S, 'inward by r refused', !!r.err, J(r));
  r = run({ t: 'ARC', c: [3, 4], r: 2, a0: 270, a1: 90 }, 1, [3, 4]); ok(S, 'an arc that crosses 0 degrees (270..90): inside pick -> r=1, angles kept', !r.err && near(r.e.r, 1) && near(r.e.a0, 270) && near(r.e.a1, 90), J(r.e || r.err));
}
/* ---------------- LWPOLYLINE ---------------- */
{ const S = 'PLINE'; let r; const rectCCW = { t: 'PLINE', pts: [[0, 0], [10, 0], [10, 5], [0, 5]], closed: true, bul: [0, 0, 0, 0] };
  const rectCW = { t: 'PLINE', pts: [[0, 0], [0, 5], [10, 5], [10, 0]], closed: true, bul: [0, 0, 0, 0] };
  const sameSet = (pts, want) => pts.length === want.length && want.every(w => pts.some(p => pnear(p, w, 1e-9)));
  r = run(rectCCW, 1, [5, 1]); ok(S, 'closed rectangle CCW, pick inside, d=1: (1,1) (9,1) (9,4) (1,4), area 24', !r.err && r.e.closed && sameSet(r.e.pts, [[1, 1], [9, 1], [9, 4], [1, 4]]) && near(Math.abs(area(r.e.pts)), 24), J(r.e || r.err));
  r = run(rectCCW, 1, [-3, -3]); ok(S, 'closed rectangle CCW, pick outside, d=1: (-1,-1) (11,-1) (11,6) (-1,6), area 84', !r.err && sameSet(r.e.pts, [[-1, -1], [11, -1], [11, 6], [-1, 6]]) && near(Math.abs(area(r.e.pts)), 84), J(r.e || r.err));
  r = run(rectCW, 1, [5, 1]); ok(S, 'same rectangle drawn CW, pick inside: the same inner rectangle (the pick decides, not the drawing direction)', !r.err && sameSet(r.e.pts, [[1, 1], [9, 1], [9, 4], [1, 4]]), J(r.e || r.err));
  r = run(rectCW, 1, [-3, -3]); ok(S, 'same rectangle drawn CW, pick outside: the same outer rectangle', !r.err && sameSet(r.e.pts, [[-1, -1], [11, -1], [11, 6], [-1, 6]]), J(r.e || r.err));
  r = run(rectCCW, 2.4, [5, 1]); ok(S, 'd=2.4 (just under half the height): 5.2 x 0.2 rectangle', !r.err && near(Math.abs(area(r.e.pts)), 5.2 * 0.2, 1e-9), J(r.e || r.err));
  for (const d of [2.5, 3, 6]) { r = run(rectCCW, d, [5, 1]); ok(S, 'd=' + d + ' collapses the rectangle: refused, nothing added (it used to return a flat or inverted rectangle)', !!r.err && r.n === 1, J(r.e || r.err)); }
  r = run(rectCCW, 1, [5, 0]); ok(S, 'pick ON a side of the polyline: no side, refused', NOSIDE.test(r.err || ''), J(r));
  r = run(rectCCW, 1, [10, 5]); ok(S, 'pick ON a vertex: refused', NOSIDE.test(r.err || ''), J(r));
  const L = { t: 'PLINE', pts: [[0, 0], [10, 0], [10, 10]], closed: false, bul: [0, 0, 0] };
  r = run(L, 2, [5, 1]); ok(S, 'open L-shape, pick on the left of the first side, d=2: (0,2) (8,2) (8,10)', !r.err && !r.e.closed && pnear(r.e.pts[0], [0, 2]) && pnear(r.e.pts[1], [8, 2]) && pnear(r.e.pts[2], [8, 10]), J(r.e || r.err));
  r = run(L, 2, [5, -1]); ok(S, 'open L-shape, pick on the right: (0,-2) (12,-2) (12,10)', !r.err && pnear(r.e.pts[0], [0, -2]) && pnear(r.e.pts[1], [12, -2]) && pnear(r.e.pts[2], [12, 10]), J(r.e || r.err));
  r = run(L, 12, [5, 1]); ok(S, 'open L-shape, d=12 inward turns the sides round: refused', !!r.err && r.n === 1, J(r.e || r.err));
  // bulged: a semicircle (0,0)->(10,0), bulge 1 = 180 degrees, counter-clockwise, centre (5,0), r=5, passing through (5,-5)
  const semi = { t: 'PLINE', pts: [[0, 0], [10, 0]], closed: false, bul: [1, 0] };
  r = run(semi, 1, [5, -2]); ok(S, 'semicircle, pick inside the circle: r=4 -> end points (1,0) (9,0), bulge still 1', !r.err && pnear(r.e.pts[0], [1, 0]) && pnear(r.e.pts[1], [9, 0]) && near(r.e.bul[0], 1, 1e-9), J(r.e || r.err));
  r = run(semi, 1, [5, -8]); ok(S, 'semicircle, pick outside the circle: r=6 -> (-1,0) (11,0), bulge 1', !r.err && pnear(r.e.pts[0], [-1, 0]) && pnear(r.e.pts[1], [11, 0]) && near(r.e.bul[0], 1, 1e-9), J(r.e || r.err));
  // a pick between the arc and the chord the arc is drawn with: 266.25 degrees is the middle of a 7.5-degree chord; 0.004 inside the circle
  { const th = 266.25 * Math.PI / 180, pt = [5 + 4.996 * Math.cos(th), 4.996 * Math.sin(th)];
    r = run(semi, 1, pt); ok(S, 'semicircle, pick 0.004 inside the circle but outside the chord it is drawn with: still inside (r=4); it was read as outside', !r.err && pnear(r.e.pts[0], [1, 0]) && pnear(r.e.pts[1], [9, 0]), J(r.e || r.err)); }
  r = run(semi, 1, [5, -5]); ok(S, 'semicircle, pick ON the arc: refused', NOSIDE.test(r.err || ''), J(r));
  r = run(semi, 5, [5, -2]); ok(S, 'semicircle inward by r: refused', !!r.err, J(r));
  r = run(semi, 6, [5, -2]); ok(S, 'semicircle inward by more than r: refused', !!r.err, J(r));
  // the geomod "circle made of four 90-degree arcs" case: area pi*50 -> inward 1 -> pi*(r-1)^2 with r = 5*sqrt(2)
  const b = Math.tan(Math.PI / 8), R = 10 * (1 + b * b) / (4 * b), circ = { t: 'PLINE', pts: [[0, 0], [10, 0], [10, 10], [0, 10]], closed: true, bul: [b, b, b, b] };
  r = run(circ, 1, [5, 5]); const R1 = R - 1; ok(S, 'closed 4-arc "circle" (r=' + R.toFixed(4) + '), pick at the centre, d=1: vertices at radius r-1 from (5,5)', !r.err && r.e.pts.every(p => near(Math.hypot(p[0] - 5, p[1] - 5), R1, 1e-9)) && r.e.bul.every(x => near(x, b, 1e-9)), J(r.e || r.err));
  r = run(circ, 1, [20, 20]); ok(S, 'same, pick outside, d=1: vertices at radius r+1', !r.err && r.e.pts.every(p => near(Math.hypot(p[0] - 5, p[1] - 5), R + 1, 1e-9)), J(r.e || r.err));
  r = run(circ, 20, [5, 5]); ok(S, 'same, inward by more than r: refused', !!r.err, J(r.e || r.err));
  r = run({ t: 'PLINE', pts: [[0, 0], [10, 0], [10, 10]], closed: false, bul: [0, 0, 0], layer: 'P', col: 5 }, 1, [5, 1]); ok(S, 'props carried to the copy', !r.err && r.e.layer === 'P' && r.e.col === 5, J(r.e));
  r = run({ t: 'PLINE', pts: [[0, 0], [10, 0]], closed: false, bul: [0, 0] }, 1, [5, 3]); ok(S, 'a one-segment polyline works like a line: y=+1', !r.err && pnear(r.e.pts[0], [0, 1]) && pnear(r.e.pts[1], [10, 1]), J(r.e || r.err));
}
/* ---------------- everything else ---------------- */
{ const S = 'other'; let r;
  r = run({ t: 'TEXT', p: [0, 0], h: 2, s: 'x' }, 1, [1, 1]); ok(S, 'TEXT is refused by name', /OFFSET supports/.test(r.err || ''), J(r));
  r = run({ t: 'INSERT', name: 'B1', p: [0, 0] }, 1, [1, 1]); ok(S, 'INSERT is refused by name', /OFFSET supports/.test(r.err || ''), J(r));
  const h = new M.OffsetHost([]); let msg = ''; try { h.offsetAt('nope', 1, [0, 0]); } catch (e) { msg = e.message; } ok(S, 'an unknown entity id is refused', /not found/.test(msg), msg);
  const o = console.log; const out = []; console.log = x => out.push(x); const code = M.GM.selftest(); console.log = o; ok(S, 'geomod\'s own selftest still passes (' + (out.slice(-1)[0] || '').trim() + ')', code === 0, out.slice(-3).join(' | '));
}
console.log(); Object.keys(sec).forEach(k => console.log(k + ': ' + sec[k].p + ' pass, ' + sec[k].f + ' fail'));
console.log('\nRESULT pass=' + pass + ' fail=' + fail); process.exit(fail ? 1 : 0);
