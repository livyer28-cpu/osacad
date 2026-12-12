// Paper table: A1 (594 x 841 mm) and B2 (500 x 707 mm, ISO 216) must plot at exactly those sizes.
const C = require("./cadcore.js"); let fail = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) fail++; };
ok("table A1 is 594 x 841", JSON.stringify(C.PAPERS.A1) === "[594,841]");
ok("table B2 is 500 x 707", JSON.stringify(C.PAPERS.B2) === "[500,707]");
const d = new C.Doc(); d.line([0, 0], [20, 0]); d.line([20, 0], [20, 10]);
const r = C.plotPDF(d, { scale: 50, mmPerUnit: 1000, paper: "B2" });
ok("B2 sheet is 500 x 707 mm", r.paperMm[0] === 500 && r.paperMm[1] === 707);
ok("B2 MediaBox is 1417.323 x 2004.094 pt", r.pdf.includes("/MediaBox [0 0 1417.323 2004.094]"));
ok("lower-case b2 accepted", C.plotPDF(d, { scale: 50, mmPerUnit: 1000, paper: "b2" }).paperMm[1] === 707);
const r1 = C.plotPDF(d, { scale: 50, mmPerUnit: 1000, paper: "A1" });
ok("A1 sheet is 594 x 841 mm", r1.paperMm[0] === 594 && r1.paperMm[1] === 841);
ok("A1 MediaBox is 1683.78 x 2383.937 pt", r1.pdf.includes("/MediaBox [0 0 1683.78 2383.937]"));
ok("B2 sheet note names the paper", r.pdf.includes("paper B2"));
process.exit(fail ? 1 : 0);
