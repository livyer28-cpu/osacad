// INSERT with negative scale, mirrored plane (extrusion 0,0,-1) and nested blocks: the carried geometry must equal the exact affine image of the block. Synthetic decoded data.
const C = require("./cadcore.js"), D = require("./dwgimport.js");
let fail = 0, pass = 0; const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; console.log("FAIL " + m); } };
const ENT = (t, o) => Object.assign({ type: t, layer: "A", ownerBlockRecordSoftId: "1F", colorIndex: 256, lineType: "", lineweight: 29, isVisible: true, extrusionDirection: { x: 0, y: 0, z: 1 } }, o);
const DB = ents => ({ entities: ents, header: { INSUNITS: 4 }, tables: { LAYER: { entries: [{ name: "A", colorIndex: 3, off: false, frozen: false }] }, BLOCK_RECORD: { entries: [{ name: "*Model_Space", handle: "1F" }] } } });
const BLK = (name, ents, bp) => ({ name, handle: "B" + name.length + ents.length, basePoint: bp || { x: 0, y: 0, z: 0 }, entities: ents });
const INS = o => ENT("INSERT", Object.assign({ name: "B1", insertionPoint: { x: 10, y: 20, z: 0 }, xScale: 1, yScale: 1, zScale: 1, rotation: 0, columnCount: 1, rowCount: 1, attribs: [] }, o));
const mk = (ents, blocks) => { const d = DB(ents); d.tables.BLOCK_RECORD.entries = d.tables.BLOCK_RECORD.entries.concat(blocks); return d; };
const body = () => [ENT("LINE", { startPoint: { x: 1, y: 0 }, endPoint: { x: 5, y: 2 } }), ENT("ARC", { center: { x: 3, y: 1, z: 0 }, radius: 2, startAngle: 0.3, endAngle: 1.9 }), ENT("CIRCLE", { center: { x: 2, y: 3, z: 0 }, radius: 0.5 }),
  ENT("LWPOLYLINE", { flag: 0, vertices: [{ x: 0, y: 0, bulge: 0.4 }, { x: 2, y: 1, bulge: 0 }, { x: 3, y: 4, bulge: -0.2 }], extrusionDirection: { x: 0, y: 0, z: 1 } }),
  ENT("ELLIPSE", { center: { x: 4, y: 2, z: 0 }, majorAxisEndPoint: { x: 2, y: 1, z: 0 }, axisRatio: 0.5, startAngle: 0.4, endAngle: 4.0, extrusionDirection: { x: 0, y: 0, z: 1 } })];
// expected polylines: sample every entity of the block, transform by the true affine map, compare with the app's flattened insert
const pts = es => { const o = []; es.forEach(e => { if (e.t === "LINE") o.push(e.a, e.b); else if (e.t === "CIRCLE") { o.push(e.c); } else if (e.t === "ARC") { for (let i = 0; i <= 8; i++) { const a = (e.a0 + ((e.a1 - e.a0 + 360) % 360) * i / 8) * Math.PI / 180; o.push([e.c[0] + e.r * Math.cos(a), e.c[1] + e.r * Math.sin(a)]); } } else if (e.t === "ELLIPSE") { for (let i = 0; i <= 8; i++) { const sw = e.p1 - e.p0; o.push(C.ellPt(e, e.p0 + sw * i / 8)); } } else if (e.t === "PLINE") { C.plSegs(e).forEach(q => { o.push(q[0], q[1]); }); } }); return o; };
const base = D.toDoc(mk([], [BLK("B1", body())]), 0); // reference block as carried
const B1 = base.doc.blocks.B1 || null;
const q0 = D.toDoc(mk([INS({})], [BLK("B1", body())]), 0); const refEnts = q0.doc.blocks.B1.ents;
const aff = (sx, sy, rotDeg, ix, iy, exMir) => p => { let x = (p[0]) * sx, y = (p[1]) * sy; const a = rotDeg * Math.PI / 180; let X = x * Math.cos(a) - y * Math.sin(a) + ix, Y = x * Math.sin(a) + y * Math.cos(a) + iy; if (exMir) X = -X; return [X, Y]; };
const cmp = (e0, doc, f, m) => { const ins = doc.ents.filter(e => e.t === "INSERT"); if (ins.length !== 1) { ok(false, m + " (carried " + ins.length + ")"); return; } C.use(doc); const fl = C.flat(ins[0]); const got = fl.map(e => e); const exp = pts(refEnts).map(f);
  const g = pts(got); let d = 0; const key = p => p.map(v => Math.round(v * 1e6) / 1e6).join(","); const gs = new Set(g.map(key)); let miss = 0; exp.forEach(p => { if (!gs.has(key(p))) miss++; }); ok(g.length === exp.length && miss === 0, m + ": " + g.length + " sample points, " + miss + " not equal to the affine image"); };
const rad = Math.PI / 180;
for (const [sx, sy, th, label] of [[2, 2, 30, "plain scale 2 rot 30"], [-2, -2, 30, "negative uniform scale (both axes)"], [-2, 2, 30, "x mirrored"], [2, -2, 30, "y mirrored"], [-1, 1, 0, "x mirrored, no rotation"]]) {
  const q = D.toDoc(mk([INS({ xScale: sx, yScale: sy, zScale: sx, rotation: th * rad })], [BLK("B1", body())]), 0);
  ok(q.report.notCarriedTotal === 0 && q.doc.ents.length === 1, label + ": carried");
  cmp(null, q.doc, aff(sx, sy, th, 10, 20, false), label + " geometry");
}
{ const q = D.toDoc(mk([INS({ extrusionDirection: { x: 0, y: 0, z: -1 }, rotation: 20 * rad })], [BLK("B1", body())]), 0); ok(q.report.notCarriedTotal === 0, "extrusion (0,0,-1): carried");
  cmp(null, q.doc, aff(1, 1, 20, 10, 20, true), "extrusion (0,0,-1) = mirror of the x axis, geometry equals the affine image"); }
{ const q = D.toDoc(mk([INS({ extrusionDirection: { x: 0, y: 1, z: 0 } })], [BLK("B1", body())]), 0); ok(q.doc.ents.length === 0 && q.doc.raw.length === 1 && q.doc.raw[0].type === "INSERT" && q.doc.raw[0].pairs.some(p => p[0] === 220 && p[1] === "1") && q.report.notCarriedTotal === 0, "a really tilted plane is kept raw with its plane and listed"); }
{ const q = D.toDoc(mk([INS({ xScale: 2, yScale: 1, zScale: 1 })], [BLK("B1", body())]), 0); ok(q.doc.ents.length === 0 && Object.keys(q.report.notCarried).some(k => /non-uniform/.test(k)), "non-uniform scale refused and listed"); }
{ const q = D.toDoc(mk([INS({ xScale: -1, yScale: 1, zScale: 1 })], [BLK("B1", [ENT("TEXT", { text: "a", startPoint: { x: 0, y: 0, z: 0 }, textHeight: 1, rotation: 0, xScale: 1, obliqueAngle: 0, endPoint: { x: 0, y: 0, z: 0 }, halign: 0, valign: 0 }), ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 0 } })])]), 0);
  ok(q.doc.ents.length === 0 && Object.keys(q.report.notCarried).some(k => /mirrored/.test(k)), "mirrored insert of a block holding text is refused and listed (text would read backwards)"); }
// nested blocks
{ const inner = BLK("IN", [ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 0 } }), ENT("CIRCLE", { center: { x: 0.5, y: 0.5, z: 0 }, radius: 0.2 })]);
  const outer = BLK("OUT", [ENT("INSERT", Object.assign(INS({ name: "IN", insertionPoint: { x: 5, y: 0, z: 0 }, xScale: 2, yScale: 2, zScale: 2, rotation: 90 * rad }), { ownerBlockRecordSoftId: "x" })), ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 0, y: 3 } })]);
  let q = D.toDoc(mk([INS({ name: "OUT", insertionPoint: { x: 100, y: 0, z: 0 } })], [inner, outer]), 0);
  ok(q.doc.ents.length === 1 && q.doc.blocks.OUT && q.doc.blocks.OUT.ents.some(e => e.t === "INSERT" && e.name === "IN"), "nested block carried: the outer block holds an INSERT of the inner one");
  C.use(q.doc); const fl = C.flat(q.doc.ents[0]); const L = fl.filter(e => e.t === "LINE");
  ok(fl.length === 3 && L.some(e => Math.abs(e.a[0] - 105) < 1e-9 && Math.abs(e.a[1]) < 1e-9 && Math.abs(e.b[0] - 105) < 1e-9 && Math.abs(e.b[1] - 2) < 1e-9), "nested INSERT geometry: inner line scaled 2, turned 90 degrees, placed at 105,0 -> 105,2");
  const back = C.loadDXF(C.toDXF(q.doc, { allowLoss: true })); ok(Object.keys(back.blocks).sort().join() === "IN,OUT" && back.blocks.OUT.ents.some(e => e.t === "INSERT"), "nested blocks survive a DXF round trip");
  q = D.toDoc(mk([INS({ name: "LOOP" })], [BLK("LOOP", [ENT("INSERT", INS({ name: "LOOP" })), ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 0 } })])]), 0);
  ok(q.doc.ents.length === 1 && (() => { C.use(q.doc); return C.flat(q.doc.ents[0]).length < 100000; })(), "a block that contains itself does not hang the app (loop refused inside, rest kept)"); }
// mirrored insert of a block that holds a nested insert: compare with the exact affine image of the flattened original
{ const inner = BLK("IN", [ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 0.5 } }), ENT("ARC", { center: { x: 0.5, y: 0.5, z: 0 }, radius: 0.3, startAngle: 0.2, endAngle: 2.0 })]);
  const outer = BLK("OUT", [ENT("INSERT", INS({ name: "IN", insertionPoint: { x: 5, y: 1, z: 0 }, xScale: 2, yScale: 2, zScale: 2, rotation: 40 * rad })), ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 0, y: 3 } })]);
  const ref = D.toDoc(mk([INS({ name: "OUT", insertionPoint: { x: 0, y: 0, z: 0 } })], [inner, outer]), 0); C.use(ref.doc); const rp = pts(C.flat(ref.doc.ents[0]));
  const q = D.toDoc(mk([INS({ name: "OUT", insertionPoint: { x: 50, y: 20, z: 0 }, xScale: -1.5, yScale: 1.5, zScale: 1.5, rotation: 25 * rad })], [inner, outer]), 0);
  ok(q.doc.ents.length === 1 && q.report.notCarriedTotal === 0, "mirrored insert of a block with a nested insert: carried");
  C.use(q.doc); const g = pts(C.flat(q.doc.ents[0])); const f = aff(-1.5, 1.5, 25, 50, 20, false); const exp = rp.map(f); const key = p => p.map(v => Math.round(v * 1e6) / 1e6).join(","); const gs = new Set(g.map(key));
  ok(g.length === exp.length && exp.every(p => gs.has(key(p))), "mirrored nested geometry equals the exact affine image (" + g.length + " points)"); }
console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
