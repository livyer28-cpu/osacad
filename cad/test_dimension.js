// DIMENSION preservation, pure part (synthetic decoded data): validation, refusal reasons, DXF structure. No decoder needed.
const C = require("./cadcore.js"), D = require("./dwgimport.js");
let fail = 0, pass = 0; const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; console.log("FAIL " + m); } };
const P = (x, y) => ({ x, y, z: 0 });
const ENT = (t, o) => Object.assign({ type: t, layer: "A", ownerBlockRecordSoftId: "1F", colorIndex: 256, lineType: "", lineweight: 29, isVisible: true, extrusionDirection: { x: 0, y: 0, z: 1 } }, o);
const DIM = o => ENT("DIMENSION", Object.assign({ handle: "D1", subclassMarker: "AcDbAlignedDimension", dimensionType: 33, name: "*D1", definitionPoint: P(0, 5), textPoint: P(5, 5), subDefinitionPoint1: P(0, 0), subDefinitionPoint2: P(10, 0), measurement: 10, text: "", textRotation: 0, styleName: "S1", textLineSpacingStyle: 1, textLineSpacingFactor: 1, rotationAngle: 0, obliqueAngle: 0 }, o));
const DS = { name: "S1", handle: "2A", DIMSCALE: 1, DIMASZ: 2.5, DIMTXT: 2.5, DIMTAD: 1, DIMDEC: 2, DIMTXSTY: 17, DIMCLRD: { index: 0, flag: 0 } };
const DB = (ents, o) => { o = o || {}; return { entities: ents, header: { INSUNITS: 4 }, tables: { LAYER: { entries: [{ name: "A", colorIndex: 3, off: false, frozen: false }] }, STYLE: { entries: [{ name: "Standard", handle: "11" }] }, DIMSTYLE: { entries: o.ds || [DS] }, BLOCK_RECORD: { entries: [{ name: "*Model_Space", handle: "1F" }, { name: "*D1", handle: "30", basePoint: P(0, 0), entities: o.be || [ENT("LINE", { handle: "E1", startPoint: P(0, 5), endPoint: P(10, 5), ownerBlockRecordSoftId: "30" })] }] } } }; };
const rawDims = r => r.doc.raw.filter(q => q.type === "DIMENSION");
let r = D.toDoc(DB([DIM()]), 0);
ok(rawDims(r).length === 1 && r.report.mappedTotal === 1 && r.report.notCarriedTotal === 0, "linear/aligned dimension carried, counted mapped");
ok(r.doc.xraw && r.doc.xraw.blocks.length === 1 && r.doc.xraw.dimstyles.length === 1 && r.doc.xraw.blocks[0].name === "*D1", "its block and style kept in xraw");

/* 0.31.362: a dimension on a tilted plane is carried with its plane written on the record (210), not refused. */
{ const n45 = Math.hypot(0, 0.6, 0.8);
  const rT = D.toDoc(DB([DIM({ extrusionDirection: { x: 0, y: 0.6 / n45, z: 0.8 / n45 } })]), 0);
  const raw = rawDims(rT);
  ok(raw.length === 1 && rT.report.notCarriedTotal === 0, "a tilted dimension is carried, not refused");
  const has210 = raw.length && raw[0].pairs.some(q => q[0] === 210 && q[1] === "0") && raw[0].pairs.some(q => q[0] === 220 && String(q[1]).indexOf("0.6") === 0);
  ok(has210, "and its record keeps the plane (210/220/230), so another CAD puts it back where it belongs");
  const dxT = C.toDXF(rT.doc, { allowLoss: true });
  ok(/\n210\n0\n220\n0\.6\n230\n0\.8\n/.test(dxT), "the saved DXF carries that plane on the DIMENSION record"); }
let dx = C.toDXF(r.doc, { allowLoss: true });
ok(/\n2\nDIMSTYLE\n/.test(dx) && /\n0\nBLOCK\n[\s\S]*?\n2\n\*D1\n70\n1\n/.test(dx) && /\n0\nDIMENSION\n/.test(dx), "DXF has DIMSTYLE table, anonymous *D1 block with flag 1, DIMENSION");
ok(/\n100\nAcDbAlignedDimension\n/.test(dx) && !/AcDbRotatedDimension/.test(dx), "aligned subclass written, no rotated subclass");
let d2 = C.loadDXF(dx); ok(d2.xraw && d2.xraw.blocks.length === 1 && d2.xraw.dimstyles.some(d => d.name === "S1") && rawDims({ doc: d2 }).length === 1, "round trip keeps block, style and dimension");
ok(C.toDXF(d2, { allowLoss: true }).split("\n0\nDIMENSION\n").length === 2, "second save writes exactly one DIMENSION");
const hs = []; { const l = dx.split("\n"); for (let i = 0; i + 1 < l.length; i += 2) if (l[i] === "5" || l[i] === "105") hs.push(l[i + 1]); } ok(new Set(hs).size === hs.length, "all handles unique in the written DXF (" + hs.length + ")");
r = D.toDoc(DB([DIM({ subclassMarker: "AcDbRotatedDimension", dimensionType: 32, rotationAngle: Math.PI / 2 })]), 0); dx = C.toDXF(r.doc, { allowLoss: true });
ok(/AcDbRotatedDimension/.test(dx) && /\n50\n90(\.0+)?\n/.test(dx), "rotated dimension: subclass and 90 degrees (radians converted)");
const refuse = (o, be, ds, why, m) => { const x = D.toDoc(DB([DIM(o)].concat([ENT("LINE", { startPoint: P(0, 0), endPoint: P(1, 1) })]), { be, ds }), 0); ok(rawDims(x).length === 0 && !x.doc.xraw && x.report.notCarriedTotal === 1 && Object.keys(x.report.notCarried).some(k => why.test(k)), m); };
refuse({ subclassMarker: "AcDb2LineAngularDimension", dimensionType: 34 }, undefined, undefined, /angular dimension whose line points/, "angular without its native line points refused with reason, nothing half-kept");
refuse({ subclassMarker: "AcDbOrdinateDimension", dimensionType: 38, measurement: 7, subDefinitionPoint1: P(3, 4), subDefinitionPoint2: P(5, 6) }, undefined, undefined, /cannot be told from its measurement/, "ordinate whose X or Y cannot be told from its measurement is refused");
refuse({ subclassMarker: "AcDbRadialDimension", dimensionType: 4 }, undefined, undefined, /only linear, aligned, ordinate and 2-line angular/, "radial refused with reason");
refuse({ name: "*D9" }, undefined, undefined, /unexpected name|not found/, "missing block refused");
refuse({ styleName: "NOPE" }, undefined, undefined, /style was not found/, "missing style refused");
refuse({ textPoint: P(NaN, 1) }, undefined, undefined, /bad coordinates/, "bad coordinates refused");
refuse({ text: "x".repeat(300) }, undefined, undefined, /longer than 250/, "long text refused");
{ /* 0.31.362: a tilted dimension is carried with its plane, so this is no longer a refusal - the tilted test below
     checks the carry instead. The extrusion (1,0,0) is kept here as a guard that it does not silently become flat. */
  const rX = D.toDoc(DB([DIM({ extrusionDirection: { x: 1, y: 0, z: 0 } })]), 0);
  const rawX = rawDims(rX);
  ok(rawX.length === 1 && rawX[0].pairs.some(q => q[0] === 210 && q[1] === "1"), "a dimension on a plane normal to x is carried with that plane, not refused"); }
refuse({}, [ENT("HATCH", { handle: "E2" })], undefined, /cannot be kept/, "unsupported entity in the block refused");
{ const SOLE = el => ENT("SOLID", Object.assign({ handle: "E3", corner1: P(0, 0), corner2: P(1, 0), corner3: P(0, 1), corner4: P(0, 1), ownerBlockRecordSoftId: "30" }, el === undefined ? {} : { elevation: el }));
  const no = D.toDoc(DB([DIM()], { be: [SOLE()] }), 0); ok(rawDims(no).length === 0 && !no.doc.xraw && Object.keys(no.report.notCarried).some(k => /SOLID elevation is not available from the decoder/.test(k)), "SOLID without a decoder elevation: dimension refused, no elevation guessed (other Z values are not used as proof)");
  const z0 = D.toDoc(DB([DIM()], { be: [SOLE(0)] }), 0); ok(rawDims(z0).length === 1 && !z0.doc.loss.some(l => /SOLID elevation/.test(l)), "SOLID with decoder elevation 0: carried");
  const z7 = D.toDoc(DB([DIM()], { be: [SOLE(7.5)] }), 0); const dx7 = C.toDXF(z7.doc, { allowLoss: true }); ok(/\n0\nSOLID\n[\s\S]*?\n30\n7\.5(0*)\n/.test(dx7), "SOLID with decoder elevation 7.5: written with 7.5, not 0");
  const nan = D.toDoc(DB([DIM()], { be: [SOLE(NaN)] }), 0); ok(rawDims(nan).length === 0, "non-finite elevation: refused");
  const nl = D.toDoc(DB([DIM()], { be: [ENT("LINE", { handle: "E5", startPoint: { x: 0, y: 0, z: 2 }, endPoint: P(1, 1), ownerBlockRecordSoftId: "30" })] }), 0); ok(rawDims(nl).length === 1 && /\n30\n2(\.0+)?\n/.test(C.toDXF(nl.doc, { allowLoss: true })), "no SOLID: line Z written as read"); }
/* 0.31.189: a dimension whose style uses a non-Standard text style is no longer refused. dwgimport.js carries it
   and declares the difference instead, because the export drops the DIMTXSTY link (group 340) and writes no
   dangling handle - the reader's own default text style is used. The old expectation here was a refusal. */
{ const db = DB([DIM()]); db.tables.STYLE.entries = [{ name: "Standard", handle: "11" }, { name: "Romans", handle: "12" }]; db.tables.DIMSTYLE.entries = [Object.assign({}, DS, { DIMTXSTY: 18 })]; const x = D.toDoc(db, 0); ok(rawDims(x).length === 1 && !!x.doc.xraw && x.doc.loss.some(l => /its text style is not carried/.test(l)), "dimension style with a non-Standard text style: carried and the difference declared");
  const db2 = DB([DIM()]); db2.tables.DIMSTYLE.entries = [Object.assign({}, DS, { DIMTXSTY: 999 })]; const y = D.toDoc(db2, 0); ok(rawDims(y).length === 1 && y.doc.loss.some(l => /its text style is not carried/.test(l)), "text style handle that resolves to nothing: carried, the difference declared"); }
r = D.toDoc(DB([DIM()], { ds: [Object.assign({}, DS, { DIMBLK: "MYARROW", DIMCLRD: { index: 0, flag: 1 } })] }), 0);
ok(r.doc.loss.some(l => /^dimension style values not carried: .*DIMBLK .*MYARROW/.test(l)) && r.doc.loss.some(l => /DIMCLRD \(not a plain colour index\)/.test(l)), "custom arrow block and true-colour dimension colour listed, not carried");
ok(r.doc.loss.some(l => /attachment point is not exposed/.test(l)), "missing attachment point listed, group 71 not invented");
/* 0.31.189: the check is scoped to the DIMENSION record itself. The old regex looked at the whole file and hit the
   VPORT table record, where group 71 (view mode) and 72 (circle zoom) are ordinary fields, not a dimension value. */
{ const dz = C.toDXF(r.doc, { allowLoss: true }), i0 = dz.indexOf("\n0\nDIMENSION\n"), i1 = dz.indexOf("\n0\n", i0 + 3), dimRec = i0 < 0 ? "" : dz.slice(i0, i1 < 0 ? dz.length : i1);
  ok(dimRec.length > 0 && !/\n71\n[0-9]+\n72\n/.test(dimRec), "no 71 written between 70 and 72 in the DIMENSION record when not exposed"); }
console.log(fail ? "FAIL " + fail : "ALL OK " + pass + " PASS"); process.exit(fail ? 1 : 0);
