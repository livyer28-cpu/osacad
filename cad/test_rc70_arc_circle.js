// RC70 candidate: associative dimensions on CIRCLE / ARC. Anchors: "center" (CIRCLE, ARC) and "arc-end" end 0/1 (ARC, point = c + r*(cos a, sin a), a in degrees).
const C = require(process.env.CADCORE_PATH || "./cadcore.js");
let bad = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) bad++; };
const near = (a, b) => Math.abs(a - b) < 1e-6; const thr = (f) => { try { f(); return null; } catch (e) { return String(e.message); } };
const mk = () => { const d = new C.Doc(); const c1 = d.circle([0, 0], 2), c2 = d.circle([10, 0], 3), ar = d.arc([0, 10], 4, 0, 90); return { d, c1, c2, ar }; };
const R = (id, feature, end) => Object.assign({ id, feature }, end == null ? {} : { end });
const M = (d, id) => d.resolveDimension(id);
{ const { d, c1, c2 } = mk(); const id = d.dimAssociative("aligned", [R(c1, "center"), R(c2, "center")], 2);
  ok(near(M(d, id).measurement, 10) && M(d, id).status === "associative", "CIRCLE centre to CIRCLE centre: measurement 10, associative");
  d.move([c2], 0, 0); d.move([c2], 5, 0); ok(near(M(d, id).measurement, 15), "MOVE of the second circle by 5: measurement 15");
  d.undo(); ok(near(M(d, id).measurement, 10), "undo: 10"); d.redo(); ok(near(M(d, id).measurement, 15), "redo: 15"); }
{ const { d, c1, ar } = mk(); const id = d.dimAssociative("vertical", [R(c1, "center"), R(ar, "arc-end", 1)], 1); // arc end 1 = (0 + 4cos90, 10 + 4 sin90) = (0,14)
  ok(near(M(d, id).measurement, 14), "vertical: circle centre (0,0) to ARC end 1 (0,14): measurement 14 (got " + M(d, id).measurement + ")");
  const id0 = d.dimAssociative("horizontal", [R(c1, "center"), R(ar, "arc-end", 0)], 1); // arc end 0 = (4,10)
  ok(near(M(d, id0).measurement, 4), "horizontal: circle centre to ARC end 0 (4,10): measurement 4"); }
{ const { d, c1, c2 } = mk(); const id = d.dimAssociative("aligned", [R(c1, "center"), R(c2, "center")], 2);
  const out = d.move([c2], 0, 3, true); ok(near(M(d, id).measurement, 10), "COPY of a referenced circle leaves the original dimension on the original (10)");
  const sel = d.move([c1, c2, id], 1, 1, true); const dims = d.ents.filter(e => e.t === "DIM"); ok(dims.length === 2, "COPY of circles together with their dimension makes a second dimension");
  const cp = dims.filter(e => e.id !== id)[0]; ok(near(M(d, cp.id).measurement, 10) && cp.refs.every(r => r.handle !== d.get(id).refs[0].handle && r.handle !== d.get(id).refs[1].handle), "the copied dimension points at the copied circles"); }
{ const { d, c1, c2 } = mk(); const id = d.dimAssociative("aligned", [R(c1, "center"), R(c2, "center")], 2);
  d.erase([c2]); ok(d.get(id).status === "orphan", "ERASE of a referenced circle marks the dimension orphan and keeps it"); d.undo(); ok(d.get(id).status === "associative", "undo restores it"); }
{ const { d, c1, ar } = mk(); const id = d.dimAssociative("aligned", [R(c1, "center"), R(ar, "arc-end", 1)], 1);
  d.stretch([-5, 5], [5, 20], 0, 3); ok(M(d, id).status === "associative" && near(M(d, id).measurement, 17), "STRETCH of the arc by dy 3 (window holds the whole arc): measurement 17 (got " + M(d, id).measurement + ")"); }
{ const { d, c1, c2, ar } = mk(); const id = d.dimAssociative("horizontal", [R(c1, "center"), R(c2, "center")], 5); d.move([id], 0, 4);
  const d2 = C.loadDXF(C.toDXF(d)); const dm = d2.ents.filter(e => e.t === "DIM")[0];
  ok(!!dm && dm.status === "associative" && near(d2.resolveDimension(dm.id).measurement, 10) && near(d2.dimensionGeometry(dm.id).points[0][1], 9), "DXF round trip keeps the circle-centre dimension, associative, measurement 10, line at y = 9 (got " + (dm ? dm.status : "no DIM") + ")");
  const hs = d2.ents.filter(e => e.t === "CIRCLE").map(e => e.handle); ok(hs.length === 2 && hs.every(Boolean), "circles keep handles through DXF"); }
{ const { d, c1, ar } = mk(); const id = d.dimAssociative("aligned", [R(c1, "center"), R(ar, "arc-end", 0)], 1);
  const d2 = C.loadDXF(C.toDXF(d)); const dm = d2.ents.filter(e => e.t === "DIM")[0]; ok(!!dm && dm.status === "associative" && near(d2.resolveDimension(dm.id).measurement, Math.hypot(4, 10)), "DXF round trip with an ARC end anchor (measurement sqrt(116))"); }
{ const { d, c1, ar } = mk(); ok(/arc-end|reference/.test(thr(() => d.dimAssociative("aligned", [R(c1, "arc-end", 0), R(ar, "center")], 1)) || ""), "arc-end on a CIRCLE is refused");
  ok(/coincide/.test(thr(() => d.dimAssociative("aligned", [R(c1, "center"), R(c1, "center")], 1)) || "") , "identical anchors still refused"); }
{ const { d, c1, ar } = mk(); const id = d.dimAssociative("aligned", [R(c1, "center"), R(ar, "arc-end", 1)], 1); d.rotate([ar], [0, 0], 90);
  // arc centre (0,10) -> (-10,0), angles 90..180, end 1 = centre + 4(cos180, sin180) = (-14,0)
  ok(near(M(d, id).measurement, 14), "ROTATE of the arc about the origin: end 1 moves to (-14,0), measurement 14 (got " + M(d, id).measurement + ")"); }
console.log(bad ? "FAILED " + bad : "ALL OK"); process.exit(bad ? 1 : 0);
