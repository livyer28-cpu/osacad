// Imported block names (R2000+ rules: up to 255 characters, spaces allowed, a fixed set of characters refused). Synthetic decoded data.
const C = require("./cadcore.js"), D = require("./dwgimport.js");
let fail = 0, pass = 0; const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; console.log("FAIL " + m); } };
const ENT = (t, o) => Object.assign({ type: t, layer: "A", ownerBlockRecordSoftId: "1F", colorIndex: 256, lineType: "", lineweight: 29, isVisible: true, extrusionDirection: { x: 0, y: 0, z: 1 } }, o);
const DB = ents => ({ entities: ents, header: { INSUNITS: 4 }, tables: { LAYER: { entries: [{ name: "A", colorIndex: 3, off: false, frozen: false }] }, BLOCK_RECORD: { entries: [{ name: "*Model_Space", handle: "1F" }] } } });
const BLK = (name, ents) => ({ name, handle: "B" + name.length + ents.length, basePoint: { x: 0, y: 0, z: 0 }, entities: ents });
const INS = o => ENT("INSERT", Object.assign({ name: "B1", insertionPoint: { x: 10, y: 20, z: 0 }, xScale: 1, yScale: 1, zScale: 1, rotation: 0, columnCount: 1, rowCount: 1, attribs: [] }, o));
const ln = () => ENT("LINE", { startPoint: { x: 0, y: 0 }, endPoint: { x: 2, y: 0 } });
const mk = (ents, blocks) => { const d = DB(ents); d.tables.BLOCK_RECORD.entries = d.tables.BLOCK_RECORD.entries.concat(blocks); return d; };
const LONG = "PVC_CLASS_8-5_ELBOW - Standard-4136482-PL-101-BASEMENT FLOOR PLAN LL-OVERALL";
const LONG2 = "ON 2311-FOU-MP-200-BSL-01_dwg_Drain-Parking-Area-Large-Capacity-Bottom_Outlet-WATTS-Type_FD540 - 4_-V213-PL-101-BASEMENT FLOOR PLAN LL-OVERALL-5669401";
ok(LONG.length > 31 && LONG2.length > 100, "test names are long with spaces (" + LONG.length + ", " + LONG2.length + ")");
let q = D.toDoc(mk([INS({ name: LONG }), INS({ name: LONG2, insertionPoint: { x: 1, y: 1, z: 0 } })], [BLK(LONG, [ln()]), BLK(LONG2, [ln()])]), 0);
ok(q.doc.ents.length === 2 && q.report.notCarriedTotal === 0 && q.doc.blocks[LONG] && q.doc.blocks[LONG2], "long names with spaces carried byte-exact, both INSERTs carried");
ok(q.doc.ents[0].name === LONG && q.doc.ents[1].name === LONG2, "each INSERT still points at its own block name");
const dxf = C.toDXF(q.doc, { allowLoss: true }); const back = C.loadDXF(dxf);
ok(Object.keys(back.blocks).sort().join("|") === [LONG, LONG2].sort().join("|") && back.ents.length === 2 && back.ents.every(e => e.t === "INSERT" && back.blocks[e.name]), "DXF round trip keeps both blocks and the INSERT references");
ok(!back.loss.some(l => /BLOCKS not editable/.test(l)), "reloaded DXF lists no block loss");
// refused names stay listed, never dropped silently
for (const bad of ["a:b", "a<b", "a>b", "a/b", "a\\b", 'a"b', "a;b", "a?b", "a*b", "a|b", "a,b", "a=b", "a`b", "*U625", " lead", "trail ", "x".repeat(256), "", "ctl\u0001"]) {
  const r2 = D.toDoc(mk([INS({ name: bad })], [BLK(bad, [ln()])]), 0);
  ok(r2.doc.ents.length === 0 && r2.report.notCarriedTotal === 1 && Object.keys(r2.doc.blocks).length === 0 && Object.keys(r2.report.notCarried).some(k => /name cannot be kept/.test(k) || /not found/.test(k)), "refused and listed: " + JSON.stringify(bad).slice(0, 20));
}
ok(D.toDoc(mk([INS({ name: "x".repeat(255) })], [BLK("x".repeat(255), [ln()])]), 0).doc.ents.length === 1, "255 characters accepted");
// case-only duplicate: second block refused and listed, first kept, nothing renamed
q = D.toDoc(mk([INS({ name: "Elbow A" }), INS({ name: "ELBOW A", insertionPoint: { x: 5, y: 5, z: 0 } })], [BLK("Elbow A", [ln()]), BLK("ELBOW A", [ln()])]), 0);
ok(q.doc.ents.length === 1 && q.doc.ents[0].name === "Elbow A" && q.report.notCarriedTotal === 1 && Object.keys(q.report.notCarried).some(k => /letter case/.test(k)), "case-only duplicate refused and listed, no renaming");
// user-typed blocks keep the 31 rule
{ const d = new C.Doc(); d.add({ t: "LINE", a: [0, 0], b: [1, 0], layer: "0" }); let m = ""; try { d.defineBlock("a".repeat(32), [0, 0], [d.ents[0].id]); } catch (e) { m = e.message; } ok(/bad block name/.test(m), "a name typed in the app over 31 characters is still refused"); }
// the DWG save gate still blocks a drawing with blocks, loss or raw records
{ const E = require("./dwgexport.js"); q = D.toDoc(mk([INS({ name: LONG })], [BLK(LONG, [ln()])]), 0); q.doc.insunits = 4; const pr = E.prepare(q.doc); ok(pr.ok === true && pr.dxf.includes(LONG), "Save DWG prepares a drawing whose block has a long spaced name (read-back compare is in test_dwgexport and the converter run)"); }
console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
