// Plot of a real DXF (made with ezdxf): text, rotated text, MTEXT, hatch outline, dimension geometry are drawn; Arabic text is flagged.
const C = require("./cadcore.js"), fs = require("fs"); let fail = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) fail++; };
const d = C.loadDXF(fs.readFileSync(__dirname + "/plot_fixture.dxf", "utf8")), doc = d.doc || d;
const r = C.plotPDF(doc, { scale: 50, mmPerUnit: 1000, paper: "A3" });
ok("drawing 10 m x 5 m (+dimension) at 1:50 is 200 mm wide", Math.abs(r.drawingMm[0] - 200) < 1e-6);
ok("only the Arabic text is not plotted", JSON.stringify(r.skipped) === '{"TEXT non-Latin Arabic":1}' && r.incomplete);
["(ROOM 1 - 50 m2) Tj", "(rotated) Tj", "(Note line1) Tj", "(Note line2) Tj", "(1000) Tj"].forEach(x => ok("text drawn: " + x, r.pdf.includes(x)));
ok("hatch note on sheet", r.pdf.includes("Hatch: outlines only"));
ok("INCOMPLETE warning on sheet", r.pdf.includes("INCOMPLETE PLOT - NOT SHOWN: TEXT non-Latin Arabic x1"));
process.exit(fail ? 1 : 0);
