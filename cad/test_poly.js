// Polygon rooms: area from the outline, not the bounding box. Hand calculations on the right of each case.
const P = require("./poly.js");
let fail = 0;
const eq = (name, got, want, tol) => { const ok = Math.abs(got - want) <= (tol || 0.005); if (!ok) fail++; console.log((ok ? "ok   " : "FAIL ") + name + ": " + got + " (hand calc " + want + ")"); };

// rectangle 6 x 4 = 24
eq("rect area", P.area(P.rect(0, 0, 6, 4)), 24);
// L: 6 x 6 square with a 3 x 3 corner removed = 36 - 9 = 27
const L = [[0, 0], [6, 0], [6, 3], [3, 3], [3, 6], [0, 6]];
eq("L area", P.area(L), 27);
eq("L bbox area is not the answer", P.bbox(L).w * P.bbox(L).h, 36);
// U: 9 x 6 with a 3 x 4 notch cut from the top middle = 54 - 12 = 42
const U = [[0, 0], [9, 0], [9, 6], [6, 6], [6, 2], [3, 2], [3, 6], [0, 6]];
eq("U area", P.area(U), 42);
eq("U sides", U.length, 8);
// five-sided: 8 x 6 rectangle plus a triangle 8 wide, 4 high = 48 + 16 = 64
const P5 = [[0, 0], [8, 0], [8, 6], [4, 10], [0, 6]];
eq("pentagon area", P.area(P5), 64);
eq("pentagon sides", P5.length, 5);
// inside test follows the shape, not the box
eq("U: inside the left arm", P.inside(U, 1, 3) ? 1 : 0, 1);
eq("U: inside the notch is outside", P.inside(U, 4.5, 4) ? 1 : 0, 0);
eq("U: inside below the notch", P.inside(U, 4.5, 1) ? 1 : 0, 1);
eq("L: the missing corner is outside", P.inside(L, 4.5, 4.5) ? 1 : 0, 0);
eq("L: the kept part is inside", P.inside(L, 1, 5) ? 1 : 0, 1);
// centroid stays inside an L (a bbox centre would fall in the missing corner)
{ const c = P.centroid(L); eq("L centroid x", c[0], 2.5, 0.02); eq("L centroid y", c[1], 2.5, 0.02); eq("L centroid is inside", P.inside(L, c[0], c[1]) ? 1 : 0, 1); }
// contour of a labelled region: a 3 x 3 block in a 10 x 10 grid = 3 x 3 = 9
{ const w = 10, h = 10, lab = new Int32Array(w * h);
  for (let y = 2; y < 5; y++) for (let x = 3; x < 6; x++) lab[y * w + x] = 1;
  const c = P.contour(lab, w, h, 1, 0.6);
  eq("contour sides", c.length, 4);
  eq("contour area", P.area(c), 9);
  const b = P.bbox(c); eq("contour bbox w", b.w, 3); eq("contour bbox h", b.h, 3); }
// contour of an L-shaped region: 6x6 minus 3x3 = 27
{ const w = 12, h = 12, lab = new Int32Array(w * h);
  for (let y = 1; y < 7; y++) for (let x = 1; x < 7; x++) { if (x >= 4 && y >= 4) continue; lab[y * w + x] = 2; }
  const c = P.contour(lab, w, h, 2, 0.6);
  eq("L contour area", P.area(c), 27);
  eq("L contour sides", c.length, 6); }
// scale keeps the shape: an L doubled in both axes is four times the area
{ const s = P.scale(L, 2, 2, 0, 0); eq("L scaled area", P.area(s), 108); }
// ---- walls of a polygon room, and what the generator needs to place openings on them ----
{ const e = P.edges(L);
  eq("an L room has 6 walls", e.length, 6);
  eq("first wall of the L is 6 long", P.edgeLen(e[0]), 6);
  eq("the L's short wall is 3", P.edgeLen(e[1]), 3); }
// two rooms side by side sharing a 4 m wall: the shared part is found, and only that part
{ const a = P.rect(0, 0, 6, 4), b = P.rect(6, 0, 6, 4);
  const sh = P.shared(a, b);
  eq("one shared wall between two rooms", sh.length, 1);
  eq("the shared wall is the whole 4 m side", sh[0].len, 4); }
// a wall that only overlaps for part of its length: 6 m room against a 2 m room = 2 m shared
{ const a = P.rect(0, 0, 6, 4), b = P.rect(6, 0, 3, 2);
  const sh = P.shared(a, b);
  eq("partial overlap is one shared wall", sh.length, 1);
  eq("only the overlapping 2 m counts", sh[0].len, 2); }
// rooms that only touch at a corner share no wall
{ const a = P.rect(0, 0, 3, 3), b = P.rect(3, 3, 3, 3);
  eq("a corner touch is not a shared wall", P.shared(a, b).length, 0); }
// the plot boundary: a room in the south-west corner of a 10 x 8 plot has two exterior walls
{ const r = P.rect(0, 0, 4, 3), bd = P.onBoundary(r, 10, 8);
  eq("two walls on the plot edge", bd.filter(x => x.side).length, 2);
  eq("the south wall is recognised", bd.filter(x => x.side === "S").length, 1);
  eq("the west wall is recognised", bd.filter(x => x.side === "W").length, 1); }
// an L room touching the plot edge along its notch: the boundary follows the outline, not the box
{ const room = [[0, 0], [6, 0], [6, 3], [3, 3], [3, 6], [0, 6]], bd = P.onBoundary(room, 6, 6);
  /* the L sits in a 6x6 plot: its south, east, north and west walls each lie on one edge of the plot, the two notch walls do not */
  eq("the L has four walls on the plot edge", bd.filter(x => x.side).length, 4); }
// a door centre 1 m along a 4 m wall
{ const e = [[2, 0], [2, 4]];
  const q = P.along(e, 1);
  eq("1 m along a vertical wall: x", q[0], 2);
  eq("1 m along a vertical wall: y", q[1], 1); }
// ---- walls with the openings taken out, and the same wall reported twice built once ----
// a 6 m wall with a 0.9 m door starting 2 m along it leaves 2 m and 3.1 m
{ const e = [[0, 0], [6, 0]], segs = P.wallSegs(e, [{ at: 2, len: 0.9 }]);
  eq("a door splits the wall into two pieces", segs.length, 2);
  eq("the piece before the door", segs[0].len, 2);
  eq("the piece after the door", segs[1].len, 3.1);
  eq("the pieces add up to the wall less the door", segs[0].len + segs[1].len, 6 - 0.9); }
// a door flush with the end of the wall leaves one piece, not an empty one
{ const e = [[0, 0], [4, 0]], segs = P.wallSegs(e, [{ at: 0, len: 0.9 }]);
  eq("a door at the wall's end leaves one piece", segs.length, 1);
  eq("that piece is the rest of the wall", segs[0].len, 3.1); }
// the same 4 m wall reported by both rooms becomes one wall, not two
{ const w1 = { a: [6, 0], b: [6, 4], len: 4 }, w2 = { a: [6, 4], b: [6, 0], len: 4 };
  const m = P.mergeEdges([w1, w2]);
  eq("a shared wall is built once", m.length, 1);
  eq("and keeps its length", m[0].len, 4); }
// two rooms in a row on the same line: the walls join into one run
{ const m = P.mergeEdges([{ a: [0, 0], b: [3, 0], len: 3 }, { a: [3, 0], b: [7, 0], len: 4 }]);
  eq("touching walls on one line join", m.length, 1);
  eq("the run is the sum", m[0].len, 7); }
// parallel walls on different lines stay separate
{ const m = P.mergeEdges([{ a: [0, 0], b: [4, 0], len: 4 }, { a: [0, 1], b: [4, 1], len: 4 }]);
  eq("walls on different lines stay separate", m.length, 2); }
console.log(fail ? "POLY: " + fail + " FAILED" : "POLY: all checks passed");
process.exit(fail ? 1 : 0);
