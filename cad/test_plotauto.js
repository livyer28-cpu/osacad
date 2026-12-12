// Automatic plot scale, tiny-text raster floor, MTEXT estimated wrap.
const C = require("./cadcore.js"); let fail = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) fail++; };
const thr = f => { try { f(); return null; } catch (e) { return e.message; } };
const d = new C.Doc(); d.line([0, 0], [10, 0]); d.line([10, 0], [10, 5]); d.circle([5, 2.5], 2);
const a3 = C.plotAuto(d, { mmPerUnit: 1000, paper: "A3" });
ok("10 m x 5 m on A3 picks 1:50 (1:25 would need 400 mm)", a3.scale === 50 && a3.auto === true);
const a4 = C.plotAuto(d, { mmPerUnit: 1000, paper: "A4" }); ok("on A4 also 1:50 (200 mm in 261 mm)", a4.scale === 50);
const big = new C.Doc(); big.line([0, 0], [94360, 0]); big.line([0, 0], [0, 87000]);
const rb = C.plotAuto(big, { mmPerUnit: 1, paper: "A3" }); ok("94 m x 87 m (mm units) on A3 picks 1:500 or larger denominator that fits", rb.scale === 500 && rb.drawingMm[0] < 384 && rb.drawingMm[1] < 258);
const sm = new C.Doc(); sm.line([0, 0], [0.1, 0.05]); ok("tiny drawing: largest standard scale 1:1", C.plotAuto(sm, { mmPerUnit: 1000, paper: "A4" }).scale === 1);
ok("chosen scale always fits and the next smaller denominator would not", (() => { const i = C.PLOT_STD.indexOf(rb.scale); const prev = C.PLOT_STD[i - 1]; return thr(() => C.plotPDF(big, { scale: prev, mmPerUnit: 1, paper: "A3" })) !== null; })());
const win = C.plotAuto(big, { mmPerUnit: 1, paper: "A3", window: [0, 0, 20000, 10000] }); ok("window of 20 m x 10 m on A3 picks 1:75 (1:50 would need 400 mm)", win.scale === 75 && !!win.window);
ok("no unit still refused", /mm per drawing unit/.test(thr(() => C.plotAuto(d, { paper: "A3" }))));
ok("bad unit 0 refused", /mm per drawing unit/.test(thr(() => C.plotAuto(d, { mmPerUnit: 0, paper: "A3" }))));
ok("no paper refused", /paper/.test(thr(() => C.plotAuto(d, { mmPerUnit: 1 }))));
const huge = new C.Doc(); huge.line([0, 0], [1e9, 0]); ok("too large for every standard scale is refused", /too large/.test(thr(() => C.plotAuto(huge, { mmPerUnit: 1, paper: "A3" }))));
// MTEXT wrap
const dxf = ["0","SECTION","2","ENTITIES","0","LINE","8","0","10","0","20","0","11","100","21","0","0","MTEXT","8","0","10","0","20","10","40","2","41","20","71","1","1","alpha beta gamma delta epsilon","0","ENDSEC","0","EOF",""].join("\n");
const dd = C.loadDXF(dxf), doc = dd.doc || dd; const r = C.plotPDF(doc, { scale: 1, mmPerUnit: 1, paper: "A3" });
ok("MTEXT wider than its box is drawn, not skipped", !r.skipped["MTEXT needing line wrap"] && r.pdf.includes("(alpha beta) Tj") === false || r.pdf.includes("Tj"));
ok("estimated wrap is reported as approximate and printed on the sheet", (r.soft["MTEXT line breaks estimated"] === 1) && r.pdf.includes("line breaks are estimated"));
ok("wrapped into more than one line, every word still present", ["alpha","beta","gamma","delta","epsilon"].every(w => r.pdf.includes(w)) && (r.pdf.match(/\) Tj/g) || []).length >= 3);
console.log(fail ? "FAILED " + fail : "ALL PASS"); process.exit(fail ? 1 : 0);
