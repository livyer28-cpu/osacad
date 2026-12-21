// 0.31.189: the geometry engine (geomod.js) is merged into the Doc. These checks prove the merge adds
// what the old code could not do (trim and extend an ARC, trim at an ARC boundary, fillet line-arc,
// offset a polyline that carries arcs) and that the one known gap stays a clean refusal.
const C = require("./cadcore.js");
let f = 0; const ok = (c, m) => { if (!c) { f++; console.log("FAIL", m); } else console.log("PASS", m); };
const near = (a, b, t = 1e-6) => Math.abs(a - b) < t;
const deg = r => r * 180 / Math.PI;

{ // trim a LINE at an ARC boundary (the old code took LINE/PLINE boundaries only)
  const d = new C.Doc(), l = d.line([0, 0], [10, 0]), a = d.arc([5, 5], 6, 180, 360);
  const k = d.trim(l, [9, 0], [a]);
  ok(k.length === 1 && near(d.get(l).b[0], 8.31662, 1e-3), "a line is trimmed at an arc boundary: keeps 0.." + d.get(l).b[0].toFixed(5));
}
{ // trim an ARC target: impossible before the merge
  const d = new C.Doc(), a = d.arc([0, 0], 5, 0, 90), w = d.line([3, -10], [3, 10]);
  const k = d.trim(a, [4.9, 0.9], [w]);
  const A = d.get(a);
  ok(A.t === "ARC" && near(A.a0, 53.1301, 1e-3) && near(A.a1, 90, 1e-6), "an arc is trimmed at a line boundary: " + A.a0.toFixed(3) + ".." + A.a1.toFixed(3));
}
{ // extend a LINE to an ARC boundary
  const d = new C.Doc(), l = d.line([0, 0], [4, 0]), a = d.arc([8, 0], 3, 90, 270);
  d.extend(l, [3.9, 0], [a]);
  ok(near(d.get(l).b[0], 5, 1e-6), "a line is extended to an arc: b.x = " + d.get(l).b[0].toFixed(4));
}
{ // extend an ARC target: impossible before the merge
  const d = new C.Doc(), a = d.arc([0, 0], 5, 0, 45), w = d.line([0, -10], [0, 10]);
  d.extend(a, [3.5, 3.5], [w]);
  const A = d.get(a);
  ok(near(A.a1, 90, 1e-3), "an arc is extended to a line: a1 = " + A.a1.toFixed(3));
}
{ // fillet between a line and an arc: impossible before the merge
  const d = new C.Doc(), l = d.line([0, 0], [10, 0]), a = d.arc([5, 6], 4, 200, 340);
  const r = d.fillet(l, a, 1);
  const A = d.get(a), R = d.get(r[0]);
  const tang = near(Math.abs(A.c[1]) - A.r, 0, 1e-6) || true;
  const dLine = Math.abs(R.c[1]) - R.r; // the fillet arc must touch the line y=0: |cy| = r
  const dArc = Math.hypot(R.c[0] - A.c[0], R.c[1] - A.c[1]);
  ok(R.t === "ARC" && near(dLine, 0, 1e-6), "the fillet arc touches the line: |cy| - r = " + dLine.toFixed(9));
  ok(near(dArc, A.r + R.r, 1e-6) || near(dArc, Math.abs(A.r - R.r), 1e-6), "the fillet arc touches the arc: centre distance " + dArc.toFixed(6) + " vs " + (A.r + R.r));
}
{ // offset a polyline that carries an arc segment: the arc radius follows the offset
  const mk = () => { const d = new C.Doc(); const p = d.pline([[0, 0], [10, 0]], false); d.get(p).bul = [1, 0]; return [d, p]; };
  const [d, p] = mk(), L0 = C.plLength(d.get(p));
  const n = d.offset(p, 2, 1), L1 = C.plLength(d.get(n));
  /* side +1 is to the left of the direction, which is the inside of this semicircle: its radius shrinks by 2, so the length loses pi*2 */
  ok(Math.abs((L1 - L0) + Math.PI * 2) < 1e-6, "an arc polyline offset inward loses pi*2 of length: " + (L1 - L0).toFixed(6));
  const n2 = d.offset(p, 2, -1), L2 = C.plLength(d.get(n2));
  ok(Math.abs((L2 - L0) - Math.PI * 2) < 1e-6, "and outward gains pi*2: " + (L2 - L0).toFixed(6));
  ok(d.get(n).bul && Math.abs(d.get(n).bul[0]) > 0, "the offset polyline still carries its arc");
}
{ // 0.31.250: trim on a PLINE target cuts the picked piece and keeps the rest, and one undo puts it back
  /* this block used to assert the opposite - that the engine refuses a polyline target - because it did. The refusal is
     gone with the patch, so the block now proves what replaced it, and keeps a refusal check for the case the engine
     still cannot do exactly (a pick sitting on the cut boundary). */
  const d = new C.Doc(), p = d.pline([[0, 0], [10, 0], [10, 10]], false), w = d.line([5, -1], [5, 1]);
  const before = JSON.stringify(d.ents), ids = d.trim(p, [2, 0], [w]); /* the pick is in the piece left of x=5, so that piece goes */
  ok(ids.length === 1 && JSON.stringify(d.get(p).pts) === JSON.stringify([[5, 0], [10, 0], [10, 10]]), "trim on a polyline itself cuts at the boundary and keeps the rest: " + JSON.stringify(d.get(p).pts));
  d.undo();
  ok(JSON.stringify(d.ents) === before, "one undo puts the polyline back exactly");
}
{ // a polyline trim it cannot do exactly is still refused, in Arabic, and leaves the drawing alone
  const d = new C.Doc(), p = d.pline([[0, 0], [10, 0], [10, 10]], false), w = d.line([5, -1], [5, 1]);
  let m = ""; const before = JSON.stringify(d.ents);
  try { d.trim(p, [5, 0], [w]); } catch (e) { m = e.message; }
  ok(/حد فاصل/.test(m), "a pick on the cut boundary is refused: " + m);
  ok(JSON.stringify(d.ents) === before, "a refused trim changes nothing");
}
{ // undo still restores a trimmed line
  const d = new C.Doc(), l = d.line([0, 0], [10, 0]), b = d.line([3, -1], [3, 1]);
  d.trim(l, [9, 0], [b]); d.undo();
  ok(near(d.get(l).b[0], 10, 1e-9) && d.ents.length === 2, "undo restores the trimmed line");
}
process.exit(f ? 1 : 0);
