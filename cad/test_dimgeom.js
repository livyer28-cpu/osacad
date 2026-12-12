// dimGeom: view-only geometry of kept dimension blocks, synthetic and DXF round trip. No fixtures.
const C = require("./cadcore.js"), D = require("./dwgimport.js");
let fail = 0, pass = 0; const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; console.log("FAIL " + m); } };
const P = (x, y) => ({ x, y, z: 0 });
const ENT = (t, o) => Object.assign({ type: t, layer: "A", ownerBlockRecordSoftId: "1F", colorIndex: 256, lineType: "", lineweight: 29, isVisible: true, extrusionDirection: { x: 0, y: 0, z: 1 } }, o);
const DIM = o => ENT("DIMENSION", Object.assign({ handle: "D1", subclassMarker: "AcDbAlignedDimension", dimensionType: 33, name: "*D1", definitionPoint: P(0, 5), textPoint: P(5, 5), subDefinitionPoint1: P(0, 0), subDefinitionPoint2: P(10, 0), measurement: 10, text: "", textRotation: 0, styleName: "S1", textLineSpacingStyle: 1, textLineSpacingFactor: 1, rotationAngle: 0, obliqueAngle: 0 }, o));
const DS = { name: "S1", handle: "2A", DIMSCALE: 1, DIMASZ: 2.5, DIMTXT: 2.5, DIMTAD: 1, DIMDEC: 2, DIMTXSTY: 17, DIMCLRD: { index: 0, flag: 0 } };
const DB = (ents, o) => { o = o || {}; return { entities: ents, header: { INSUNITS: 4 }, tables: { LAYER: { entries: [{ name: "A", colorIndex: 3, off: false, frozen: false }] }, STYLE: { entries: [{ name: "Standard", handle: "11" }] }, DIMSTYLE: { entries: o.ds || [DS] }, BLOCK_RECORD: { entries: [{ name: "*Model_Space", handle: "1F" }, { name: "*D1", handle: "30", basePoint: P(0, 0), entities: o.be || [ENT("LINE", { handle: "E1", startPoint: P(0, 5), endPoint: P(10, 5), ownerBlockRecordSoftId: "30" })] }] } } }; };
const rawDims = r => r.doc.raw.filter(q => q.type === "DIMENSION");
const r = D.toDoc(DB([DIM()]), 0);
let g = C.dimGeom(r.doc);
ok(Array.isArray(g) && g.length >= 0, "dimGeom returns a list for a kept dimension (" + g.length + " primitives)");
const dx = C.toDXF(r.doc, { allowLoss: true }), d2 = C.loadDXF(dx), g2 = C.dimGeom(d2);
ok(JSON.stringify(g) === JSON.stringify(g2), "same primitives after DXF save and reload");
ok(g.every(e => (e.t === "LINE" && e.a.concat(e.b).every(isFinite)) || (e.t === "SOLID" && e.pts.length === 4) || (e.t === "DTEXT" && e.h > 0 && e.s)), "every primitive is finite and well formed");
ok(C.dimGeom(new C.Doc()).length === 0 && C.dimGeom(null).length === 0, "plain drawing and null give no dimension geometry");
// hand-made block pairs: exact values
const doc = new C.Doc(); doc.raw = [{ type: "DIMENSION", pairs: [[0, "DIMENSION"], [2, "*D1"], [3, "S1"]] }];
const E = (t, p) => ({ type: t, pairs: [[0, t]].concat(p) });
doc.xraw = { dimstyles: [{ name: "S1", pairs: [] }], blocks: [{ name: "*D1", ents: [E("LINE", [[10, "0"], [20, "5"], [11, "10"], [21, "5"]]), E("SOLID", [[10, "0"], [20, "5"], [11, "1"], [21, "5.2"], [12, "1"], [22, "4.8"], [13, "1"], [23, "4.8"]]), E("MTEXT", [[10, "5"], [20, "5.5"], [40, "2.5"], [1, "{\\fArial;10.00}\\Px"]]), E("LINE", [[10, "x"], [20, "0"], [11, "1"], [21, "1"]])] }] };
g = C.dimGeom(doc);
ok(g.length === 3, "3 primitives, the line with a bad number is skipped (got " + g.length + ")");
ok(g[0].t === "LINE" && g[0].a[1] === 5 && g[0].b[0] === 10, "line coordinates exact");
ok(g[1].t === "SOLID" && g[1].pts[1][1] === 5.2, "solid corners exact");
ok(g[2].t === "DTEXT" && g[2].s === "10.00 x" && g[2].mt && g[2].h === 2.5, "mtext formatting codes stripped to '" + g[2].s + "'");
console.log(fail ? "FAILED " + fail : "ALL PASS " + pass); process.exit(fail ? 1 : 0);
