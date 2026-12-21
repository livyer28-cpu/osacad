// End to end on a real DWG: the file in tools/fixtures/curved_hatch.dwg was written here with libredwg's dwgwrite
// from an ezdxf DXF whose HATCH boundaries have a circular-arc edge and an ellipse edge. It proves the field names
// the decoder really hands over, not the ones I guessed: before 0.31.361 the bridge dropped all three hatches with
// "boundary has arc, ellipse or spline edges (only straight edges and polylines are carried)".
global.window = global; global.self = global;
const fs = require("fs"), path = require("path");
let fail = 0, pass = 0; const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; console.log("FAIL " + m); } };
const BUNDLE = path.join(__dirname, "acadts-bundle.js"), DWG = path.join(__dirname, "tools/fixtures/curved_hatch.dwg");
if (!fs.existsSync(BUNDLE) || !fs.existsSync(DWG)) { console.log("SKIP test_curved_hatch_e2e: bundle or fixture missing (SKIPPED, not a pass)"); process.exit(0); }
require("./acadts-bundle.js"); require("./acadts.js");
const L = global.OSA_ACADTS, B = global.OSAACADTS, D = require("./dwgimport.js");
const b0 = fs.readFileSync(DWG), buf = b0.buffer.slice(b0.byteOffset, b0.byteOffset + b0.byteLength);
const doc = L.DwgReader.readFromStream(buf);
const db = B.toDb(doc);
ok((db.entities || []).filter(e => e.type === "HATCH").length >= 2, "the bridge hands the importer the hatches with their curved edges instead of dropping them");
const r = D.toDoc(db, 0);
const hats = r.doc.ents.filter(e => e.t === "HATCH");
ok(hats.length >= 2 && hats.every(h => h.pts.length > 8), "both curved-boundary hatches arrive as flattened boundaries (" + hats.map(h => h.pts.length).join(", ") + " points)");
ok(r.report.notCarriedTotal === 0, "nothing is listed as not carried (" + r.report.notCarriedTotal + ")");
ok(/chord tolerance/.test((r.doc.loss || []).join("|")), "the flattening tolerance is recorded in the report");
console.log(fail ? "FAIL " + fail : "ALL OK " + pass + " PASS");
process.exit(fail ? 1 : 0);
