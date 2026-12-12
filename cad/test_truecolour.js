// Layer true colour: read from the decoder (R2004+ layers: colorIndex 256 and color = 0xRRGGBB), kept on the layer, written to DXF as group 420, reread.
const C = require("./cadcore.js"), D = require("./dwgimport.js"), fs = require("fs"), path = require("path"), cp = require("child_process");
let fail = 0, pass = 0; const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; console.log("FAIL " + m); } };
const DB = L => ({ entities: [{ type: "LINE", layer: "T", ownerBlockRecordSoftId: "1F", colorIndex: 256, lineType: "", lineweight: 29, isVisible: true, extrusionDirection: { x: 0, y: 0, z: 1 }, startPoint: { x: 0, y: 0 }, endPoint: { x: 1, y: 1 } }], header: { INSUNITS: 4 }, tables: { LAYER: { entries: L }, BLOCK_RECORD: { entries: [{ name: "*Model_Space", handle: "1F" }] } } });
let q = D.toDoc(DB([{ name: "T", colorIndex: 256, color: 0xFF8000 }, { name: "A", colorIndex: 3, color: 0xFFFFFF }, { name: "Z", colorIndex: 256, color: 0xFFFFFF }, { name: "N", colorIndex: 0, color: 0 }]), 0);
ok(q.doc.layers.T.rgb === 0xFF8000 && q.doc.layers.T.color === 7, "true colour layer: rgb kept, ACI fallback 7");
ok(q.doc.layers.A.rgb === undefined && q.doc.layers.A.color === 3, "index layer: the decoder's constant white rgb is ignored");
ok(q.doc.layers.Z.rgb === undefined && q.doc.loss.some(l => /layers: colour not an index/.test(l) || /layer Z: colour not an index/.test(l)), "no usable colour: still counted in the one-line note");
ok(q.report.trueColourLayers === 1, "one true colour layer counted");
const dxf = C.toDXF(q.doc, { allowLoss: true }); ok(/\n420\n16744448\n/.test(dxf), "DXF layer record has group 420 = 16744448");
const back = C.loadDXF(dxf); ok(back.layers.T.rgb === 0xFF8000 && !back.loss.some(l => /LAYER T/.test(l)), "DXF read back: rgb kept, no loss line");
const d2 = new C.Doc(); d2.layers.T = { color: 7, rgb: 0x102030 }; d2.layerSet("T", { color: 3 }); ok(d2.layers.T.rgb === undefined && d2.layers.T.color === 3, "choosing an ACI colour for the layer clears its rgb");
// real decoder data (fixture made with the host converter from a DXF with group 420 layers)
if (process.env.DWG_VENDOR && fs.existsSync("/tmp/tc/tc_r2018.dwg")) (async () => { const { LibreDwg } = await import(path.join(process.env.DWG_VENDOR, "package/dist/libredwg-web.js")); const lib = await LibreDwg.create(path.join(process.env.DWG_VENDOR, "package/wasm/")); const w = lib.wasmInstance;
  w.FS.writeFile("t.dwg", fs.readFileSync("/tmp/tc/tc_r2018.dwg")); const x = w.dwg_read_file("t.dwg"); const r = D.toDoc(lib.convert(x.data), 0);
  ok(r.doc.layers.L_TRUE_A.rgb === 0xFF8000 && r.doc.layers.L_TRUE_B.rgb === 0x1020C0 && r.doc.layers.L_ACI.rgb === undefined && r.doc.layers.L_ACI.color === 3, "real decoder output (R2018 file with group-420 layers): true colours read, index layer unchanged");
  console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0); })(); else { console.log(pass + " passed, " + fail + " failed (decoder part skipped)"); process.exit(fail ? 1 : 0); }
