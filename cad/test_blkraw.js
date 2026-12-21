// Raw records kept inside blocks (MTEXT, SPLINE, island HATCH, POINT): carried with their block,
// never drawn/edited, and every operation that would lose or misplace them is refused.
const C = require('./cadcore.js'), D = require('./dwgimport.js');
let f = 0, p = 0; const ok = (c, m) => { if (!c) { f++; console.log('FAIL ' + m); } else { p++; console.log('PASS ' + m); } };
const near = (a, b, e) => Math.abs(a - b) < (e || 1e-9);
const ENT = (t, o) => Object.assign({ type: t, layer: "A", ownerBlockRecordSoftId: "1F", colorIndex: 256, lineType: "", lineweight: 29, isVisible: true, extrusionDirection: { x: 0, y: 0, z: 1 } }, o);
const DB = (ents, blocks) => { const d = { entities: ents, header: { INSUNITS: 4 }, tables: { LAYER: { entries: [{ name: "A", colorIndex: 3, off: false, frozen: false }, { name: "RAWLAY", colorIndex: 5, off: false, frozen: false }] }, BLOCK_RECORD: { entries: [{ name: "*Model_Space", handle: "1F" }] } } }; d.tables.BLOCK_RECORD.entries = d.tables.BLOCK_RECORD.entries.concat(blocks || []); return d; };
const BLK = (name, ents, h) => ({ name, handle: h || ("B" + name), basePoint: { x: 0, y: 0, z: 0 }, entities: ents });
const INS = o => ENT("INSERT", Object.assign({ name: "BR", insertionPoint: { x: 5, y: 5, z: 0 }, xScale: 1, yScale: 1, zScale: 1, rotation: 0, columnCount: 1, rowCount: 1, attribs: [] }, o));
const MT = () => ENT("MTEXT", { insertionPoint: { x: 1, y: 1, z: 0 }, textHeight: 2, text: "in block", rectWidth: 10, lineSpacing: 1, direction: { x: 1, y: 0, z: 0 }, attachmentPoint: 1, drawingDirection: 1, lineSpacingStyle: 1, rotation: 0 });
const PT = () => ENT("POINT", { position: { x: 2, y: 3, z: 0 } });
const SP = () => ENT("SPLINE", { degree: 3, rational: false, closed: false, periodic: false, knotTolerance: 1e-7, controlTolerance: 1e-7, numberOfControlPoints: 5, numberOfKnots: 9, numberOfFitPoints: 0, nativeSpline: { rational: 0, weighted: 0, periodic: 0, closed: 0 }, controlPoints: [{ x: 0, y: 0 }, { x: 1, y: 1 }, { x: 2, y: 0 }, { x: 3, y: 1 }, { x: 4, y: 0 }], knots: [0, 0, 0, 0, 1, 2, 2, 2, 2] });

// a block that holds one LINE plus raw SPLINE and POINT, inserted once.
// 0.31.189: MTEXT is no longer a raw record inside a block - it is drawn as TEXT with its record in _mt
// (owner's decision of 2026-12-12), so the raw cases here use SPLINE, which is still kept verbatim.
{ const br = BLK("BR", [ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 0 } }), SP(), PT()]);
  const r = D.toDoc(DB([INS({})], [br]), 0), doc = r.doc;
  ok(doc.blocks.BR && doc.blocks.BR.ents.length === 1 && doc.blocks.BR.raw && doc.blocks.BR.raw.length === 2 && doc.blocks.BR.raw.map(x => x.type).join(",") === "SPLINE,POINT", "block carries its LINE plus raw SPLINE and POINT");
  ok(r.report.rawInBlocks === 2 && /2 MTEXT, SPLINE, HATCH or POINT records inside blocks are kept/.test(doc.loss.join("|")), "loss line counts the 2 raw records in blocks");
  ok(doc.ents.length === 1 && doc.ents[0].t === "INSERT", "INSERT carried");
  // DXF round trip keeps the raw records inside the block and lists the loss again
  const x = C.toDXF(doc, { allowLoss: true }), bk = C.loadDXF(x);
  ok(bk.blocks.BR && bk.blocks.BR.raw && bk.blocks.BR.raw.length === 1 && bk.blocks.BR.raw[0].type === "SPLINE" && bk.blocks.BR.ents.length === 2, "raw SPLINE survives a DXF save and re-read inside the block, and the POINT comes back as a drawn entity");
  ok(/1 MTEXT, SPLINE, HATCH or POINT records inside blocks/.test((bk.loss || []).join("|")), "re-read lists the block-raw loss line for the record that is still raw");
  // a second save of the re-read drawing still holds the raw records
  const x2 = C.toDXF(bk, { allowLoss: true });
  ok(/SPLINE/.test(x2) && /POINT/.test(x2) && (x2.match(/\nPOINT\n/g) || []).length === 1, "second save writes the raw records again");
  // explode is refused, nothing changes
  let thr = 0; try { bk.explode(bk.ents.find(e => e.t === "INSERT").id); } catch (e) { thr = /holds kept|cannot be exploded/.test(e.message) ? 1 : 0; }
  ok(thr === 1 && bk.ents.filter(e => e.t === "INSERT").length === 1, "EXPLODE of an insert whose block holds raw records is refused and changes nothing");
  // purge keeps a layer referenced only by a raw pair inside a block
  doc.blocks.BR.raw[0].pairs = doc.blocks.BR.raw[0].pairs.map(q => q[0] === 8 ? [8, "RAWLAY"] : q);
  const d3 = C.loadDXF(C.toDXF(doc, { allowLoss: true }));
  const pr = d3.purge(); ok(d3.layers.RAWLAY && !/RAWLAY/.test(pr), "PURGE keeps a layer that only a raw record inside a block references"); }

// 0.31.189: MTEXT inside a block is carried as a drawn TEXT that keeps its MTEXT record
{ const br = BLK("BR", [ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 0 } }), MT()]);
  const r = D.toDoc(DB([INS({})], [br]), 0), blk = r.doc.blocks.BR;
  ok(blk.ents.length === 2 && blk.ents[1].t === "TEXT" && Array.isArray(blk.ents[1]._mt) && blk.ents[1]._mt.some(q => q[0] === 1 && q[1] === "in block") && !(blk.raw || []).length, "MTEXT inside a block is drawn as text with its record kept"); }

// mirrored insert of a raw-holding block: not mirrored, listed
{ const br = BLK("BR", [ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 0 } }), SP()]);
  const r = D.toDoc(DB([INS({ extrusionDirection: { x: 0, y: 0, z: -1 } })], [br]), 0);
  ok(r.doc.ents.length === 0 && Object.keys(r.report.notCarried).some(k => /INSERT/.test(k) && /mirror/.test(k)) && r.doc.blocks.BR.raw.length === 1, "mirrored insert of a raw-holding block is refused and listed, block raw kept"); }

// non-uniform insert of a raw-holding block: not expanded, listed
{ const br = BLK("BR", [ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 0 } }), SP()]);
  const r = D.toDoc(DB([INS({ xScale: 2, yScale: 1 })], [br]), 0);
  ok(!r.doc.ents.some(e => e.t === "LINE") && Object.keys(r.report.notCarried).some(k => /INSERT/.test(k) && /non-uniform/.test(k)) && r.doc.blocks.BR.raw.length === 1 && r.doc.blocks.BR.raw[0].type === "SPLINE", "non-uniform insert of a raw-holding block is refused, not expanded, raw SPLINE kept"); }

// nested: a block inserted inside another block; the outer insert's explode is refused because the inner block holds raw
{ const inner = BLK("INNER", [ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 0 } }), SP()]);
  const outer = BLK("OUTER", [ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 0, y: 1 } }), Object.assign(INS({ name: "INNER" }), { layer: "A" })]);
  const r = D.toDoc(DB([INS({ name: "OUTER" })], [inner, outer]), 0);
  const bk = C.loadDXF(C.toDXF(r.doc, { allowLoss: true }));
  let thr = 0; try { bk.explode(bk.ents.find(e => e.t === "INSERT").id); } catch (e) { thr = 1; }
  ok(thr === 1 && bk.blocks.OUTER && bk.blocks.INNER && bk.blocks.INNER.raw.length === 1, "nested: EXPLODE of the outer insert is refused because the inner block holds a raw record"); }

// tilted INSERT: kept raw with its block, plane and transform; the block itself is carried
{ const br = BLK("BR", [ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 0 } })]);
  const r = D.toDoc(DB([INS({ extrusionDirection: { x: 0, y: 1, z: 0 }, xScale: 2, yScale: 2, zScale: 2 })], [br]), 0);
  ok(r.doc.ents.length === 0 && r.doc.raw.length === 1 && r.doc.raw[0].type === "INSERT" && r.doc.blocks.BR && r.doc.blocks.BR.ents.length === 1 && r.report.notCarriedTotal === 0, "tilted INSERT is kept raw and its block is carried");
  const pr = r.doc.raw[0].pairs; ok(pr.some(p => p[0] === 220 && p[1] === "1") && pr.some(p => p[0] === 41 && p[1] === "2") && pr.some(p => p[0] === 2 && p[1] === "BR"), "raw INSERT keeps its plane, scale and block name");
  const bk = C.loadDXF(C.toDXF(r.doc, { allowLoss: true }));
  ok(bk.raw.length === 1 && bk.raw[0].type === "INSERT" && bk.raw[0].pairs.some(p => p[0] === 220 && p[1] === "1") && bk.blocks.BR, "tilted raw INSERT survives a DXF save and re-read with its block");
  ok(/tilted drawing plane kept verbatim/.test((bk.loss || []).join("|")), "re-read lists the tilted INSERT loss line");
  const x2 = C.toDXF(bk, { allowLoss: true }); ok(/220\n1/.test(x2), "second save writes the tilted INSERT again"); }
// tilted INSERT inside a block stays refused (a raw INSERT in a block could not be re-read)
{ const inner = BLK("INN2", [ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 0 } })]);
  const outer = BLK("OUT2", [Object.assign(INS({ name: "INN2", extrusionDirection: { x: 0, y: 1, z: 0 } }), { layer: "A" })]);
  const r = D.toDoc(DB([INS({ name: "OUT2" })], [inner, outer]), 0);
  ok(Object.keys(r.report.notCarriedInBlocks || {}).some(k => /tilted/.test(k)), "tilted INSERT inside a block is refused and listed"); }
// tilted INSERT with attributes stays refused (the ATTRIB chain cannot be preserved)
{ const br = BLK("BR", [ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 0 } })]);
  const r = D.toDoc(DB([INS({ extrusionDirection: { x: 0, y: 1, z: 0 }, attribs: [{ text: "A" }] })], [br]), 0);
  ok(r.doc.raw.length === 0 && r.report.notCarriedTotal === 1 && Object.keys(r.report.notCarried).some(k => /attributes on a tilted insert/.test(k)), "tilted INSERT with attributes is refused and listed"); }

console.log(f ? "FAIL " + f : "ALL PASS " + p); process.exit(f ? 1 : 0);
