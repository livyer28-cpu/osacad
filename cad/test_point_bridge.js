// The acad-ts bridge must carry a POINT's coordinates. acad-ts keeps them in `location`; the bridge read
// `position` and refused every POINT in the file as "bad coordinates" (21 of them inside *D blocks on the
// owner's Revit export, so a real piles layout plan lost every point it had). Hermetic: no decoder needed.
global.window = global; global.self = global;
require("./acadts.js");
const B = global.OSAACADTS;
let fail = 0, pass = 0; const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; console.log("FAIL " + m); } };
const Pt = o => Object.assign(Object.create({ constructor: { name: "Point" } }), { lineWeight: -1, isInvisible: false, lineTypeScale: 1, plotStyle: 0, normal: { x: 0, y: 0, z: 1 }, rotation: 0, thickness: 0 }, o);
const doc = { header: { insUnits: 4 }, entities: [], textStyles: [], dimensionStyles: [],
  blockRecords: [{ name: "*Model_Space", handle: "1F", entities: [Pt({ location: { x: 92.5, y: 58.5, z: 0 } }), Pt({ location: { x: -3, y: 7.25, z: 0 } })] }] };
const db = B.toDb(doc);
const es = (db.tables.BLOCK_RECORD.entries[0].entities || []);
const pts = es.filter(e => e.type === "POINT");
ok(pts.length === 2, "both POINTs reach the importer, not dropped as bad coordinates (" + pts.length + " of 2)");
ok(pts[0] && Math.abs(pts[0].position.x - 92.5) < 1e-9 && Math.abs(pts[0].position.y - 58.5) < 1e-9, "the first POINT keeps its real coordinates (92.5, 58.5)");
ok(!(db.unmapped && Object.keys(db.unmapped).some(k => /POINT/.test(k) && /bad coordinates/.test(k))), "no POINT is listed as unmapped for bad coordinates");
console.log(fail ? "FAIL " + fail : "ALL OK " + pass + " PASS");
process.exit(fail ? 1 : 0);
