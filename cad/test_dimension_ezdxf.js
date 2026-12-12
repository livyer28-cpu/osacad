// DIMENSION preservation, independent reader: ezdxf audits and reads the DXF we write (also after a load/save round trip). Needs python3 + ezdxf (else SKIP) and DWG_VENDOR + DWG_FIXTURES.
const C = require("./cadcore.js"), D = require("./dwgimport.js"), fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
let fail = 0, pass = 0; const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; console.log("FAIL " + m); } };
const py = cp.spawnSync("python3", ["-c", "import ezdxf;print(ezdxf.__version__)"], { encoding: "utf8" });
if (py.status !== 0) { console.log("SKIP test_dimension_ezdxf: python3 + ezdxf not available (SKIPPED, not a pass)"); process.exit(0); }
if (!process.env.DWG_VENDOR || !process.env.DWG_FIXTURES) { console.log("SKIP test_dimension_ezdxf: set DWG_VENDOR and DWG_FIXTURES (SKIPPED, not a pass)"); process.exit(0); }
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "osacad_dim_"));
(async () => {
  const { LibreDwg } = await import(path.join(process.env.DWG_VENDOR, "package/dist/libredwg-web.js")); const lib = await LibreDwg.create(path.join(process.env.DWG_VENDOR, "package/wasm/")); const w = lib.wasmInstance;
  const files = fs.readdirSync(process.env.DWG_FIXTURES).filter(x => x.endsWith(".dwg")).sort(); ok(files.length === 6, "6 fixture DWGs found");
  const outs = [];
  for (const f of files) {
    w.FS.writeFile("t.dwg", fs.readFileSync(path.join(process.env.DWG_FIXTURES, f))); const x = w.dwg_read_file("t.dwg"); w.FS.unlink("t.dwg"); const db = lib.convert(x.data);
    const exp = { dims: [], style: {} }; const BRm = {}; db.tables.BLOCK_RECORD.entries.forEach(b => BRm[b.name] = b); const ds0 = db.tables.DIMSTYLE.entries[0];
    ["DIMSCALE", "DIMASZ", "DIMEXO", "DIMDLI", "DIMEXE", "DIMTXT", "DIMGAP", "DIMTAD", "DIMDEC", "DIMTIH", "DIMTOH", "DIMZIN", "DIMLUNIT"].forEach(k => exp.style[k] = ds0[k]);
    db.entities.filter(e => e.type === "DIMENSION" && /Aligned|Rotated|Ordinate|Angular/.test(e.subclassMarker)).forEach(e => { const k = {}; (BRm[e.name].entities || []).forEach(q => k[q.type] = (k[q.type] || 0) + 1); exp.dims.push({ name: e.name, meas: e.measurement, p13: [e.subDefinitionPoint1.x, e.subDefinitionPoint1.y], p14: [e.subDefinitionPoint2.x, e.subDefinitionPoint2.y], blk: k, type: e.dimensionType, ord: /Ordinate/.test(e.subclassMarker), ang: /Angular/.test(e.subclassMarker) }); });
    const att = D.attachSolidElevations(lib, x.data, db); ok(att.attached > 0 && att.ambiguous === 0, f + ": SOLID elevations read from the decoder structures (" + att.attached + " attached, " + att.unmatched + " unmatched, " + att.ambiguous + " ambiguous)"); exp.solidZ = [...new Set(lib.dwg_getall_entity_by_type(x.data, D.DWG_TYPE_SOLID).map(p => lib.dwg_dynapi_entity_value(p, "elevation").data))]; const ang = D.attachAngularInfo(lib, x.data, db); ok(ang.attached === 1 && ang.ambiguous === 0 && ang.unmatched === 0, f + ": angular line points read from the decoder structures"); const r = D.toDoc(db, x.error); const dx = C.toDXF(r.doc, { allowLoss: true }); const d2 = C.loadDXF(dx); const dx2 = C.toDXF(d2, { allowLoss: true });
    ok(r.doc.raw.filter(q => q.type === "DIMENSION").length === 9, f + ": 9 of 9 dimensions carried (5 linear/aligned, 3 ordinate, 1 angular)");
    ok(JSON.stringify(r.doc.raw.filter(q => q.type === "DIMENSION" && q.pairs.some(x => x[0] === 100 && x[1] === "AcDbOrdinateDimension")).map(q => q.pairs.find(x => x[0] === 70)[1]).sort((a, b) => a - b)) === "[38,38,102]", f + ": ordinate type flags written from the measurement (Y 38, Y 38, X 102; the decoder said 166 for the X one)");
    ok(Object.keys(r.report.notCarried).filter(k => /^DIMENSION/.test(k)).reduce((a, k) => a + r.report.notCarried[k], 0) === 0, f + ": no DIMENSION left over as not carried");
    ok(d2.raw.filter(q => q.type === "DIMENSION").length === 9 && d2.xraw && d2.xraw.blocks.length === 9, f + ": load of our DXF keeps 9 dimensions with 9 blocks");
    ok(!d2.loss.some(l => /^DIMENSION kept verbatim/.test(l)) && d2.loss.some(l => /^9 DIMENSION entities are kept/.test(l)), f + ": reload says kept with block and style, not the generic message");
    fs.writeFileSync(path.join(tmp, f + ".dxf"), dx); fs.writeFileSync(path.join(tmp, f + ".rt.dxf"), dx2); fs.writeFileSync(path.join(tmp, f + ".exp.json"), JSON.stringify(exp)); outs.push(path.join(tmp, f + ".dxf"), path.join(tmp, f + ".rt.dxf"));
  }
  const o = cp.spawnSync("python3", [path.join(__dirname, "dim_oracle.py")].concat(outs), { encoding: "utf8" }); const lines = o.stdout.split("\n");
  lines.filter(l => /^FAIL/.test(l)).forEach(l => console.log(l)); const np = lines.filter(l => /^PASS/.test(l)).length;
  ok(o.status === 0 && np >= 12 * 10 + 12, "ezdxf oracle: " + np + " checks pass, 0 fail (audit, count, block contents, definition points, measurement, DIMSTYLE values) on 12 DXF files"); if (o.status !== 0) console.log((o.stderr || "").slice(0, 400));
  console.log(fail ? "FAIL " + fail : "ALL OK " + pass + " PASS"); process.exit(fail ? 1 : 0);
})().catch(e => { console.log("FAIL " + e.message); process.exit(1); });
