// His file, reduced to the defect: a drawing that is flat still carries a numerically noisy normal, (0.001, 0.001, 1).
// The importer used to call that a tilted plane, and the arbitrary-axis rule then rotated every entity by ~45 degrees,
// so a flat sheet arrived sheared and its circles arrived as ellipses. A plane within half a degree of +Z is the
// drawing plane. A genuinely tilted plane (0, 0.6, 0.8) must still be treated as tilted.
// Usage: node tools/probe_tilt_tolerance.js [path-to-dwgimport.js]
const path = require("path");
const D = require(process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, "..", "dwgimport.js"));
let bad = 0;
const t2 = (n, ok, d) => { console.log((ok ? "PASS " : "FAIL ") + n + (d ? " :: " + d : "")); if (!ok) bad++; };
const E = (t, o) => Object.assign({ type: t, layer: "A", ownerBlockRecordSoftId: "1F", colorIndex: 256, isVisible: true }, o || {});
const db = (ents, blocks) => ({ entities: ents, header: { INSUNITS: 4 }, tables: { LAYER: { entries: [{ name: "A", colorIndex: 7 }] }, STYLE: { entries: [{ name: "Standard", handle: "11" }] }, DIMSTYLE: { entries: [] }, BLOCK_RECORD: { entries: blocks || [{ name: "*Model_Space", handle: "1F" }] } } });
const near = (a, b, t) => Math.abs(a - b) <= (t || 1e-6);

// a flat drawing whose normal carries the noise a real file carries
const NOISE = { x: 0.001, y: 0.001, z: 1 };
{
  const ents = [E("CIRCLE", { center: { x: 5, y: 7, z: 0 }, radius: 10, extrusionDirection: NOISE }),
                E("LWPOLYLINE", { flag: 1, vertices: [{ x: 0, y: 0, bulge: 0 }, { x: 100, y: 0, bulge: 0 }, { x: 100, y: 50, bulge: 0 }, { x: 0, y: 50, bulge: 0 }], extrusionDirection: NOISE })];
  const r = D.toDoc(db(ents), 0);
  const c = r.doc.ents.find(e => e.t === "CIRCLE" || e.t === "ELLIPSE");
  t2("a circle on the drawing plane stays a CIRCLE", !!c && c.t === "CIRCLE", c ? c.t : "nothing carried");
  t2("its radius is untouched", !!c && near(c.r, 10, 1e-6), c ? "r=" + c.r : "");
  t2("its centre is not rotated", !!c && near(c.c[0], 5, 1e-6) && near(c.c[1], 7, 1e-6), c ? JSON.stringify(c.c) : "");
  const p = r.doc.ents.find(e => e.t === "PLINE" || e.t === "LWPOLYLINE");
  const pts = p ? (p.pts || []) : [];
  t2("the rectangle keeps its four corners, unsheared", pts.length === 4 && near(pts[1][0], 100, 1e-6) && near(pts[1][1], 0, 1e-6) && near(pts[2][1], 50, 1e-6), JSON.stringify(pts));
  t2("nothing is reported as a tilted plane", !Object.keys(r.report.notCarried || {}).some(k => /tilted/.test(k)) && !(r.report.approximated || []).some(a => /tilted/.test(a)), JSON.stringify(r.report.notCarried || {}));
}
{
  // an INSERT on the noisy drawing plane must be drawn, not parked as "kept in the DXF"
  const blocks = [{ name: "*Model_Space", handle: "1F" }, { name: "PILE", handle: "20", basePoint: { x: 0, y: 0, z: 0 }, entities: [E("CIRCLE", { center: { x: 0, y: 0, z: 0 }, radius: 3 })] }];
  const r = D.toDoc(db([E("INSERT", { name: "PILE", insertionPoint: { x: 100, y: 200, z: 0 }, xScale: 1, yScale: 1, zScale: 1, rotation: 0, extrusionDirection: NOISE, columnCount: 1, rowCount: 1, attribs: [] })], blocks), 0);
  const ins = r.doc.ents.filter(e => e.t === "INSERT");
  t2("an INSERT on the drawing plane is drawn, not parked", ins.length === 1, "inserts " + ins.length + " :: " + JSON.stringify(r.report.mapped));
}
{
  // a genuinely tilted plane is still a tilted plane
  const TILT = { x: 0, y: 0.6, z: 0.8 };
  const r = D.toDoc(db([E("CIRCLE", { center: { x: 5, y: 7, z: 0 }, radius: 10, extrusionDirection: TILT })]), 0);
  const tilted = JSON.stringify(r.report).match(/tilted|approximated/) !== null;
  t2("a real 36-degree plane is still treated as tilted", tilted, JSON.stringify(r.report.approximated || r.report.mapped));
}
console.log(bad ? bad + " tilt check(s) failed" : "all tilt checks pass");
process.exit(bad ? 1 : 0);
