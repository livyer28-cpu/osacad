// RC70 candidate: horizontal / vertical associative dimensions when the dimension alone is moved or copied.
// Hand-worked expectations: horizontal offset is added to min(y), vertical to min(x) (dimensionGeometry).
const C = require(process.env.CADCORE_PATH || "./cadcore.js");
let bad = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) bad++; };
const near = (a, b) => Math.abs(a - b) < 1e-9;
function mk(kind, a0, a1, b0, b1, off) { const d = new C.Doc(); const l1 = d.line(a0, a1), l2 = d.line(b0, b1); const id = d.dimAssociative(kind, [{ id: l1, feature: "line-end", end: 0 }, { id: l2, feature: "line-end", end: 0 }], off); return { d, id, l1, l2 }; }
const pts = (d, id) => d.dimensionGeometry(id).points;
// horizontal, sources left to right: dim line at y = min(y) + off
{ const { d, id } = mk("horizontal", [0, 0], [10, 0], [10, 3], [20, 3], 5); // anchors (0,0) and (10,3): y = 0 + 5
  ok(near(pts(d, id)[0][1], 5), "horizontal: initial dimension line at y = 5");
  d.move([id], 7, 4); ok(near(pts(d, id)[0][1], 9), "horizontal lone MOVE by (7,4): line follows dy, y = 9 (got " + pts(d, id)[0][1] + ")"); }
// horizontal, anchors right to left (p0 right of p1)
{ const { d, id } = mk("horizontal", [10, 0], [0, 0], [0, 3], [5, 3], 5); // anchors (10,0) and (0,3)
  d.move([id], 0, 4); ok(near(pts(d, id)[0][1], 9), "horizontal, anchors right to left: MOVE dy 4 gives y = 9 (got " + pts(d, id)[0][1] + ")"); }
// horizontal, slanted anchors
{ const { d, id } = mk("horizontal", [0, 0], [1, 1], [10, 8], [11, 9], 5); // anchors (0,0) and (10,8): y = 0 + 5
  d.move([id], 3, -2); ok(near(pts(d, id)[0][1], 3), "horizontal, slanted anchors: MOVE (3,-2) gives y = 3 (got " + pts(d, id)[0][1] + ")"); }
// vertical
{ const { d, id } = mk("vertical", [0, 0], [0, 10], [4, 10], [4, 20], 6); // anchors (0,0) and (4,10): x = 0 + 6
  ok(near(pts(d, id)[0][0], 6), "vertical: initial dimension line at x = 6");
  d.move([id], 5, 9); ok(near(pts(d, id)[0][0], 11), "vertical lone MOVE by (5,9): line follows dx, x = 11 (got " + pts(d, id)[0][0] + ")"); }
{ const { d, id } = mk("vertical", [0, 10], [0, 0], [4, 0], [4, 5], 6); // anchors (0,10) and (4,0)
  d.move([id], -2, 0); ok(near(pts(d, id)[0][0], 4), "vertical, anchors top to bottom: MOVE dx -2 gives x = 4 (got " + pts(d, id)[0][0] + ")"); }
// COPY of the lone dimension: the copy moves, the original stays
{ const { d, id } = mk("vertical", [0, 0], [0, 10], [4, 10], [4, 20], 6);
  const out = d.move([id], 5, 0, true); const cp = out[0];
  ok(near(pts(d, cp)[0][0], 11) && near(pts(d, id)[0][0], 6), "vertical lone COPY by dx 5: copy at x = 11, original stays at 6"); }
{ const { d, id } = mk("horizontal", [10, 0], [0, 0], [0, 3], [5, 3], 5);
  const out = d.move([id], 0, -2, true); const cp = out[0];
  ok(near(pts(d, cp)[0][1], 3) && near(pts(d, id)[0][1], 5), "horizontal lone COPY by dy -2: copy at y = 3, original stays at 5"); }
// aligned keeps the perpendicular rule (unchanged behaviour)
{ const { d, id } = mk("aligned", [0, 0], [10, 0], [10, 5], [20, 5], 2); // anchors (0,0),(10,5)
  const g0 = pts(d, id)[0].slice(); d.move([id], 0, 0); ok(near(pts(d, id)[0][0], g0[0]), "aligned: zero move changes nothing"); }
// moving the sources moves the dimension with them (offset unchanged)
{ const { d, id, l1, l2 } = mk("horizontal", [0, 0], [10, 0], [10, 3], [20, 3], 5);
  d.move([l1, l2], 0, 4); ok(near(pts(d, id)[0][1], 9), "horizontal: MOVE of both sources by dy 4 moves the dimension line to y = 9"); }
// STRETCH of one source point updates the measurement and keeps the association
{ const { d, id, l2 } = mk("horizontal", [0, 0], [10, 0], [10, 3], [20, 3], 5);
  d.stretch([8, 2], [12, 4], 3, 0); const r = d.resolveDimension(id); ok(near(r.measurement, 13) && r.status === "associative", "horizontal STRETCH of the far anchor by dx 3: measurement 13, still associative (got " + r.measurement + " " + r.status + ")"); }
// ERASE of a referenced line: orphan, not deleted; undo restores
{ const { d, id, l2 } = mk("vertical", [0, 0], [0, 10], [4, 10], [4, 20], 6);
  d.erase([l2]); ok(d.get(id).status === "orphan", "vertical: ERASE of a source marks the dimension orphan and keeps it");
  d.undo(); ok(d.get(id).status === "associative" && near(pts(d, id)[0][0], 6), "undo restores the association"); d.redo(); ok(d.get(id).status === "orphan", "redo orphans it again"); }
// undo/redo of a lone MOVE
{ const { d, id } = mk("horizontal", [0, 0], [10, 0], [10, 3], [20, 3], 5);
  d.move([id], 0, 4); d.undo(); ok(near(pts(d, id)[0][1], 5), "undo of lone MOVE restores y = 5"); d.redo(); ok(near(pts(d, id)[0][1], 9), "redo gives y = 9"); }
// DXF round trip after a lone move
{ const { d, id } = mk("vertical", [0, 0], [0, 10], [4, 10], [4, 20], 6); d.move([id], 5, 0);
  const t = C.toDXF(d); const d2 = C.loadDXF(t); const dm = d2.ents.filter(e => e.t === "DIM")[0];
  ok(!!dm && dm.kind === "vertical" && near(pts(d2, dm.id)[0][0], 11), "DXF round trip keeps a moved vertical dimension (x = 11) (got " + (dm ? pts(d2, dm.id)[0][0] : "no DIM") + ")"); }
{ const { d, id } = mk("horizontal", [10, 0], [0, 0], [0, 3], [5, 3], 5); d.move([id], 0, 4);
  const d2 = C.loadDXF(C.toDXF(d)); const dm = d2.ents.filter(e => e.t === "DIM")[0];
  ok(!!dm && dm.kind === "horizontal" && near(pts(d2, dm.id)[0][1], 9), "DXF round trip keeps a moved horizontal dimension (y = 9)"); }
console.log(bad ? "FAILED " + bad : "ALL OK"); process.exit(bad ? 1 : 0);
