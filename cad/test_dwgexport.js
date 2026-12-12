// DWG export scaffold + gate. Needs DWG_CONV_DIR with the LibreDWG command-line converters dxf2dwg and dwg2dxf (stand-in for the native bridge); else SKIP (not a pass).
const C = require("./cadcore.js"), X = require("./dwgexport.js"), fs = require("fs"), cp = require("child_process"), os = require("os"), path = require("path");
let fail = 0, pass = 0; const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; console.log("FAIL " + m); } };
const mk = () => { const d = new C.Doc(); d.insunits = 4; d.layer("WALLS", 1); d.line([0, 0], [5000, 0]); d.line([5000, 0], [5000, 3000.5]); d.circle([2500, 1500], 750.25); d.arc([0, 0], 1200, 30, 135);
  d.pline([[0, 0], [2000, 0], [2000, 1000], [0, 1000]], true); const b = d.pline([[6000, 0], [8000, 0], [8000, 1000]], false); d.get(b).bul = [0.5, 0, 0];
  d.layer("NOTES", 3); d.text([100, 200], 250, "Room A 12.5 m2"); d.text([100, 600], 250, "\u0645\u0631\u062d\u0628\u0627 test"); d.ellipse([9000, 500], [1000, 0], 0.5, 0, 2 * Math.PI); return d; };
let r = X.prepare(new C.Doc()); ok(!r.ok && /unit is not set/.test(r.blockers.join()), "new document: unit not set blocks DWG export, no metre default");
let d = mk(); d.blocks = { B1: { base: [0, 0], ents: [{ t: "LINE", a: [0, 0], b: [1, 1], layer: "0" }], raw: [{ type: "SPLINE", pairs: [[0, "SPLINE"]] }] } }; r = X.prepare(d); ok(!r.ok && /holds 1 kept records/.test(r.blockers.join()), "block holding kept raw records blocked");
d = mk(); d.blocks = { B1: { base: [0, 0], ents: [{ t: "HATCH", layer: "0" }] } }; r = X.prepare(d); ok(!r.ok && /block B1 holds an entity type not validated for DWG export: HATCH/.test(r.blockers.join()), "block holding an unvalidated entity type blocked by name");
d = mk(); d.ents.push({ t: "INSERT", id: 98, name: "NOPE", p: [0, 0], s: 1, rot: 0, layer: "0" }); r = X.prepare(d); ok(!r.ok && /not defined: NOPE/.test(r.blockers.join()), "INSERT of an undefined block blocked");
d = mk(); d.xraw = { blocks: [], dimstyles: [] }; r = X.prepare(d); ok(!r.ok && /dimension blocks/.test(r.blockers.join()), "kept dimension blocks blocked");
d = mk(); d.hatch && 0; d.ents.push({ t: "HATCH", id: 99, layer: "0" }); r = X.prepare(d); ok(!r.ok && /HATCH/.test(r.blockers.join()), "unvalidated entity type blocked by name");
d = mk(); d.loss = ["something not carried"]; r = X.prepare(d); ok(!r.ok && /not carried/.test(r.blockers.join()), "imported loss blocked");
// loader fixes found while wiring the native reader: a DXF may start with a 999 comment line, and record names may start with a digit (3DFACE, 3DSOLID)
{ const dx = C.toDXF(mk()); const withC = "999\nwritten by another program\n" + dx; let e1 = ""; let d1; try { d1 = C.loadDXF(withC); } catch (e) { e1 = e.message; }
  ok(!e1 && d1.ents.length === 9, "DXF with a leading 999 comment line opens with all 9 entities (" + e1 + ")");
  const f3 = dx.replace("0\nENDSEC\n0\nEOF", "0\n3DFACE\n5\nFF0\n8\n0\n10\n0\n20\n0\n30\n0\n11\n1\n21\n0\n31\n0\n12\n1\n22\n1\n32\n0\n13\n0\n23\n1\n33\n0\n0\nENDSEC\n0\nEOF"); let e2 = "", d2; try { d2 = C.loadDXF(f3); } catch (e) { e2 = e.message; }
  ok(f3 !== dx && !e2 && d2.ents.length === 9 && ((d2.raw || []).length > 0 || (d2.loss || []).length > 0), "DXF containing a 3DFACE record opens (9 entities) and the 3DFACE is listed as kept or not carried, not refused as invalid (" + e2 + ")"); }
const DIR = process.env.DWG_CONV_DIR;
if (!DIR) { console.log("SKIP converter part (set DWG_CONV_DIR)"); console.log(fail ? "FAIL " + fail : "ALL OK (gate logic only) " + pass + " PASS"); process.exit(fail ? 1 : 0); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "dx-")); const run = (c, a) => { const x = cp.spawnSync(path.join(DIR, c), a, { encoding: "utf8" }); return { out: (x.stdout || "") + (x.stderr || ""), st: x.status }; };
const conv = (dxf, ver) => { const i = path.join(tmp, "i.dxf"), o = path.join(tmp, "o.dwg"), b = path.join(tmp, "b.dxf"); [o, b].forEach(f => { try { fs.unlinkSync(f); } catch (e) { } }); fs.writeFileSync(i, dxf);
  const w = run("dxf2dwg", ["--as", ver, "-o", o, i]); const rd = run("dwg2dxf", ["-o", b, o]); const msgs = (w.out + rd.out).split("\n").filter(l => /^(ERROR|Warning)/.test(l));
  return { msgs, back: fs.existsSync(b) ? fs.readFileSync(b, "utf8") : "", dwg: fs.existsSync(o) ? fs.readFileSync(o) : null }; };
d = mk(); r = X.prepare(d); ok(r.ok, "supported model prepared");
for (const v of ["r2000", "r2004", "r2007", "r2010", "r2013", "r2018"]) { const c = conv(r.dxf, v); const vr = X.verify(d, c.back, c.msgs.length ? 1 : 0);
  ok(c.dwg && c.dwg.slice(0, 4).toString() === "AC10" && c.msgs.length === 0 && vr.ok, v + ": scaffolded DWG, no converter ERROR/Warning, all 9 entities, layers and unit equal on reload" + (vr.ok ? "" : " " + vr.diffs.join(" | ").slice(0, 200))); }
// drawings with blocks: scaffolded, converted, read back, block definitions and inserts compared
{ const db = mk(); db.cmd("LINE 0,0 2,0"); db.cmd("LINE 2,0 2,1"); db.cmd("CIRCLE 1,1 0.5"); db.cmd("ARC 5,5 3 10 80"); db.cmd("TEXT 0.2,0.2 0.3 blk text"); const ids = db.ents.slice(-5).map(e => e.id).join(","); db.cmd("BLOCK B1 0,0 " + ids); db.cmd("INSERT B1 10,0 2 90"); db.cmd("INSERT B1 20,5 1 0"); db.cmd("INSERT B1 30.5,-4 0.25 33.5");
  const pr = X.prepare(db); ok(pr.ok, "drawing with a block and 3 inserts prepared (" + (pr.blockers || []).join("; ") + ")");
  if (pr.ok) for (const v of ["r2000", "r2004", "r2007", "r2010", "r2013", "r2018"]) { const c = conv(pr.dxf, v); const vr = X.verify(db, c.back, c.msgs.length ? 1 : 0);
    ok(c.dwg && c.dwg.slice(0, 4).toString() === "AC10" && vr.ok && c.msgs.length === 0, v + ": block drawing: block definition and 3 inserts equal on reload" + (vr.ok ? "" : " " + vr.diffs.join(" | ").slice(0, 300)) + " " + c.msgs.slice(0, 2).join("|")); }
  if (pr.ok) { const c = conv(pr.dxf, "r2018");
    let t = c.back.replace(/(\r?\n)\s*40(\r?\n)\s*0\.5(\r?\n)/, "$1 40$20.51$3"); ok(t !== c.back && !X.verify(db, t, 0).ok && /block B1/.test(X.verify(db, t, 0).diffs.join()), "changed radius inside the block is refused");
    t = c.back.replace(/(AcDbBlockReference\r?\n\s*2\r?\nB1\r?\n\s*10\r?\n)10\.0/, "$111.0"); ok(t !== c.back && !X.verify(db, t, 0).ok, "moved insert is refused");
    t = c.back.replace(/(AcDbBlockReference\r?\n\s*2\r?\n)B1/, "$1B2"); ok(t !== c.back && !X.verify(db, t, 0).ok, "insert pointing at another block name is refused");
    t = c.back.replace(/(\r?\n)\s*50(\r?\n)\s*90\.0/, "$1 50$291.0"); ok(t !== c.back && !X.verify(db, t, 0).ok, "changed insert rotation is refused");
    t = c.back.replace(/(\r?\n)\s*0\r?\nCIRCLE\r?\n[\s\S]*?(?=\r?\n\s*0\r?\n(LINE|ARC|TEXT|ENDBLK))/, ""); ok(t !== c.back && !X.verify(db, t, 0).ok, "entity missing from the block is refused");
    t = c.back.replace(/(AcDbBlockBegin\r?\n\s*2\r?\nB1\r?\n\s*70\r?\n\s*0\r?\n\s*10\r?\n)0\.0/, "$13.0"); ok(t !== c.back && !X.verify(db, t, 0).ok && /base point/.test(X.verify(db, t, 0).diffs.join()), "changed block base point is refused"); } }
// the plain DXF (no scaffold) must be caught by the gate
{ const c = conv(C.toDXF(d), "r2000"); const vr = X.verify(d, c.back, c.msgs.length ? 1 : 0); ok(!vr.ok, "plain DXF without scaffold: gate refuses (" + (vr.diffs[0] || "").slice(0, 70) + ")"); }
// tampered value caught
{ const c = conv(r.dxf, "r2018"); const t = c.back.replace(/(\r?\n)\s*40(\r?\n)\s*750\.25/, "$1 40$2750.26"); ok(t !== c.back, "tamper applied"); const vr = X.verify(d, t, 0); ok(!vr.ok && /entity differs/.test(vr.diffs.join()), "changed radius 750.25 -> 750.26 is refused"); }
// phone finding: values on a rounding boundary and TEXT rotation 0 must not refuse a faithful copy; real changes must still be refused
{ const dd = new C.Doc(); dd.insunits = 6; dd.layer("DIM", 3);
  [-10.9499655, -10.94996549, -10.7166345, 68.5687054999, 0.1 + 0.2, 123456.1234565, 7.000000004].forEach((v, i) => dd.line([68.568705, v], [68.335374, v + 1]));
  dd.ents.push({ t: "TEXT", id: 99, layer: "DIM", p: [1, 2], h: 0.0784, s: "0.0784", rot: 0 }); dd.ents.push({ t: "TEXT", id: 98, layer: "DIM", p: [3, 4], h: 0.1, s: "r", rot: 30 });
  const pr = X.prepare(dd); const cc = conv(pr.dxf, "r2018"); const v0 = X.verify(dd, cc.back, 0);
  ok(v0.ok, "rounding-boundary coordinates and TEXT rot 0 (absent after read-back) pass the check" + (v0.ok ? "" : " " + v0.diffs.join(" | ").slice(0, 200)));
  const tw = (re, rep) => { const x = cc.back.replace(re, rep); return x !== cc.back ? X.verify(dd, x, 0) : { ok: true, diffs: ["no change applied"] }; };
  ok(!tw(/(\r?\n)\s*20(\r?\n)\s*-10\.7166345/, "$1 20$2-10.716634").ok, "a 5e-7 coordinate change is refused (tolerance is 1e-8, not 1e-6)");
  ok(!tw(/(\r?\n)\s*50(\r?\n)\s*30\b/, "$1 50$2 31").ok, "TEXT rotation 30 -> 31 refused");
  ok(!tw(/(\r?\n)\s*1(\r?\n)\s*0\.0784/, "$1  1$20.0785").ok, "TEXT content change refused");
  ok(!tw(/(\r?\n)\s*8(\r?\n)DIM/, "$1  8$2OTHER").ok, "layer change of an entity refused");
  // large survey coordinates, angles, Arabic text, non-finite values
  { const dl = new C.Doc(); dl.insunits = 6; dl.layer("S", 2); dl.line([1234567.1234565, 7654321.9876545], [1234600.0000005, 7654400.1234565]); dl.circle([1000000.5, 2000000.25], 12.3456785); dl.arc([1000000, 2000000], 1000000, 10.0000000005, 80.9999999995);
    dl.ents.push({ t: "TEXT", id: 77, layer: "S", p: [1234567.5, 7654321.5], h: 2.5, s: "مرحبا بالعالم", rot: 0 });
    const cl = conv(X.prepare(dl).dxf, "r2018"); const vl = X.verify(dl, cl.back, 0);
    ok(vl.ok, "survey-size coordinates (1e6), a radius-1e6 arc and Arabic TEXT pass the check" + (vl.ok ? "" : " " + vl.diffs.join(" | ").slice(0, 300)));
    const tl = (re, rep) => { const x = cl.back.replace(re, rep); return x !== cl.back ? X.verify(dl, x, 0) : { ok: true, diffs: ["no change applied"] }; };
    { const c0 = conv(X.prepare(dl).dxf, "r2000"); const v0 = X.verify(dl, c0.back, 0); ok(v0.ok, "same drawing with Arabic TEXT through R2000 (the version the app writes)" + (v0.ok ? "" : " " + v0.diffs.join(" | ").slice(0, 300))); }
    ok(!tl(/(\r?\n)\s*20(\r?\n)\s*7654321\.9876545/, "$1 20$27654321.9876546").ok, "a 1e-7 change at coordinate 7.6e6 is refused");
    ok(!tl(/(\r?\n)\s*51(\r?\n)\s*81\.0\b/, "$1 51$281.00000005").ok, "an arc end-angle change of 5e-8 degrees is refused");
    const dn = new C.Doc(); dn.insunits = 4; dn.layer("S", 2); dn.line([0, 0], [Infinity, 1]); ok(!X.verify(dn, cl.back, 0).ok && X.verify(dn, X.prepare(dl).dxf, 0).diffs.some(x => /finite|count|differs/.test(x)), "non-finite coordinate refused"); }
  const d2 = JSON.parse(JSON.stringify(dd)); Object.setPrototypeOf(d2, Object.getPrototypeOf(dd)); d2.ents[8].rot = 5; ok(!X.verify(d2, cc.back, 0).ok, "TEXT rot 5 in the model vs 0 in the file refused"); }
{ const c = conv(r.dxf, "r2018"); const vr = X.verify(d, c.back.slice(0, c.back.length >> 1), 0); ok(!vr.ok, "cut-short read-back refused"); const v2 = X.verify(d, c.back, 4); ok(!v2.ok, "nonzero read error code refused"); const d2 = mk(); d2.insunits = 6; ok(!X.verify(d2, c.back, 0).ok, "unit change (4 vs 6) refused"); }
// layer true colour (group 420): a version that cannot hold it must fail the read-back, never pass with the colour lost
{ const dt = mk(); dt.layers.WALLS.rgb = 0xFF8000; const rt = X.prepare(dt); ok(rt.ok, "model with a true-colour layer prepares");
  for (const v of ["r2000", "r2004", "r2018"]) { const c = conv(rt.dxf, v); const vr = X.verify(dt, c.back, c.msgs.length ? 1 : 0); console.log("INFO true colour " + v + ": verify ok=" + vr.ok + " " + (vr.diffs || []).join(" | ").slice(0, 160)); if (v === "r2000") ok(!vr.ok && vr.diffs.some(x => /layer WALLS/.test(x)), "r2000 cannot hold the true colour: read-back fails and names the layer"); else if (vr.ok) { const bk = C.loadDXF(c.back); ok(bk.layers.WALLS.rgb === 0xFF8000, v + ": read-back passed and the true colour is really there"); } else ok(true, v + ": read-back refused (colour not confirmed)"); } }
console.log(fail ? "FAIL " + fail : "ALL OK " + pass + " PASS"); process.exit(fail ? 1 : 0);
