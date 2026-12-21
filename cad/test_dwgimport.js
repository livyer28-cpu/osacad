// DWG import tests. Part 1 is pure (synthetic decoded data, always runs). Part 2 needs the DWG decoder and fixtures:
// set DWG_VENDOR=<dir with package/wasm,package/dist> and DWG_FIXTURES=<dir with example_*.dwg>; otherwise it prints SKIP (not a pass).
const C = require("./cadcore.js"), D = require("./dwgimport.js"), fs = require("fs"), path = require("path");
let fail = 0, pass = 0; const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; console.log("FAIL " + m); } };
const near = (a, b, e) => Math.abs(a - b) < (e || 1e-9);
const ENT = (t, o) => Object.assign({ type: t, layer: "A", ownerBlockRecordSoftId: "1F", colorIndex: 256, lineType: "", lineweight: 29, isVisible: true, extrusionDirection: { x: 0, y: 0, z: 1 } }, o);
const DB = (ents, hdr) => ({ entities: ents, header: Object.assign({ INSUNITS: 4 }, hdr), tables: { LAYER: { entries: [{ name: "A", colorIndex: 3, off: false, frozen: false }, { name: "F", colorIndex: 5, off: false, frozen: true }] }, BLOCK_RECORD: { entries: [{ name: "*Model_Space", handle: "1F" }] } } });
let r = D.toDoc(DB([ENT("ARC", { center: { x: 1, y: 2, z: 0 }, radius: 5, startAngle: Math.PI / 2, endAngle: Math.PI }), ENT("LINE", { startPoint: { x: 0, y: 0, z: 0 }, endPoint: { x: 3, y: 4, z: 0 } }), ENT("LWPOLYLINE", { flag: 512, vertices: [{ x: 0, y: 0, bulge: 0 }, { x: 4, y: 0, bulge: 0.5 }, { x: 4, y: 3, bulge: 0 }], extrusionDirection: { x: 0, y: 0, z: 0 } }), ENT("LWPOLYLINE", { flag: 0, vertices: [{ x: 0, y: 0, bulge: 0 }, { x: 1, y: 1, bulge: 0 }] })]), 0);
const E = r.doc.ents;
ok(E[0].t === "ARC" && near(E[0].a0, 90) && near(E[0].a1, 180), "arc radians -> degrees 90..180");
ok(E[1].t === "LINE" && E[1].b[0] === 3 && E[1].b[1] === 4, "line endpoints kept");
ok(E[2].t === "PLINE" && E[2].closed === true && E[2].bul[1] === 0.5 && E[2].pts.length === 3, "polyline closed flag 512 and bulge kept");
ok(E[3].closed === false, "polyline flag 0 stays open");
ok(r.report.approximated.length === 1 && /0,0,0/.test(r.report.approximated[0]), "zero extrusion reported as approximation");
ok(r.report.units.stated && r.report.units.name === "millimetres" && r.doc.insunits === 4, "units 4 = millimetres, stated");
ok(/\$INSUNITS\n\s*70\n4\n/.test(C.toDXF(r.doc, { allowLoss: true })), "DXF written with INSUNITS 4, not metres");
ok(r.report.mappedTotal === 4 && r.report.notCarriedTotal === 0 && r.report.total === 4, "counts 4 mapped 0 not carried");
r = D.toDoc(DB([ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } })], { INSUNITS: 0 }), 0);
ok(!r.report.units.stated && r.doc.insunits === 0 && /not stated/.test(r.report.loss.join("|")), "units 0 reported as not stated, nothing assumed");
ok(/\$INSUNITS\n\s*70\n0\n/.test(C.toDXF(r.doc, { allowLoss: true })), "DXF keeps INSUNITS 0 when the file states none");
r = D.toDoc(DB([ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: NaN, y: 1 } }), ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 1e12, y: 1 } }), ENT("CIRCLE", { center: { x: 0, y: 0, z: 0 }, radius: -1 }), ENT("ARC", { center: { x: 0, y: NaN, z: 0 }, radius: 1, startAngle: 0, endAngle: 1 }), ENT("LINE", { isVisible: false, startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } }), ENT("XLINE", {}), ENT("HATCH", { ownerBlockRecordSoftId: "50" })]), 0);
ok(r.doc.ents.length === 0 && r.report.notCarriedTotal === 7 && r.report.total === 7, "bad numbers, hidden, unsupported, paper space: all 7 counted not carried, 0 mapped");
ok(Object.keys(r.report.notCarried).some(k => /XLINE/.test(k)) && Object.keys(r.report.notCarried).some(k => /HATCH \(not in model space\)/.test(k)), "not carried listed by type name");
ok(/not carried into the drawing or the DXF you save/.test(r.doc.loss.join("|")), "loss line says not carried into the saved DXF");
r = D.toDoc(DB([ENT("LINE", { colorIndex: 1, lineType: "DASHED", lineweight: 50, startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } })]), 4);
ok(r.report.read.code === 4 && !r.report.read.fatal && /read code 4/.test(r.doc.loss.join("|")) && r.doc.ents[0].lt === "DASHED", "read code 4 is a visible warning; DASHED kept");
ok(/colour overrides/.test(r.doc.loss.join("|")) && /lineweight overrides/.test(r.doc.loss.join("|")), "colour and lineweight overrides reported");
ok(r.doc.layers.F && r.doc.layers.F.off === true, "frozen layer shown as off, reported");
for (const code of [2048, 128, 8192]) { let m = ""; try { D.toDoc(DB([ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } })]), code); } catch (e) { m = e.message; } ok(/DWG: file is damaged or not supported/.test(m) && m.includes(String(code)), "fatal read code " + code + " refused with its number"); }
{ let m = ""; try { D.toDoc(DB([]), 64); } catch (e) { m = e.message; } ok(/nothing could be read/.test(m), "no entities plus a read code is refused"); }
{ let m = ""; try { D.toDoc(null, 0); } catch (e) { m = e.message; } ok(/could not read/.test(m), "null database refused"); }
const hb = s => Uint8Array.from(Buffer.from(s)); ok(D.isHeader(hb("AC1015xxxx")) === "AC1015" && D.isHeader(hb("AC1032yy")) === "AC1032" && D.isHeader(hb("AC1009zz")) === false && D.isHeader(hb("0\nSECTION")) === false && D.isHeader(hb("AC10")) === false, "header detection: AC1012..AC1032 only, DXF text and R12 rejected");
// ---- INSERT / block mapping (synthetic decoded data) ----
{ const BLK = (name, ents, bp) => ({ name, handle: "B" + name.length + ents.length, basePoint: bp || { x: 0, y: 0, z: 0 }, entities: ents });
  const mk = (ents, blocks) => { const d = DB(ents); d.tables.BLOCK_RECORD.entries = d.tables.BLOCK_RECORD.entries.concat(blocks || []); return d; };
  const INS = (o) => ENT("INSERT", Object.assign({ name: "B1", insertionPoint: { x: 10, y: 20, z: 0 }, xScale: 1, yScale: 1, zScale: 1, rotation: 0, columnCount: 1, rowCount: 1, attribs: [] }, o));
  const b1 = BLK("B1", [ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 2, y: 0 } }), ENT("XLINE", {})], { x: 1, y: 0, z: 0 });
  let q = D.toDoc(mk([INS({ xScale: 2, yScale: 2, zScale: 2, rotation: Math.PI / 2 })], [b1]), 0);
  ok(q.doc.ents.length === 1 && q.doc.ents[0].t === "INSERT" && q.doc.ents[0].s === 2 && near(q.doc.ents[0].rot, 90) && q.doc.blocks.B1.base[0] === 1 && q.doc.blocks.B1.ents.length === 1 && q.doc.blocks.B1.ents[0].id === undefined, "INSERT scale 2 rotation 90 and block base point carried, block entities have no ids");
  ok(q.report.notCarriedInBlocks["in block B1: XLINE"] === 1 && /1 entities inside carried blocks not carried/.test(q.doc.loss.join("|")), "unsupported entity inside a carried block is listed as loss");
  const flat = C.loadDXF(C.toDXF(q.doc, { allowLoss: true })); ok(Object.keys(flat.blocks).join() === "B1" && flat.ents[0].t === "INSERT" && flat.ents[0].s === 2, "block and INSERT survive a DXF round trip");
  const bad = [[{ name: "BARC", xScale: 2, yScale: 1, zScale: 1 }, "non-uniform with an ARC in the block"], [{ xScale: 0, yScale: 1, zScale: 1 }, "zero scale"], [{ columnCount: 2 }, "array"], [{ name: "MISSING" }, "not found"]];
  bad.forEach(([o, w]) => { const r2 = D.toDoc(mk([INS(o)], [b1, BLK("BARC", [ENT("ARC", { center: { x: 0, y: 0, z: 0 }, radius: 1, startAngle: 0, endAngle: 1 })]), BLK("bad:name", [ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 0 } })])]), 0); ok(r2.doc.ents.length === 0 && r2.report.notCarriedTotal === 1 && (/ARC|zero/.test(w) || Object.keys(r2.doc.blocks).length === 0), "INSERT refused and listed: " + w); });
  /* 0.31.361: a block name with a character the saved format refuses is cleaned, not dropped - the name is a label. */
  { const rq = D.toDoc(mk([INS({ name: "bad:name" })], [BLK("bad:name", [ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 0 } })])]), 0);
    ok(rq.doc.ents.length === 1 && rq.report.notCarriedTotal === 0, "an INSERT whose block name has a refused character is carried, not dropped");
    ok(/block names were adjusted/.test(rq.doc.loss.join("|")), "and the rename is reported rather than silent"); }
  // non-uniform INSERT: expanded into plain geometry at the exact affine map (hand-computed expectations)
  { const bn = BLK("NU", [ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 2, y: 0 } }), ENT("CIRCLE", { center: { x: 1, y: 1, z: 0 }, radius: 1 }), ENT("LWPOLYLINE", { flag: 512, vertices: [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }] })], { x: 1, y: 0, z: 0 });
    const run = o => D.toDoc(mk([INS(Object.assign({ name: "NU", xScale: 2, yScale: 3, zScale: 1, rotation: Math.PI / 2 }, o))], [bn]), 0);
    let r = run({}); const E = r.doc.ents; ok(E.length === 3 && !E.some(e => e.t === "INSERT") && r.report.expandedInserts === 1 && r.report.mappedTotal === 1 && r.report.notCarriedTotal === 0, "non-uniform INSERT is expanded into 3 plain entities and counted");
    const L = E.find(e => e.t === "LINE"); ok(L && near(L.a[0], 10, 1e-9) && near(L.a[1], 18, 1e-9) && near(L.b[0], 10, 1e-9) && near(L.b[1], 22, 1e-9), "LINE lands at (10,18)-(10,22) (scale 2,3, rotation 90, base 1,0, insert 10,20)");
    const P = E.find(e => e.t === "PLINE"); ok(P && P.closed && near(P.pts[0][0], 10, 1e-9) && near(P.pts[0][1], 18 + 0, 1e-9) && near(P.pts[2][0], 7, 1e-9) && near(P.pts[2][1], 20 + 0, 1e-9) , "closed polyline vertices mapped");
    const EL = E.find(e => e.t === "ELLIPSE"); ok(EL && near(EL.c[0], 7, 1e-9) && near(EL.c[1], 20, 1e-9) && near(Math.hypot(EL.m[0], EL.m[1]), 3, 1e-9) && near(EL.ratio, 2 / 3, 1e-9), "CIRCLE becomes an ellipse: centre (7,20), semi-major 3, ratio 2/3");
    { const A = [[0, -3], [2, 0]]; let worst = 0; for (let k = 0; k < 24; k++) { const th = k * Math.PI / 12, px = EL.c[0] + A[0][0] * Math.cos(th) + A[0][1] * Math.sin(th), py = EL.c[1] + A[1][0] * Math.cos(th) + A[1][1] * Math.sin(th); const mj = Math.hypot(EL.m[0], EL.m[1]), ux = EL.m[0] / mj, uy = EL.m[1] / mj, dx = px - EL.c[0], dy = py - EL.c[1], u = dx * ux + dy * uy, v = -dx * uy + dy * ux; worst = Math.max(worst, Math.abs((u / mj) ** 2 + (v / (mj * EL.ratio)) ** 2 - 1)); } ok(worst < 1e-9, "24 mapped circle points all satisfy the ellipse equation (worst " + worst.toExponential(1) + ")"); }
    r = run({ extrusionDirection: { x: 0, y: 0, z: -1 } }); const L2 = r.doc.ents.find(e => e.t === "LINE"); ok(L2 && near(L2.a[0], -10, 1e-9) && near(L2.a[1], 18, 1e-9), "extrusion -1 mirrors x after the transform");
    r = run({ xScale: -2, yScale: 3, rotation: 0 }); const L3 = r.doc.ents.find(e => e.t === "LINE"); ok(L3 && near(L3.a[0], 10 + 2, 1e-9) && near(L3.a[1], 20, 1e-9) && near(L3.b[0], 10 - 2, 1e-9), "negative x scale mirrors about the base point");
    r = D.toDoc(mk([INS({ name: "NU", xScale: 1, yScale: 1e-12, zScale: 1 })], [bn]), 0); ok(r.doc.ents.every(e => e.t !== "ELLIPSE") && r.report.notCarriedTotal === 1, "a circle squashed to nothing is refused, nothing partial is kept");
    const sv = C.loadDXF(C.toDXF(run({}).doc, { allowLoss: true })); ok(sv.ents.length === 3 && sv.ents.some(e => e.t === "ELLIPSE"), "expanded geometry survives a DXF save and re-read"); }
  const nest = BLK("N1", [INS({ name: "B1" })]); q = D.toDoc(mk([INS({ name: "N1" })], [b1, nest]), 0); ok(q.doc.ents.length === 1 && q.doc.blocks.N1 && q.doc.blocks.N1.ents[0].t === "INSERT", "block holding a nested INSERT is carried with the nested reference (test_insertxf.js checks the geometry)");
  q = D.toDoc(mk([INS({ attribs: [{}, {}] })], [b1]), 0); ok(q.doc.ents.length === 1 && /2 attribute values on inserted blocks are not kept/.test(q.doc.loss.join("|")), "attribute values on an INSERT are reported, geometry kept");
  q = D.toDoc(mk([INS({ isVisible: false })], [b1]), 0); ok(q.doc.ents.length === 0, "hidden INSERT not carried");
    const MT = (o) => ENT("MTEXT", Object.assign({ handle: "C1", insertionPoint: { x: 5, y: 6, z: 0 }, textHeight: 2.5, rectWidth: 40, attachmentPoint: 1, drawingDirection: 5, text: "Hello\\Pworld \\Cx", lineSpacingStyle: 1, lineSpacing: 1, backgroundFill: 0, columnType: 0, direction: { x: 1, y: 0, z: 0 }, rotation: 0 }, o));
  /* 0.31.189 (owner's decision of 2026-12-12, in dwgimport.js): MTEXT is now DRAWN as TEXT and editable, and the
     original MTEXT record travels with the entity in _mt, so the export still writes MTEXT with its codes. The
     old expectation here was a raw record and no entity, which is no longer the behaviour. */
  q = D.toDoc(DB([MT({})]), 0); ok(q.doc.raw.length === 0 && q.doc.ents.length === 1 && q.doc.ents[0].t === "TEXT" && q.report.mappedTotal === 1 && q.report.notCarriedTotal === 0 && q.doc.ents[0]._mt.find(p => p[0] === 1)[1] === "Hello\\Pworld \\Cx", "MTEXT drawn as text with its original record kept in _mt, text and format codes unchanged");
  ok(/MTEXT are drawn at their insertion point/.test(q.doc.loss.join("|")), "the loss line says the MTEXT line layout on screen is approximate");
  ok(C.loadDXF(C.toDXF(q.doc, { allowLoss: true })).unsupported.MTEXT === 1, "the kept MTEXT is written back as an MTEXT record and re-read as one");
  { const e2 = q.doc.ents[0]; const keep = e2.s; e2.s = "Edited text"; const be = C.loadDXF(C.toDXF(q.doc, { allowLoss: true })); ok(be.ents.length === 1 && be.ents[0].t === "TEXT" && be.ents[0].s === "Edited text" && !(be.raw || []).length, "an edited text is written as TEXT, never as the old record"); e2.s = keep; }
  [[{ text: "x".repeat(251) }, "over 250 characters"], [{ rotation: 0.5 }, "rotated"], [{ direction: { x: 2, y: 0, z: 0 } }, "direction not unit"], [{ direction: { x: 0.6, y: 0, z: 0.8 } }, "direction out of plane"], [{ direction: { x: 0, y: 1, z: 0 }, rotation: 0.5 }, "rotation disagrees with direction"], [{ attachmentPoint: 12 }, "bad attachment"], [{ textHeight: 0 }, "zero height"]].forEach(([o, w]) => { const r4 = D.toDoc(DB([MT(o)]), 0); ok(r4.doc.raw.length === 0 && r4.doc.ents.length === 0 && r4.report.notCarriedTotal === 1, "MTEXT refused and listed, never flattened: " + w); });
  /* 0.31.361: an empty HATCH boundary is skipped quietly - it is nothing to carry, so it must not appear as a row in
     a list he reads as "things that went wrong". */
  { const rE = D.toDoc(DB([ENT("HATCH", { solidFill: 1, gradientFlag: 0, hatchStyle: 0, numberOfBoundaryPaths: 1, boundaryPaths: [{ boundaryPathTypeFlag: 1, numberOfEdges: 0, edges: [] }] })]), 0);
    ok(rE.doc.ents.length === 0 && rE.report.notCarriedTotal === 0 && rE.doc.raw.length === 0, "a HATCH with an empty boundary is skipped, not listed as not carried");
    ok(rE.report.emptyHatch === 1, "and it is counted quietly in the report's own counter (" + rE.report.emptyHatch + ")"); }
  /* 0.31.361: a background fill or columns are decoration on the string, so the text is carried and the decoration
     is reported. On his file that was 963 strings lost for a filled background. */
  { const r5 = D.toDoc(DB([MT({ backgroundFill: 1 })]), 0);
    ok(r5.doc.ents.length === 1 && r5.report.notCarriedTotal === 0 && r5.doc.ents[0].t === "TEXT", "MTEXT with a background fill is carried as text, not refused");
    ok(/background fill/.test(r5.doc.loss.join("|")), "and the fill is reported as not drawn, in the report"); }
  { const r6 = D.toDoc(DB([MT({ columnType: 2, columnCount: 3 })]), 0);
    ok(r6.doc.ents.length === 1 && r6.report.notCarriedTotal === 0, "MTEXT laid out in columns is carried as one block of text");
    ok(/columns/.test(r6.doc.loss.join("|")), "and the column layout is reported as not kept"); }
  { const c = Math.cos(Math.PI / 6), sn = Math.sin(Math.PI / 6); [[{ direction: { x: 0, y: 1, z: 0 } }, 0, 1], [{ direction: { x: c, y: sn, z: 0 }, rotation: Math.PI / 6 }, c, sn], [{ direction: { x: -1, y: 0, z: 0 }, rotation: Math.PI }, -1, 0]].forEach(([o, ex, ey]) => { const r5 = D.toDoc(DB([MT(o)]), 0); const P = r5.doc.ents[0] && r5.doc.ents[0]._mt; const g11 = P && P.find(p => p[0] === 11), g21 = P && P.find(p => p[0] === 21);
      ok(P && r5.report.notCarriedTotal === 0 && g11 && Math.abs(+g11[1] - ex) < 1e-9 && Math.abs(+g21[1] - ey) < 1e-9, "rotated MTEXT carried with its direction (group 11/21): " + ex.toFixed(3) + "," + ey.toFixed(3));
      const back = C.loadDXF(C.toDXF(r5.doc, { allowLoss: true })); const P2 = back.raw.find(r => r.type === "MTEXT").pairs; ok(Math.abs(+P2.find(p => p[0] === 11)[1] - ex) < 1e-9, "rotated MTEXT direction survives a DXF save and re-read"); }); }
  // SPLINE variants
  const SPL = (o) => ENT("SPLINE", Object.assign({ handle: "AB", flag: 9, degree: 3, numberOfKnots: 0, numberOfControlPoints: 0, knotTolerance: 1e-7, controlTolerance: 1e-7, fitTolerance: 1e-10, startTangent: { x: 1, y: 0, z: 0 }, endTangent: { x: 0, y: 1, z: 0 }, fitPoints: [{ x: 0, y: 0, z: 0 }, { x: 10, y: 0, z: 0 }, { x: 10, y: 10, z: 0 }] }, o));
  q = D.toDoc(DB([SPL({})]), 0); ok(q.doc.raw.length === 1 && q.report.mappedTotal === 1 && q.doc.raw[0].pairs.filter(p => p[0] === 10).length === 5 && q.doc.raw[0].pairs.filter(p => p[0] === 40).length === 9, "3 fit points: 5 control points and 9 knots");
  { const sp = q.doc.raw[0].pairs; const cx = sp.filter(p => p[0] === 10).map(p => +p[1]), cy = sp.filter(p => p[0] === 20).map(p => +p[1]); ok(near(cx[0], 0) && near(cy[0], 0) && near(cx[4], 10) && near(cy[4], 10), "spline control polygon starts and ends on the first and last fit point"); }
  [[{ flag: 1 }, "other flag"], [{ degree: 2 }, "degree 2"], [{ numberOfKnots: 5 }, "has knots"], [{ startTangent: { x: 0, y: 0, z: 0 } }, "zero tangent"], [{ fitPoints: [{ x: 0, y: 0, z: 0 }, { x: 0, y: 0, z: 0 }, { x: 1, y: 1, z: 0 }] }, "duplicate fit points"], [{ fitPoints: [{ x: 0, y: 0, z: 1 }, { x: 1, y: 0, z: 0 }] }, "z"], [{ fitPoints: [{ x: 0, y: 0, z: 0 }] }, "1 point"]].forEach(([o, w]) => { const r3 = D.toDoc(DB([SPL(o)]), 0); ok(r3.doc.raw.length === 0 && r3.report.notCarriedTotal === 1 && r3.doc.ents.length === 0, "SPLINE refused and listed: " + w); });
}
// ---- solid HATCH (synthetic decoded data; expected areas computed by hand) ----
{ const EDG = P => ({ boundaryPathTypeFlag: 1, numberOfEdges: P.length, edges: P.map((p, i) => { const q = P[(i + 1) % P.length]; return { type: 1, start: { x: p[0], y: p[1] }, end: { x: q[0], y: q[1] } }; }) });
  const PLB = (V, o) => Object.assign({ boundaryPathTypeFlag: 3, hasBulge: false, isClosed: true, numberOfVertices: V.length, vertices: V.map(v => ({ x: v[0], y: v[1], bulge: v[2] || 0 })) }, o);
  const HT = (paths, o) => ENT("HATCH", Object.assign({ handle: "D1", patternName: "SOLID", solidFill: 1, associativity: 0, numberOfBoundaryPaths: paths.length, boundaryPaths: paths, hatchStyle: 0, patternType: 1, transparency: 0, gradientFlag: 0 }, o));
  const SQ = [[0, 0], [10, 0], [10, 10], [0, 10]], area = (d, i) => d.areaOf(d.ents[i || 0].id)[0];
  let q = D.toDoc(DB([HT([EDG(SQ)])]), 0);
  ok(q.doc.ents.length === 1 && q.doc.ents[0].t === "HATCH" && q.doc.ents[0].pts.length === 4 && q.report.mappedTotal === 1 && q.report.mapped["HATCH (solid fill, one straight-edge boundary)"] === 1 && q.report.notCarriedTotal === 0, "solid HATCH, 4 straight edges (10 x 10): mapped to a native HATCH with 4 points");
  ok(near(area(q.doc), 100, 1e-9), "its area is 100 (10 x 10, by hand)");
  { const back = C.loadDXF(C.toDXF(q.doc, { allowLoss: true })); ok(back.ents.length === 1 && back.ents[0].t === "HATCH" && back.ents[0].pts.length === 4 && back.ents[0].pts.every((p, i) => near(p[0], SQ[i][0], 1e-6) && near(p[1], SQ[i][1], 1e-6)) && near(area(back), 100, 1e-6), "the HATCH survives a DXF save and re-read as a native HATCH (points within 1e-6, area 100)"); }
  q = D.toDoc(DB([HT([PLB([[0, 0], [6, 0], [0, 8]])])]), 0); ok(q.doc.ents.length === 1 && near(area(q.doc), 24, 1e-9), "polyline boundary 3 vertices (0,0) (6,0) (0,8): area 24 (by hand)");
  q = D.toDoc(DB([HT([EDG(SQ)], { associativity: 1, transparency: 50 })]), 0); ok(q.doc.ents.length === 1 && /HATCH association with its boundary objects is not kept/.test(q.doc.loss.join("|")) && /HATCH transparency is not kept/.test(q.doc.loss.join("|")), "association and transparency are reported as loss, geometry kept");
  q = D.toDoc(DB([HT([EDG(SQ)])]), 0); ok(q.doc.ents.length === 1 && /HATCH elevation is not exposed by the DWG decoder and is treated as 0 \(not verified\)/.test(q.doc.loss.join("|")), "a carried HATCH always lists that its elevation is unverified (decoder does not expose it), never silently assumed");
  q = D.toDoc(DB([HT([EDG(SQ)], { colorIndex: 1 })]), 0); ok(q.doc.ents.length === 1 && /colour overrides/.test(q.doc.loss.join("|")), "HATCH colour override reported (layer colour used)");
  const rev = SQ.slice().reverse(); q = D.toDoc(DB([HT([EDG(rev)])]), 0); ok(q.doc.ents.length === 1 && near(area(q.doc), 100, 1e-9), "clockwise boundary gives the same area (100)");
  const shuf = EDG(SQ); shuf.edges = [shuf.edges[0], shuf.edges[2], shuf.edges[1], shuf.edges[3]];
  const many = []; for (let i = 0; i < 2001; i++) { const a = 2 * Math.PI * i / 2001; many.push([100 * Math.cos(a), 100 * Math.sin(a)]); }
  const arcE = EDG(SQ); arcE.edges[1] = { type: 2, center: { x: 10, y: 5 }, radius: 5, startAngle: -Math.PI / 2, endAngle: Math.PI / 2, isCCW: true };
  const no = [["pattern fill, only solid fill is carried", HT([EDG(SQ)], { solidFill: 0 })], ["gradient fill", HT([EDG(SQ)], { gradientFlag: 1 })],
    ["boundary has arc segments (bulge)", HT([PLB([[0, 0], [10, 0, 0.5], [10, 10], [0, 10]])])], ["boundary polyline is not closed", HT([PLB(SQ, { isClosed: false })])], ["boundary has arc, ellipse or spline edges that could not be read", HT([{ boundaryPathTypeFlag: 1, numberOfEdges: 3, edges: [{ type: 2 }, { type: 1, start: { x: 0, y: 0 }, end: { x: 1, y: 0 } }, { type: 1, start: { x: 1, y: 0 }, end: { x: 0, y: 0 } }] }])],
    ["do not form a closed chain in file order", HT([shuf])], ["boundary crosses or touches itself", HT([PLB([[0, 0], [10, 10], [10, 0], [0, 10]])])], ["boundary crosses or touches itself", HT([PLB([[0, 0], [10, 0], [10, 10], [5, 0], [5, 10], [0, 10]])])],
    ["boundary crosses or touches itself", HT([PLB([[0, 0], [5, 0], [10, 0]])])], ["more than 2000 vertices", HT([PLB(many)])], ["bad coordinates", HT([EDG([[0, 0], [10, 0], [10, NaN], [0, 10]])])],
    ["boundary missing or unreadable", HT([], { numberOfBoundaryPaths: 0 })]];
  { const r8 = D.toDoc(DB([HT([EDG(SQ)], { extrusionDirection: { x: 0, y: 1, z: 0 } })]), 0); const H = r8.doc.ents.find(e => e.t === "HATCH");
    ok(H && r8.report.notCarriedTotal === 0 && r8.report.mappedTotal === 1, "a HATCH on a tilted plane is carried, not refused"); }
  no.forEach(([w, h]) => { const r2 = D.toDoc(DB([h]), 0); ok(r2.doc.ents.length === 0 && r2.report.notCarriedTotal === 1 && r2.report.mappedTotal === 0 && Object.keys(r2.report.notCarried).some(k => k.indexOf(w) >= 0) && /not carried into the drawing or the DXF you save/.test(r2.doc.loss.join("|")), "HATCH refused and listed with its reason: " + w); });
  q = D.toDoc(DB([HT([EDG(SQ)], { isVisible: false })]), 0); ok(q.doc.ents.length === 0 && q.report.notCarriedTotal === 1, "hidden HATCH not carried");
  { const d = DB([ENT("INSERT", { name: "BH", insertionPoint: { x: 0, y: 0, z: 0 }, xScale: 1, yScale: 1, zScale: 1, rotation: 0, columnCount: 1, rowCount: 1, attribs: [] })]); d.tables.BLOCK_RECORD.entries.push({ name: "BH", handle: "B9", basePoint: { x: 0, y: 0, z: 0 }, entities: [HT([EDG(SQ)]), ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 0 } })] });
    const r3 = D.toDoc(d, 0); ok(r3.doc.blocks.BH.ents.length === 2 && r3.doc.blocks.BH.ents.some(e => e.t === "HATCH" && e.pts.length === 4) && !Object.keys(r3.report.notCarriedInBlocks).length, "solid single-boundary HATCH inside a block is carried as block content");
    const bad = DB([ENT("INSERT", { name: "BH", insertionPoint: { x: 0, y: 0, z: 0 }, xScale: 1, yScale: 1, zScale: 1, rotation: 0, columnCount: 1, rowCount: 1, attribs: [] })]); bad.tables.BLOCK_RECORD.entries.push({ name: "BH", handle: "B9", basePoint: { x: 0, y: 0, z: 0 }, entities: [HT([EDG(SQ)], { solidFill: 0 }), HT([EDG(SQ), EDG(SQ)])] });
    const r4 = D.toDoc(bad, 0); ok(Object.keys(r4.report.notCarriedInBlocks).length === 1 && /pattern/.test(Object.keys(r4.report.notCarriedInBlocks)[0]) && r4.doc.blocks.BH && r4.doc.blocks.BH.raw.length === 1 && r4.doc.blocks.BH.raw[0].type === "HATCH" && r4.doc.blocks.BH.ents.length === 0, "pattern HATCH inside a block is refused and listed, the island HATCH is kept in the block as a raw record");
    const back = C.loadDXF(C.toDXF(r3.doc, { allowLoss: true })); ok(back.blocks.BH && back.blocks.BH.ents.some(e => e.t === "HATCH") && back.blocks.BH.ents.length === 2, "block with HATCH survives DXF save and re-read as a block"); }
  // HATCH with islands: kept as a raw DXF hatch with all paths, drawn view-only; anything unreadable is still refused and listed
  { const SQ2 = [[0, 0], [10, 0], [10, 10], [0, 10]], IS = [[2, 2], [4, 2], [4, 4], [2, 4]]; let r6 = D.toDoc(DB([HT([EDG(SQ2), EDG(IS)])]), 0);
    ok(r6.doc.raw.length === 1 && r6.doc.raw[0].type === "HATCH" && r6.doc.ents.length === 0 && r6.report.notCarriedTotal === 0 && r6.report.mappedTotal === 1, "HATCH with one island is carried as a kept hatch");
    const Pp = r6.doc.raw[0].pairs; ok(Pp.find(p => p[0] === 91)[1] === 2 && Pp.filter(p => p[0] === 92).length === 2 && Pp.filter(p => p[0] === 93).map(p => p[1]).join() === "4,4", "both boundary paths are written (91=2, two 92, 93=4,4)");
    const rg = C.rawGeom(r6.doc); ok(rg.hatch === 1 && rg.skipped === 0 && rg.items[0].loops.length === 2 && rg.items[0].solid, "view-only drawing reads both loops");
    const bk = C.loadDXF(C.toDXF(r6.doc, { allowLoss: true })); ok(bk.unsupported.HATCH === 1 && C.rawGeom(bk).items[0].loops.length === 2, "survives a DXF save and re-read with both loops");
    r6 = D.toDoc(DB([HT([EDG(SQ2), EDG(IS), EDG([[6, 6], [8, 6], [8, 8], [6, 8]])])]), 0); ok(r6.doc.raw.length === 1 && C.rawGeom(r6.doc).items[0].loops.length === 3, "two islands");
    r6 = D.toDoc(DB([HT([PLB([[0, 0], [10, 0, 0.5], [10, 10], [0, 10]]), EDG(IS)])]), 0); ok(r6.doc.raw.length === 1 && r6.doc.raw[0].pairs.some(p => p[0] === 42 && Math.abs(+p[1] - 0.5) < 1e-12), "island hatch with a bulged outer boundary keeps the bulge");
    [["pattern fill", HT([EDG(SQ2), EDG(IS)], { solidFill: 0 })], ["hatch style other than normal", HT([EDG(SQ2), EDG(IS)], { hatchStyle: 1 })], ["a self-crossing island", HT([EDG(SQ2), PLB([[1, 1], [3, 3], [3, 1], [1, 3]])])], ["a non-closed edge chain", HT([EDG(SQ2), { boundaryPathTypeFlag: 1, numberOfEdges: 3, edges: [{ type: 1, start: { x: 1, y: 1 }, end: { x: 2, y: 1 } }, { type: 1, start: { x: 2, y: 1 }, end: { x: 2, y: 2 } }, { type: 1, start: { x: 5, y: 5 }, end: { x: 1, y: 1 } }] }])], ["an arc edge island", HT([EDG(SQ2), { boundaryPathTypeFlag: 1, numberOfEdges: 3, edges: [{ type: 2 }, { type: 1, start: { x: 0, y: 0 }, end: { x: 1, y: 1 } }, { type: 1, start: { x: 1, y: 1 }, end: { x: 0, y: 0 } }] }])]].forEach(([w, h]) => { const r7 = D.toDoc(DB([h]), 0); ok(r7.doc.raw.length === 0 && r7.report.notCarriedTotal === 1 && Object.keys(r7.report.notCarried).some(k => /several boundary paths|pattern|tilted|plane/.test(k)), "island HATCH refused and listed: " + w); }); }
  /* 0.31.361: a boundary made of arc, ellipse and spline edges is flattened to a polyline at a recorded tolerance.
     The field names are the ones a DWG written by libredwg's dwgwrite and read back by the decoder really has. */
  { const mkE = t => { const E = EDG(SQ); E.edges[1] = t; return E; };
    const rArc = D.toDoc(DB([HT([mkE({ type: 2, center: { x: 10, y: 5 }, radius: 5, startAngle: -Math.PI / 2, endAngle: Math.PI / 2, counterClockWise: true })])]), 0);
    const H1 = rArc.doc.ents.find(e => e.t === "HATCH");
    ok(H1 && H1.pts.length > 10 && rArc.report.notCarriedTotal === 0, "a HATCH with an arc edge is carried as a flattened boundary (" + (H1 ? H1.pts.length : 0) + " points)");
    ok(/chord tolerance/.test(rArc.doc.loss.join("|")), "and the flattening tolerance is recorded in the report");
    const rEll = D.toDoc(DB([HT([mkE({ type: 3, center: { x: 10, y: 5 }, majorAxisEndPoint: { x: 0, y: -5 }, minorToMajorRatio: 0.5, startAngle: 0, endAngle: Math.PI, counterClockWise: true })])]), 0);
    ok(rEll.doc.ents.some(e => e.t === "HATCH" && e.pts.length > 10), "a HATCH with an ellipse edge is carried the same way");
    const rSp = D.toDoc(DB([HT([mkE({ type: 4, degree: 3, fitPoints: [{ x: 10, y: 0 }, { x: 14, y: 5 }, { x: 10, y: 10 }] })])]), 0);
    ok(rSp.doc.ents.some(e => e.t === "HATCH" && e.pts.length > 3), "a HATCH with a spline edge is carried when its fit points are there"); }
}
// ---- POINT kept as a raw record (synthetic) ----
{ const PT = o => ENT("POINT", Object.assign({ handle: "E1", position: { x: 3, y: 4, z: 5 }, thickness: 0, angle: 0 }, o));
  let q = D.toDoc(DB([PT({})]), 0); const pr = q.doc.raw[0];
  ok(q.doc.raw.length === 1 && q.doc.ents.length === 0 && q.report.mappedTotal === 1 && pr.type === "POINT" && pr.pairs.find(p => p[0] === 10)[1] === "3" && pr.pairs.find(p => p[0] === 20)[1] === "4" && pr.pairs.find(p => p[0] === 30)[1] === "5" && !pr.pairs.some(p => p[0] === 39 || p[0] === 50), "POINT (3,4,5): raw POINT record with x, y and z kept exactly (z not flattened)");
  ok(/POINT entities are kept in the DXF as POINT records but are not drawn or edited here/.test(q.doc.loss.join("|")) && /PDMODE, PDSIZE/.test(q.doc.loss.join("|")), "loss line says not drawn or edited and display style not carried");
  /* 0.31.189: the DXF reader now draws a POINT as an entity instead of keeping it raw, so the round trip returns
     the entity with its coordinates and Z. The old expectation was a raw POINT record. */
  { const back = C.loadDXF(C.toDXF(q.doc, { allowLoss: true })); ok(back.ents.length === 1 && back.ents[0].t === "POINT" && back.ents[0].p[0] === 3 && back.ents[0].p[1] === 4 && back.ents[0].z === 5, "POINT survives a DXF save and re-read with the same coordinates"); }
  q = D.toDoc(DB([PT({ thickness: 2.5 })]), 0); ok(+q.doc.raw[0].pairs.find(p => p[0] === 39)[1] === 2.5, "thickness kept as group 39");
  [[{ position: { x: NaN, y: 0, z: 0 } }, "bad coordinates"], [{ position: { x: 1e12, y: 0, z: 0 } }, "bad coordinates"], [{ angle: 0.5 }, "non-zero UCS angle"], [{ isVisible: false }, "hidden"]].forEach(([o, w]) => { const r2 = D.toDoc(DB([PT(o)]), 0); ok(r2.doc.raw.length === 0 && r2.report.notCarriedTotal === 1 && r2.report.mappedTotal === 0, "POINT refused and listed: " + w); });
}
// ---- independent fixtures: ezdxf 1.4.5 results and the public sample DXF (independent_fixtures.json, made by an ezdxf script, no DWG data) ----
{ const FX = JSON.parse(fs.readFileSync(path.join(__dirname, "independent_fixtures.json"), "utf8"));
  FX.splines.forEach((sp, k) => { const fit = D._splineFit(sp.fit, sp.d0, sp.d1); const sc = Math.max(1, ...sp.ctrl.flat().map(Math.abs));
    ok(fit && fit.ctrl.length === sp.ctrl.length && fit.ctrl.every((c, i) => near(c[0], sp.ctrl[i][0], 1e-7 * sc) && near(c[1], sp.ctrl[i][1], 1e-7 * sc)), "spline fixture " + (k + 1) + " (" + sp.fit.length + " fit points): control points equal ezdxf's fit_points_to_cad_cv (rel 1e-7)");
    if (fit) { const n = sp.fit.length; let L = 0; const t = [0]; for (let i = 1; i < n; i++) { L += Math.hypot(sp.fit[i][0] - sp.fit[i - 1][0], sp.fit[i][1] - sp.fit[i - 1][1]); t.push(L); }
      ok(fit.knots.length === n + 6 && fit.knots.slice(0, 4).every(v => v === 0) && fit.knots.slice(-4).every(v => near(v, L, 1e-9 * L)) && t.slice(1, n - 1).every((v, i) => near(fit.knots[4 + i], v, 1e-9 * L)) && near(fit.ctrl[0][0], sp.fit[0][0], 1e-9 * sc) && near(fit.ctrl[n + 1][1], sp.fit[n - 1][1], 1e-9 * sc), "spline fixture " + (k + 1) + ": knots are the clamped chord-length set, curve starts and ends on the first and last fit point"); } });
  const BLKR = (ents, bp) => ({ name: "BLK", handle: "B1", basePoint: { x: bp[0], y: bp[1], z: 0 }, entities: ents });
  const R = Math.PI / 180;
  FX.inserts.forEach((c, k) => { const be = [ENT("LINE", { startPoint: { x: 1, y: 2 }, endPoint: { x: 4, y: 6 } }), ENT("CIRCLE", { center: { x: 3, y: -1 }, radius: 2.5 }), ENT("ARC", { center: { x: 0, y: 0 }, radius: 4, startAngle: 20 * R, endAngle: 110 * R }), ENT("LWPOLYLINE", { flag: 0, vertices: [{ x: 0, y: 0, bulge: 0.5 }, { x: 5, y: 0, bulge: 0 }, { x: 5, y: 3, bulge: -0.25 }] }), ENT("TEXT", { startPoint: { x: 2, y: 2 }, textHeight: 1.5, text: "AB", rotation: 10 * R })];
    const d = DB([ENT("INSERT", { name: "BLK", insertionPoint: { x: c.ip[0], y: c.ip[1], z: 0 }, xScale: c.scale, yScale: c.scale, zScale: c.scale, rotation: c.rot * R, columnCount: 1, rowCount: 1, attribs: [] })]); d.tables.BLOCK_RECORD.entries.push(BLKR(be, c.base));
    const q = D.toDoc(d, 0); const id = q.doc.ents.find(e => e.t === "INSERT").id; q.doc.explode(id); const got = q.doc.ents; const ex = c.expected; const ang = (a, b) => { const x = ((a - b) % 360 + 360) % 360; return Math.min(x, 360 - x) < 1e-6; };
    const sc = Math.max(1, ...ex.flatMap(e => [].concat(e.a || [], e.b || [], e.c || [], e.p || [], (e.pts || []).flat()))) ;
    const e1 = got.find(e => e.t === "LINE"), e2 = got.find(e => e.t === "CIRCLE"), e3 = got.find(e => e.t === "ARC"), e4 = got.find(e => e.t === "PLINE"), e5 = got.find(e => e.t === "TEXT"); const x1 = ex.find(e => e.t === "LINE"), x2 = ex.find(e => e.t === "CIRCLE"), x3 = ex.find(e => e.t === "ARC"), x4 = ex.find(e => e.t === "PLINE"), x5 = ex.find(e => e.t === "TEXT"); const T = 1e-9 * sc;
    ok(got.length === 5 && near(e1.a[0], x1.a[0], T) && near(e1.a[1], x1.a[1], T) && near(e1.b[0], x1.b[0], T) && near(e1.b[1], x1.b[1], T), "insert case " + (k + 1) + " (scale " + c.scale + ", rot " + c.rot + ", base " + c.base + "): LINE equals ezdxf's transformed LINE");
    ok(near(e2.c[0], x2.c[0], T) && near(e2.c[1], x2.c[1], T) && near(e2.r, x2.r, T), "insert case " + (k + 1) + ": CIRCLE centre and radius equal ezdxf's");
    ok(near(e3.c[0], x3.c[0], T) && near(e3.c[1], x3.c[1], T) && near(e3.r, x3.r, T) && ang(e3.a0, x3.a0) && ang(e3.a1, x3.a1), "insert case " + (k + 1) + ": ARC centre, radius and angles equal ezdxf's");
    ok(e4.pts.every((p, i) => near(p[0], x4.pts[i][0], T) && near(p[1], x4.pts[i][1], T)) && e4.bul.every((b, i) => near(b, x4.bul[i], 1e-12)), "insert case " + (k + 1) + ": polyline vertices and bulges equal ezdxf's");
    ok(near(e5.p[0], x5.p[0], T) && near(e5.p[1], x5.p[1], T) && near(e5.h, x5.h, T) && ang(e5.rot || 0, x5.rot), "insert case " + (k + 1) + ": TEXT position, height and rotation equal ezdxf's"); });
  const BL = FX.sample_blocks, SI = FX.sample_inserts; ok(SI.length === 10 && SI.filter(e => e.sx === e.sy && e.sx === 1).length === 9, "the sample DXF lists 10 INSERTs, 9 uniform with scale 1 (the 10th is the mirrored one)");
  FX.sample_blocks && ok(BL.bloko.ents.length === 4 && BL.CIRKLO_PUNKTOJ.ents.length === 1, "sample DXF blocks: bloko 4 LINE, CIRKLO_PUNKTOJ 1 CIRCLE (POINTs not listed)"); }
/* 0.31.360: the tilted drawing plane. The owner's Revit export lost every entity to it - 38,655 of them carried an
   extrusion direction and each was refused. An entity on a tilted plane is now projected into the drawing plane. */
{ const T = (t, o) => ENT(t, Object.assign({ extrusionDirection: { x: 0, y: 0, z: -1 } }, o));
  let r9 = D.toDoc(DB([T("LINE", { startPoint: { x: 10, y: 20, z: 0 }, endPoint: { x: 12, y: 24, z: 0 } })]), 0);
  const L = r9.doc.ents[0];
  ok(r9.report.notCarriedTotal === 0 && L && L.t === "LINE" && near(L.a[0], -10) && near(L.a[1], 20) && near(L.b[0], -12) && near(L.b[1], 24),
    "extrusion 0,0,-1: LINE carried, projected with x negated (the arbitrary-axis rule)");
  ok(/tilted plane/.test(r9.report.approximated.join("|")), "the tilt is reported as one approximation line, not as a refusal");
  const n45 = Math.hypot(0, 0.6, 0.8);
  const T2 = (t, o) => ENT(t, Object.assign({ extrusionDirection: { x: 0, y: 0.6 / n45, z: 0.8 / n45 } }, o));
  r9 = D.toDoc(DB([T2("LINE", { startPoint: { x: 10, y: 5, z: 0 }, endPoint: { x: 0, y: 0, z: 0 } }), T2("CIRCLE", { center: { x: 0, y: 0, z: 0 }, radius: 2 }), T2("ARC", { center: { x: 0, y: 0, z: 0 }, radius: 3, startAngle: 0, endAngle: Math.PI / 2 }), T2("TEXT", { startPoint: { x: 4, y: 6, z: 0 }, textHeight: 1, text: "P1" })]), 0);
  const E9 = r9.doc.ents;
  const L9 = E9.find(e => e.t === "LINE");
  ok(r9.report.notCarriedTotal === 0 && L9 && near(L9.a[0], -10) && near(L9.a[1], -4, 1e-9), "a 0.6/0.8 tilted plane: Az=(0,0.6,0.8) gives Ax=(-1,0,0), Ay=(0,-0.8,0.6), so (10,5) lands at (-10,-4), hand-computed");
  const EL9 = E9.filter(e => e.t === "ELLIPSE");
  ok(EL9.length === 2, "the circle and the arc on that plane are carried as ELLIPSES, not as sampled polylines (" + EL9.length + " of 2)");
  { /* exact, not fitted: with Az=(0,0.6,0.8) the plane axes project to lengths 1 and 0.8, so a radius-2 circle
       becomes an ellipse with semi-axes 2 and 1.6 - and its area equals the projected area pi*r^2*|nz|. */
    const E0 = EL9.find(e => Math.abs(Math.hypot(e.m[0], e.m[1]) - 2) < 1e-9);
    ok(E0 && near(E0.ratio, 0.8, 1e-12) && near(Math.hypot(E0.m[0], E0.m[1]), 2, 1e-12), "the tilted circle is a true ellipse: semi-major 2, ratio 0.8, exact");
    const area = Math.PI * Math.hypot(E0.m[0], E0.m[1]) ** 2 * E0.ratio, want = Math.PI * 4 * 0.8;
    ok(near(area, want, 1e-9), "its area is the projected area exactly (" + area.toFixed(9) + " vs " + want.toFixed(9) + "), not short by a polyline");
    ok(Array.isArray(E0.n) && near(E0.n[2], 0.8, 1e-12), "the entity carries the plane it came from (n = 0,0.6,0.8)");
    let worst = 0; for (let k = 0; k < 32; k++) { const t = k * Math.PI / 16; const P = [2 * Math.cos(t) * -1, 2 * Math.sin(t) * -0.8]; const dx = P[0] - E0.c[0], dy = P[1] - E0.c[1]; const mj = Math.hypot(E0.m[0], E0.m[1]), ux = E0.m[0] / mj, uy = E0.m[1] / mj; const u = dx * ux + dy * uy, v = -dx * uy + dy * ux; worst = Math.max(worst, Math.abs((u / mj) ** 2 + (v / (mj * E0.ratio)) ** 2 - 1)); }
    ok(worst < 1e-9, "32 points of the projected circle all lie on that ellipse (worst " + worst.toExponential(1) + ")"); }
  { const EA = EL9.find(e => Math.abs(Math.hypot(e.m[0], e.m[1]) - 3) < 1e-9);
    const at = u => [EA.c[0] + EA.m[0] * Math.cos(u) - EA.m[1] * EA.ratio * Math.sin(u), EA.c[1] + EA.m[1] * Math.cos(u) + EA.m[0] * EA.ratio * Math.sin(u)];
    const P0 = at(EA.p0), P1 = at(EA.p1);
    ok(near(P0[0], -3, 1e-9) && near(P0[1], 0, 1e-9), "the arc's start parameter lands exactly on the projected start point (-3,0)");
    ok(near(P1[0], 0, 1e-9) && near(P1[1], -2.4, 1e-9), "the arc's end parameter lands exactly on the projected end point (0,-2.4)"); }
  const X9 = E9.find(e => e.t === "TEXT");
  ok(X9 && near(X9.p[0], -4, 1e-9) && near(X9.p[1], -4.8, 1e-9), "TEXT on that plane is placed at its projected point (4,6) -> (-4,-4.8)");
  /* an ellipse on the same tilted plane: exact by conjugate diameters, not sampled */
  { const E9b = D.toDoc(DB([T2("ELLIPSE", { center: { x: 0, y: 0, z: 0 }, majorAxisEndPoint: { x: 4, y: 0, z: 0 }, axisRatio: 0.5, startAngle: 0, endAngle: Math.PI * 2 })]), 0);
    const EL = E9b.doc.ents[0];
    ok(EL && EL.t === "ELLIPSE" && E9b.report.notCarriedTotal === 0, "an ELLIPSE on a tilted plane is carried as an ELLIPSE, not a polyline");
    ok(EL && near(Math.hypot(EL.m[0], EL.m[1]), 4, 1e-9) && near(EL.ratio, 0.4, 1e-9), "its semi-major is 4 and ratio 0.4 (the plane squashes y by 0.8): exact");
    ok(EL && Array.isArray(EL.n) && near(EL.n[1], 0.6, 1e-12), "the ellipse keeps the plane it came from");
    let worst = 0; const mj = Math.hypot(EL.m[0], EL.m[1]), ux = EL.m[0] / mj, uy = EL.m[1] / mj;
    for (let k = 0; k < 24; k++) { const t = k * Math.PI / 12, P = [-4 * Math.cos(t), -1.6 * Math.sin(t)]; /* the projected ellipse point, hand-computed */
      const dx = P[0] - EL.c[0], dy = P[1] - EL.c[1], u = dx * ux + dy * uy, v = -dx * uy + dy * ux;
      worst = Math.max(worst, Math.abs((u / mj) ** 2 + (v / (mj * EL.ratio)) ** 2 - 1)); }
    ok(worst < 1e-9, "24 projected ellipse points all lie on the carried ellipse (worst " + worst.toExponential(1) + ")"); }
  r9 = D.toDoc(DB([T2("POINT", { position: { x: 10, y: 5, z: 0 } })]), 0);
  ok(r9.report.notCarriedTotal === 0 && r9.doc.raw.length === 1 && r9.doc.raw[0].pairs.some(p => p[0] === 10 && p[1] === "-10"), "a POINT on a tilted plane is kept in the DXF at its projected coordinates");
}
// MTEXT on a tilted plane (outside review finding, reproduced with decoder-shaped input): it used to be written without its extrusion, so other CAD placed it wrongly. Now refused and counted, like the other entities.
{ const mt = o => ENT("MTEXT", Object.assign({ insertionPoint: { x: 1, y: 2, z: 0 }, textHeight: 2, text: "hi", rectWidth: 10, lineSpacing: 1, direction: { x: 1, y: 0, z: 0 }, attachmentPoint: 1, drawingDirection: 1, lineSpacingStyle: 1, rotation: 0 }, o));
  /* 0.31.189: MTEXT is drawn as TEXT with its record in _mt (owner's decision of 2026-12-12), so these checks
     look at the entity's record instead of doc.raw. The plane still travels inside that record. */
  let q = D.toDoc(DB([mt({})]), 0); ok(q.doc.ents.length === 1 && q.doc.ents[0].t === "TEXT" && !!q.doc.ents[0]._mt && q.report.mappedTotal === 1, "MTEXT in the drawing plane is carried as text with its record");
  q = D.toDoc(DB([mt({ extrusionDirection: { x: 0, y: 0, z: -1 } })]), 0); ok(q.doc.ents.length === 1 && q.report.mappedTotal === 1 && q.report.notCarriedTotal === 0 && q.doc.ents[0]._mt.some(p => p[0] === 230 && p[1] === "-1"), "MTEXT with extrusion 0,0,-1 keeps its plane in the record, not dropped");
  q = D.toDoc(DB([mt({ extrusionDirection: { x: 1, y: 0, z: 0 } })]), 0); ok(q.doc.ents.length === 1 && q.report.notCarriedTotal === 0 && q.doc.ents[0]._mt.some(p => p[0] === 210 && p[1] === "1"), "MTEXT with extrusion 1,0,0 keeps its plane in the record");
  { const bk = C.loadDXF(C.toDXF(q.doc, { allowLoss: true })); ok(bk.raw.length === 1 && bk.raw[0].type === "MTEXT" && bk.raw[0].pairs.some(p => p[0] === 210 && p[1] === "1"), "tilted MTEXT survives a DXF save and re-read as raw with its plane"); }
  q = D.toDoc(DB([mt({ insertionPoint: { x: 1, y: 2, z: 5 } })]), 0); ok(q.doc.ents.length === 1 && /non-zero Z, flattened/.test(q.doc.loss.join("|")), "MTEXT at Z 5 is carried flat and the Z is reported");
  q = D.toDoc(DB([ENT("LWPOLYLINE", { vertices: [{ x: 0, y: 0 }, { x: 1, y: 0 }], flag: 0, elevation: 3 })]), 0); ok(q.doc.ents.length === 1 && /LWPOLYLINE elevation not kept/.test(q.doc.loss.join("|")), "LWPOLYLINE elevation is reported (decoder-shaped input)"); }
if (!process.env.DWG_VENDOR || !process.env.DWG_FIXTURES) { console.log("SKIP part 2 (set DWG_VENDOR and DWG_FIXTURES): decoder and real-file tests not run"); console.log(fail ? "FAIL " + fail : "ALL OK (part 1 only) " + pass + " PASS"); process.exit(fail ? 1 : 0); }
(async () => {
  const { LibreDwg } = await import(path.join(process.env.DWG_VENDOR, "package/dist/libredwg-web.js")); const lib = await LibreDwg.create(path.join(process.env.DWG_VENDOR, "package/wasm/")); const w = lib.wasmInstance;
  const read = u8 => { w.FS.writeFile("tmp.dwg", u8); try { const x = w.dwg_read_file("tmp.dwg"); return { data: x.data, error: x.error }; } finally { w.FS.unlink("tmp.dwg"); } };
  const exp = { LINE: 8, ARC: 2, ELLIPSE: 1, TEXT: 2, PLINE: 11 }; const vers = { "example_2000.dwg": "AC1015", "example_2004.dwg": "AC1018", "example_2007.dwg": "AC1021", "example_2010.dwg": "AC1024", "example_2013.dwg": "AC1027", "example_2018.dwg": "AC1032" };
  for (const f in vers) { const buf = fs.readFileSync(path.join(process.env.DWG_FIXTURES, f)); ok(D.isHeader(buf) === vers[f], f + " header " + vers[f]);
    const x = read(buf); const db = lib.convert(x.data); const res = D.toDoc(db, x.error); const rp = res.report, doc = res.doc;
    ok(rp.total === 67 && rp.mappedTotal + rp.notCarriedTotal === 67, f + ": 67 entities, mapped " + rp.mappedTotal + " + not carried " + rp.notCarriedTotal + " = 67");
    ok(rp.mapped.LINE === 8 && rp.mapped.ARC === 2 && rp.mapped.LWPOLYLINE === 11 && rp.mapped.ELLIPSE === 1 && rp.mapped.TEXT === 2, f + ": mapped LINE 8, ARC 2, LWPOLYLINE 11, ELLIPSE 1, TEXT 2");
    ["XLINE", "RAY", "3DSOLID", "MLINE", "MULTILEADER", "ACAD_TABLE"].forEach(k => ok(Object.keys(rp.notCarried).some(n => n === k), f + ": not carried lists " + k));
    ok(Object.keys(rp.notCarried).some(n => /^DIMENSION \(/.test(n)), f + ": the DIMENSION entities that cannot be kept are listed with a reason (4 linear/aligned are carried, see test_dimension.js)");
    ok(rp.notCarried["HATCH (pattern fill, only solid fill is carried)"] === 1 && !rp.mapped["HATCH (solid fill, one straight-edge boundary)"], f + ": the sample HATCH is a pattern fill (ANGLE), listed as not carried with that reason");
    { const rd2 = path.join(process.env.DWG_FIXTURES, "..", "ref_dxf", f.replace(".dwg", ".dxf")); const pr = doc.raw.filter(r => r.type === "POINT"); const g = (r, k) => r.pairs.find(q => q[0] === k)[1];
      ok(rp.mapped["POINT (kept in the DXF as a POINT record with its Z, not drawn or editable here)"] === 1 && pr.length === 1 && doc.unsupported.POINT === 1, f + ": the 1 model-space POINT is kept as a raw POINT record");
      if (fs.existsSync(rd2)) { const L = fs.readFileSync(rd2, "utf8").split(/\r?\n/).map(x => x.trim()); const a0 = L.indexOf("ENTITIES"), b0 = L.indexOf("ENDSEC", a0); let k = -1; for (let i = a0; i < b0; i++) if (L[i] === "POINT" && L[i - 1] === "0") { k = i; break; }
        const v = c => +L[L.indexOf(c, L.indexOf("AcDbPoint", k)) + 1]; ok(k > 0 && near(+g(pr[0], 10), v("10"), 1e-9) && near(+g(pr[0], 20), v("20"), 1e-9) && near(+g(pr[0], 30), v("30"), 1e-9), f + ": POINT x, y, z equal the values in LibreDWG's own DXF conversion (same decoder family: consistency check, not an independent oracle)"); } }
    { const hh = db.entities.filter(e => e.type === "HATCH"); const shoe = P => { let a = 0; P.forEach((p, i) => { const q = P[(i + 1) % P.length]; a += p[0] * q[1] - q[0] * p[1]; }); return Math.abs(a) / 2; };
      const forced = D.toDoc(DB([Object.assign({}, hh[0], { solidFill: 1, ownerBlockRecordSoftId: "1F", layer: "A" })]), 0); const fe = forced.doc.ents[0];
      ok(hh.length === 1 && fe && fe.t === "HATCH" && fe.pts.length === 6 && forced.report.mappedTotal === 1, f + ": the real decoded boundary (6 straight edges) maps to a 6-point HATCH when its fill is forced to solid in memory (boundary mapping test only; the file itself is not solid)");
      const rd = path.join(process.env.DWG_FIXTURES, "..", "ref_dxf", f.replace(".dwg", ".dxf"));
      if (fs.existsSync(rd)) { const L = fs.readFileSync(rd, "utf8").split(/\r?\n/).map(x => x.trim()); const i0 = L.findIndex((x, k) => x === "HATCH" && L[k - 1] === "0"); const i93 = L.indexOf("93", i0), i97 = L.indexOf("97", i93); const xs = [], ys = [];
        for (let k = i93; k < i97; k += 2) { if (L[k] === "10") xs.push(+L[k + 1]); if (L[k] === "20") ys.push(+L[k + 1]); }
        const ref = xs.map((x, q) => [x, ys[q]]); ok(ref.length === 6 && near(shoe(fe.pts), shoe(ref), 1e-3), f + ": area of the forced-solid HATCH equals the area from the edge start points in LibreDWG's own DXF conversion of the same file (same decoder family: a consistency check, not an independent oracle)"); }
    }
    ok(rp.expandedInserts === 1 && !Object.keys(rp.notCarried).some(n => /^INSERT/.test(n)) && /1 INSERTs with non-uniform scale were expanded/.test(doc.loss.join("|")) && Object.keys(rp.notCarried).some(n => /^SPLINE \(.*end tangent that is missing/.test(n)), f + ": the non-uniform INSERT is expanded and counted, the spline without a start tangent is listed with its reason");
    const ins = doc.ents.filter(e => e.t === "INSERT"), dins = db.entities.filter(e => e.type === "INSERT" && e.xScale === e.yScale && e.xScale > 0);
    ok(rp.mapped.INSERT === 9 && ins.length === 9 && dins.length === 9 && ins.every((e, i) => e.name === dins[i].name && near(e.p[0], dins[i].insertionPoint.x, 1e-9) && near(e.p[1], dins[i].insertionPoint.y, 1e-9) && e.s === 1 && e.rot === 0), f + ": 9 INSERTs mapped, name and insertion point equal the decoded values (checked all)");
    ok(Object.keys(doc.blocks).sort().join() === "CIRKLO_PUNKTOJ,bloko" && doc.blocks.bloko.ents.length === 4 && doc.blocks.bloko.ents.every(e => e.t === "LINE") && doc.blocks.CIRKLO_PUNKTOJ.ents.length === 1 && doc.blocks.CIRKLO_PUNKTOJ.ents[0].t === "CIRCLE" && near(doc.blocks.CIRKLO_PUNKTOJ.ents[0].r, 130.0490046078758, 1e-9), f + ": blocks bloko (4 LINE) and CIRKLO_PUNKTOJ (1 CIRCLE) carried");
    { const FXd = JSON.parse(fs.readFileSync(path.join(__dirname, "independent_fixtures.json"), "utf8")); const uni = FXd.sample_inserts.filter(e => e.sx === e.sy && e.sx > 0);
      ok(uni.length === 9 && ins.every((e, i) => e.name === uni[i].name && near(e.p[0], uni[i].p[0], 1e-6) && near(e.p[1], uni[i].p[1], 1e-6) && near(e.rot, uni[i].rot, 1e-9) && e.s === uni[i].sx && e.layer === uni[i].layer), f + ": the 9 imported INSERTs equal the sample DXF's INSERTs (name, point, rotation, scale, layer)");
      const bl = doc.blocks.bloko, bd = FXd.sample_blocks.bloko; ok(near(bl.base[0], bd.base[0]) && near(bl.base[1], bd.base[1]) && bl.ents.every((e, i) => near(e.a[0], bd.ents[i].a[0], 1e-6) && near(e.b[1], bd.ents[i].b[1], 1e-6)) && near(doc.blocks.CIRKLO_PUNKTOJ.ents[0].r, FXd.sample_blocks.CIRKLO_PUNKTOJ.ents[0].r, 1e-6), f + ": block base point and geometry equal the sample DXF's block definitions"); }
    { const FXm = JSON.parse(fs.readFileSync(path.join(__dirname, "independent_fixtures.json"), "utf8")).sample_mtext; const mt = doc.raw.filter(r => r.type === "MTEXT"); const pr = mt[0] && mt[0].pairs.slice(1);
      ok(mt.length === 1 && doc.unsupported.MTEXT === 1 && pr.length === FXm.length && pr.every((q, i) => String(q[0]) === FXm[i][0] && (isNaN(+FXm[i][1]) || FXm[i][0] === "5" ? String(q[1]) === FXm[i][1] : near(+q[1], +FXm[i][1], 1e-9))) && /\\PAlia linio/.test(pr.find(q => q[0] === 1)[1]), f + ": 1 MTEXT kept; its DXF group codes and values equal the AutoCAD-written sample DXF record (text with \\P kept verbatim)"); }
    ok(rp.rawInBlocks === 12 && doc.blocks.CIRKLO_PUNKTOJ.raw.length === 12 && !rp.notCarriedInBlocks["in block CIRKLO_PUNKTOJ: POINT"] && rp.notCarriedInBlocks["in block bloko: ATTDEF (attribute definition)"] === 1 && /1 entities inside carried blocks not carried/.test(doc.loss.join("|")) && /12 MTEXT, SPLINE, HATCH or POINT records inside blocks are kept/.test(doc.loss.join("|")) && /1 attribute values on inserted blocks are not kept/.test(doc.loss.join("|")), f + ": 12 POINTs are kept inside their block as raw records, 1 ATTDEF and 1 attribute value are reported as not carried");
    { const bk = C.loadDXF(C.toDXF(doc, { allowLoss: true })); ok(bk.blocks.CIRKLO_PUNKTOJ && bk.blocks.CIRKLO_PUNKTOJ.raw && bk.blocks.CIRKLO_PUNKTOJ.raw.length === 12 && bk.blocks.CIRKLO_PUNKTOJ.raw.every(r => r.type === "POINT"), f + ": the 12 block POINTs survive a DXF save and re-read inside the block"); }
    { const gt = JSON.parse(fs.readFileSync(path.join(process.env.DWG_FIXTURES, "spline_ground_truth.json"), "utf8"))[vers[f] === "AC1015" ? "AC1015" : "AC1032"]; const sp = doc.raw.filter(r => r.type === "SPLINE"); const g = k => sp[0].pairs.filter(q => q[0] === k).map(q => +q[1]);
      const kn = g(40), cx = g(10), cy = g(20), fx = g(11);
      ok(sp.length === 1 && doc.unsupported.SPLINE === 1 && rp.mapped["SPLINE (kept in the DXF as a spline, not drawn until SPLINEFLAT with a tolerance you type)"] === 1, f + ": 1 SPLINE kept as a DXF spline");
      ok(kn.length === 12 && kn.every((v, i) => near(v, gt.knots[i], 1e-6)), f + ": computed knots equal the knots in the AutoCAD-written sample DXF (12, tol 1e-6)");
      ok(cx.length === 8 && cx.every((v, i) => near(v, gt.ctrl[i][0], 1e-6) && near(cy[i], gt.ctrl[i][1], 1e-6)), f + ": computed control points equal the sample DXF control points (8, tol 1e-6)");
      ok(fx.length === 6 && fx.every((v, i) => near(v, gt.fit[i][0], 1e-9)) && sp[0].pairs.some(q => q[0] === 70 && q[1] === 1064), f + ": fit points equal the sample DXF; flag 1064 as in the sample"); }
    { const dd = C.toDXF(doc, { allowLoss: true }); const bk = C.loadDXF(dd); ok(Object.keys(bk.blocks).length === 2 && bk.ents.filter(e => e.t === "INSERT").length === 9 && bk.unsupported.SPLINE === 1, f + ": saved DXF re-reads with 2 editable blocks, 9 INSERTs and the spline kept"); }
    ok(Object.keys(rp.notCarried).some(n => /VIEWPORT \(not in model space\)/.test(n)), f + ": paper space viewports listed");
    const lines = db.entities.filter(e => e.type === "LINE"); const ml = doc.ents.filter(e => e.t === "LINE");
    ok(ml.length >= 8 && lines.every(s => ml.some(m => near(m.a[0], s.startPoint.x, 1e-9) && near(m.a[1], s.startPoint.y, 1e-9) && near(m.b[0], s.endPoint.x, 1e-9) && near(m.b[1], s.endPoint.y, 1e-9))), f + ": 8 LINE endpoints equal the decoded numbers (checked all)");
    ok(rp.units.code === 4 && doc.insunits === 4, f + ": INSUNITS 4 (millimetres)");
    ok(["Tavolo 2", "Tavolo 3"].every(n => doc.layers[n]) && doc.layers["Tavolo 2"].color === 2, f + ": layers Tavolo 2 (colour 2) and Tavolo 3 present");
    const dxf = C.toDXF(doc, { allowLoss: true }); const back = C.loadDXF(dxf); ok(back.ents.length === doc.ents.length, f + ": DXF re-read has " + back.ents.length + " entities = " + doc.ents.length);
    let geo = true; const bE = back.ents.filter(x => x.t !== "INSERT"); doc.ents.filter(x => x.t !== "INSERT").forEach((e, i) => { const q = bE[i]; if (!q || q.t !== e.t || q.layer !== e.layer) geo = false; ["a", "b", "c", "p"].forEach(k => { if (e[k] && (!q[k] || !near(q[k][0], e[k][0], 1e-6) || !near(q[k][1], e[k][1], 1e-6))) geo = false; }); if (e.pts && !e.pts.every((p, j) => q.pts && near(q.pts[j][0], p[0], 1e-6) && near(q.pts[j][1], p[1], 1e-6))) geo = false; }); ok(geo, f + ": re-read DXF geometry and layers match");
    ok(/\$INSUNITS\n\s*70\n4\n/.test(dxf), f + ": saved DXF says millimetres");
    w.dwg_free ? lib.dwg_free(x.data) : 0; }
  const good = fs.readFileSync(path.join(process.env.DWG_FIXTURES, "example_2000.dwg")); const bads = { truncated30000: good.subarray(0, 30000), truncated1000: good.subarray(0, 1000), random: Buffer.from(Array.from({ length: 5000 }, (_, i) => (i * 131 + 7) & 255)), empty: Buffer.alloc(0), dxfText: Buffer.from("0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n"), headerOnly: Buffer.concat([Buffer.from("AC1015"), Buffer.alloc(200)]) };
  for (const k in bads) { let m = "", doc = null; try { const x = read(bads[k]); const db = lib.convert(x.data); doc = D.toDoc(db, x.error); } catch (e) { m = e.message; } ok(m && !doc, "bad file " + k + " refused: " + m.slice(0, 80)); }
  console.log(fail ? "FAIL " + fail : "ALL OK " + pass + " PASS"); process.exit(fail ? 1 : 0);
})();
