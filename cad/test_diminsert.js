// RC78 (Telegram 95522023 follow-up): INSERT inside a dimension's drawing block. His big drawing's
// dimensions carry their arrowheads as INSERTs of two named blocks - _Oblique (one LINE) and _ArchTick
// (one closed LWPOLYLINE) - and the importer refused every dimension whose drawing block held one of
// them: 517 of 1,977 on file 2, 4 of 25 on file 1. The dimension must be kept, the INSERT written, the
// block it points at carried in the same DXF, and the arrowhead drawn with the dimension.
// Synthetic, no fixtures. Records are in the importer's db shape (what acadts.toDb hands to toDoc).
const C = require("./cadcore.js"), D = require("./dwgimport.js");
let fail = 0, pass = 0; const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; console.log("FAIL " + m); } };
const P = (x, y) => ({ x, y, z: 0 });
const ENT = (t, o) => Object.assign({ type: t, layer: "A", ownerBlockRecordSoftId: "1F", colorIndex: 256, lineType: "", lineweight: 29, isVisible: true, extrusionDirection: { x: 0, y: 0, z: 1 } }, o);
const DIM = o => ENT("DIMENSION", Object.assign({ handle: "D1", subclassMarker: "AcDbAlignedDimension", dimensionType: 33, name: "*D1", definitionPoint: P(0, 5), textPoint: P(5, 5), subDefinitionPoint1: P(0, 0), subDefinitionPoint2: P(10, 0), measurement: 10, text: "", textRotation: 0, styleName: "S1", textLineSpacingStyle: 1, textLineSpacingFactor: 1, rotationAngle: 0, obliqueAngle: 0 }, o));
const DS = { name: "S1", handle: "2A", DIMSCALE: 1, DIMASZ: 2.5, DIMTXT: 2.5, DIMTAD: 1, DIMDEC: 2, DIMTXSTY: 17, DIMCLRD: { index: 0, flag: 0 } };
const LINE = (h, a, b, own) => ENT("LINE", { handle: h, startPoint: a, endPoint: b, ownerBlockRecordSoftId: own || "30" });
const INS = (h, name, at, s, rot, own) => ENT("INSERT", { handle: h, name, insertionPoint: at, xScale: s, yScale: s, zScale: s, rotation: rot, columnCount: 1, rowCount: 1, ownerBlockRecordSoftId: own || "30" });
const ARROW = { name: "_Oblique", handle: "40", basePoint: P(0, 0), entities: [LINE("41", P(0, 0), P(1, 0), "40")] };
const TICK = { name: "_ArchTick", handle: "42", basePoint: P(0, 0), entities: [ENT("LWPOLYLINE", { handle: "43", vertices: [{ x: 0, y: 0.5, bulge: 0 }, { x: 0, y: -0.5, bulge: 0 }, { x: 0.5, y: 0, bulge: 0 }], flag: 512, ownerBlockRecordSoftId: "42" })] };
const DB = (dimEnts, extra) => ({
  entities: [DIM()], header: { INSUNITS: 4 },
  tables: {
    LAYER: { entries: [{ name: "A", colorIndex: 3, off: false, frozen: false }] },
    STYLE: { entries: [{ name: "Standard", handle: "11" }] },
    DIMSTYLE: { entries: [DS] },
    BLOCK_RECORD: { entries: [{ name: "*Model_Space", handle: "1F" }, { name: "*D1", handle: "30", basePoint: P(0, 0), entities: dimEnts }].concat(extra || []) }
  }
});
const dimOf = r => r.doc.raw.filter(q => q.type === "DIMENSION");
const ncDim = r => Object.keys(r.report.notCarried).filter(k => /DIMENSION/.test(k));
const g = (q, k) => { const x = (q.pairs || []).find(p => p[0] === k); return x ? x[1] : null; };

/* 1. the dimension is kept, not refused */
const r1 = D.toDoc(DB([LINE("E1", P(0, 5), P(10, 5)), INS("E2", "_Oblique", P(0, 5), 3.75, 0), INS("E3", "_ArchTick", P(10, 5), 3.75, Math.PI)], [ARROW, TICK]), 0);
ok(dimOf(r1).length === 1, "a dimension whose drawing block holds two INSERTs is kept (raw DIMENSION records: " + dimOf(r1).length + ")");
ok(ncDim(r1).length === 0, "nothing is refused for it" + (ncDim(r1).length ? ": " + ncDim(r1).join(" | ") : ""));

/* 2. the INSERT records and the blocks they point at are written */
const xb = (r1.doc.xraw && r1.doc.xraw.blocks) || [];
const d1 = xb.find(b => b.name === "*D1"), ar = xb.find(b => b.name === "_Oblique"), tk = xb.find(b => b.name === "_ArchTick");
ok(!!d1 && !!ar && !!tk, "the drawing block and both arrowhead blocks are carried (" + xb.map(b => b.name).join(", ") + ")");
const ins = d1 ? d1.ents.filter(q => q.type === "INSERT") : [];
ok(ins.length === 2, "both INSERTs are written into the drawing block (" + ins.length + ")");
ok(ins.length === 2 && g(ins[0], 2) === "_Oblique" && +g(ins[0], 10) === 0 && +g(ins[0], 20) === 5 && +g(ins[0], 41) === 3.75 && +g(ins[0], 42) === 3.75 && +g(ins[0], 43) === 3.75 && +g(ins[0], 50) === 0, "the INSERT keeps its block name, insertion point, scale and rotation (" + (ins[0] ? [g(ins[0], 2), g(ins[0], 10), g(ins[0], 20), g(ins[0], 41), g(ins[0], 50)].join(",") : "none") + ")");
ok(ins.length === 2 && Math.abs(+g(ins[1], 50) - 180) < 1e-9, "rotation is written in degrees (180 for half a turn)");
ok(!!ar && ar.ents.length === 1 && ar.ents[0].type === "LINE", "the _Oblique block carries its LINE");
ok(!!tk && tk.ents.length === 1 && tk.ents[0].type === "LWPOLYLINE" && +g(tk.ents[0], 90) === 3 && +g(tk.ents[0], 70) === 1, "the _ArchTick block carries its closed LWPOLYLINE (3 vertices, closed flag)");

/* 3. the arrowheads are drawn with the dimension, transformed */
const geo = C.dimGeom(r1.doc);
ok(geo.some(e => e.t === "LINE" && Math.abs(e.a[1] - 5) < 1e-9 && Math.abs(e.b[1] - 5) < 1e-9), "the dimension line itself is drawn");
ok(geo.some(e => e.t === "LINE" && Math.abs(e.a[0] - e.b[0]) > 1e-9 && Math.abs(e.a[1] - e.b[1]) < 1e-9 && Math.abs(e.a[0]) < 1e-9 && Math.abs(e.b[0] - 3.75) < 1e-9), "the arrowhead line from the _Oblique INSERT is drawn at the insertion point, scaled by 3.75");
// the closed 3-point tick is drawn as its three edges (the view-only renderer draws LINE, SOLID and text)
const near = (p, q) => Math.abs(p[0] - q[0]) < 1e-9 && Math.abs(p[1] - q[1]) < 1e-9;
const tickSeg = geo.filter(e => e.t === "LINE" && (near(e.a, [10, 3.125]) || near(e.b, [10, 3.125])));
ok(tickSeg.length === 2, "the _ArchTick INSERT is drawn as its closed 3-point outline (" + tickSeg.length + " edges touch the first vertex)");
ok(tickSeg.some(e => (near(e.a, [10, 3.125]) && near(e.b, [10, 6.875])) || (near(e.b, [10, 3.125]) && near(e.a, [10, 6.875]))), "the tick is placed and scaled by the INSERT: one edge runs (10,3.125) to (10,6.875), which is the vertex pair scaled by 3.75 and turned half a turn about (10,5)");

/* 4. the saved DXF keeps the INSERT and the blocks it needs, and reloads to the same picture */
const dxf = C.toDXF(r1.doc, { allowLoss: true });
ok(/_Oblique/.test(dxf) && /_ArchTick/.test(dxf), "the saved DXF contains both arrowhead blocks");
ok((dxf.match(/\r?\nINSERT\r?\n/g) || []).length >= 2, "the saved DXF contains the INSERT records");
const d2 = C.loadDXF(dxf), geo2 = C.dimGeom(d2);
ok(JSON.stringify(geo2) === JSON.stringify(geo), "after a save and reload the dimension draws exactly the same (" + geo2.length + " primitives)");

/* 5. the refusals that must stay: attributes, a missing block, an entity the block mapper cannot keep */
const rAttr = D.toDoc(DB([LINE("E1", P(0, 5), P(10, 5)), ENT("INSERT", { handle: "E2", name: "_Oblique", insertionPoint: P(0, 5), xScale: 1, yScale: 1, zScale: 1, rotation: 0, columnCount: 1, rowCount: 1, ownerBlockRecordSoftId: "30", attribs: [{ tag: "T", text: "x" }] })], [ARROW]), 0);
ok(dimOf(rAttr).length === 0 && ncDim(rAttr).some(k => /attribute/i.test(k)), "an INSERT with attributes still refuses the dimension, and says why" + (ncDim(rAttr).length ? " (" + ncDim(rAttr)[0].slice(0, 110) + ")" : ""));
const rMiss = D.toDoc(DB([LINE("E1", P(0, 5), P(10, 5)), INS("E2", "_Nope", P(0, 5), 1, 0)], [ARROW]), 0);
ok(dimOf(rMiss).length === 0 && ncDim(rMiss).some(k => /_Nope/.test(k)), "an INSERT to a block that is not in the file refuses the dimension and names the block");
const SPL = { name: "_Oblique", handle: "40", basePoint: P(0, 0), entities: [ENT("SPLINE", { handle: "41", controlPoints: [P(0, 0), P(1, 0)], knots: [0, 0, 1, 1], degree: 1, ownerBlockRecordSoftId: "40" })] };
const rSpl = D.toDoc(DB([LINE("E1", P(0, 5), P(10, 5)), INS("E2", "_Oblique", P(0, 5), 1, 0)], [SPL]), 0);
ok(dimOf(rSpl).length === 0 && ncDim(rSpl).some(k => /SPLINE/i.test(k)), "an arrowhead block with an entity the mapper cannot keep refuses the dimension and names the type");

console.log(fail ? "FAILED " + fail + " of " + (pass + fail) : "ALL PASS " + pass);
process.exit(fail ? 1 : 0);
