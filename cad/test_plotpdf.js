const C = require("./cadcore.js"); let fail = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) fail++; };
const d = new C.Doc(); d.line([0, 0], [10, 0]); d.line([10, 0], [10, 5]); d.circle([5, 2.5], 2); d.text([1, 1], 0.5, "A");
const thr = f => { try { f(); return null; } catch (e) { return e.message; } };
ok("no scale refused", /scale/.test(thr(() => C.plotPDF(d, { mmPerUnit: 1000, paper: "A4" }))));
ok("no unit refused", /mm per drawing unit/.test(thr(() => C.plotPDF(d, { scale: 50, paper: "A4" }))));
ok("no paper refused", /paper/.test(thr(() => C.plotPDF(d, { scale: 50, mmPerUnit: 1000 }))));
const r = C.plotPDF(d, { scale: 50, mmPerUnit: 1000, paper: "A4" });
ok("size 10 m x 5 m at 1:50 = 200 x 100 mm", Math.abs(r.drawingMm[0] - 200) < 1e-9 && Math.abs(r.drawingMm[1] - 100) < 1e-9);
ok("fits A4 portrait 210 wide with 10 margin? 200>190 so landscape", r.paperMm[0] === 297 && r.paperMm[1] === 210);
ok("Latin TEXT is plotted (Tj at the right size 0.5 m / 50 = 10 mm = 28.346 pt), nothing skipped", r.entities === 4 && /BT \/F1 28\.346 Tf 1 0 0 1 \S+ \S+ Tm \(A\) Tj ET/.test(r.pdf.replace("-0 1","-0 1")) && Object.keys(r.skipped).length === 0 && r.incomplete === false);
const dA = new C.Doc(); dA.line([0, 0], [10, 0]); dA.line([10, 0], [10, 5]); dA.circle([5, 2.5], 2); dA.text([1, 1], 0.5, "\u0645\u0631\u062d\u0628\u0627"); const rA = C.plotPDF(dA, { scale: 50, mmPerUnit: 1000, paper: "A4" });
// first line: x0 offset = (297-200)/2 = 48.5 mm -> pt 137.480 ; y: (210-100)/2=55 mm -> 155.906
ok("first line coordinates hand-computed", r.pdf.includes("137.48 155.906 m") && r.pdf.includes("704.409 155.906 l"));
ok("MediaBox A4 landscape", r.pdf.includes("/MediaBox [0 0 841.89 595.276]"));
ok("too big refused, no shrink", /does not fit/.test(thr(() => C.plotPDF(d, { scale: 10, mmPerUnit: 1000, paper: "A4" }))));
ok("incomplete flag + on-sheet warning for Arabic TEXT", rA.incomplete === true && rA.pdf.includes("INCOMPLETE PLOT - NOT SHOWN: TEXT non-Latin Arabic x1") && rA.pdf.includes("NOT FOR SITE USE"));
ok("warning drawn twice (top and bottom)", rA.pdf.split("INCOMPLETE PLOT").length === 3);
ok("scale note always present", r.pdf.includes("Scale 1:50 at 1000 mm per drawing unit, paper A4"));
const d2 = new C.Doc(); d2.line([0, 0], [10, 0]); const r2 = C.plotPDF(d2, { scale: 50, mmPerUnit: 1000, paper: "A4" });
ok("complete plot: no warning", r2.incomplete === false && !r2.pdf.includes("INCOMPLETE"));
d2.raw = [{ type: "DIMENSION", pairs: [] }]; const r3 = C.plotPDF(d2, { scale: 50, mmPerUnit: 1000, paper: "A4" });
ok("DIMENSION without geometry counted and warned", r3.skipped["DIMENSION without drawable geometry"] === 1 && r3.pdf.includes("DIMENSION without drawable geometry x1"));
d2.raw = [{ type: "LEADER", pairs: [] }]; const r3b = C.plotPDF(d2, { scale: 50, mmPerUnit: 1000, paper: "A4" }); ok("other kept raw entity counted and warned", r3b.skipped["kept LEADER"] === 1 && r3b.pdf.includes("kept LEADER x1")); d2.raw = [];
const d3 = new C.Doc(); d3.line([0, 0], [10, 0]); d3.text([0, 0], 1, "x");
ok("warning margin: 10 m at 1:50 needs 200+28 mm, fits A4 landscape only", C.plotPDF(d3, { scale: 50, mmPerUnit: 1000, paper: "A4" }).paperMm[0] === 297 && /does not fit/.test(thr(() => C.plotPDF(d3, { scale: 50, mmPerUnit: 1000, paper: "A4", margin: 10 }) && C.plotPDF(d3, { scale: 20, mmPerUnit: 1000, paper: "A4" }))));
{ const d4 = new C.Doc(); d4.line([0, 0], [0, 269]); d4.raw = [{ type: "HATCH" }]; const rr = (() => { try { C.plotPDF(d4, { scale: 1, mmPerUnit: 1, paper: "A4" }); return ""; } catch (e) { return e.message; } })(); ok("269 mm line + warning boxes no longer fits A4 (was overlapping)", /does not fit/.test(rr)); d4.ents[0].b = [0, 255]; d4.raw = [{ type: "HATCH" }]; const r4 = C.plotPDF(d4, { scale: 1, mmPerUnit: 1, paper: "A4" });
    const ys = [...r4.pdf.matchAll(/ ([\d.]+) [ml]\n/g)].map(m => +m[1]); ok("lowest geometry point is above the bottom box (>= 46 pt + 4)", Math.min(...ys) >= 50);
  ok("top-most geometry below the top box (<= H - 36 - 4 pt)", Math.max(...ys) <= r4.paperMm[1] * 72 / 25.4 - 40); }
{ const d5 = new C.Doc(); d5.line([0, 0], [1, 0]); d5.arc([0, 0], 5, 0, 0); d5.arc([0, 0], 5, 0, 360); d5.arc([0, 0], 5, 10, 90); const r5 = C.plotPDF(d5, { scale: 1, mmPerUnit: 1, paper: "A4" });
  ok("ARC with equal angles is not guessed: listed as not plotted, plot marked incomplete", r5.skipped["ARC with equal angles"] === 2 && r5.incomplete && r5.entities === 2); }
const xr = r.pdf.indexOf("xref"), so = +r.pdf.match(/startxref\n(\d+)/)[1]; ok("startxref points at xref", so === xr);
const offs = [...r.pdf.matchAll(/(\d{10}) 00000 n/g)].map(m => +m[1]); ok("xref offsets point at objects", offs.every((o, i) => r.pdf.startsWith((i + 1) + " 0 obj", o)));
d.layers["0"].off = true; ok("hidden layer: nothing to plot", /nothing/.test(thr(() => C.plotPDF(d, { scale: 50, mmPerUnit: 1000, paper: "A4" }))));
{ // stub rasterizer path: Arabic text becomes an ImageMask, no INCOMPLETE
  let calls = [];
  const stub = (s, h, rtl) => { calls.push([s, h, rtl]); return { w: 8, h: 8, hex: "ff".repeat(8), wMm: 8, hMm: 8, baseMm: 2 }; };
  const rr = C.plotPDF(dA, { scale: 50, mmPerUnit: 1000, paper: "A4", raster: stub });
  ok("stub raster called once for Arabic text", calls.length === 1 && calls[0][0] === "\u0645\u0631\u062d\u0628\u0627");
  ok("Arabic drawn as ImageMask, not flagged", /\/ImageMask true/.test(rr.pdf) && rr.incomplete === false && !rr.pdf.includes("INCOMPLETE"));
  ok("PDF stays pure ASCII", /^[\x00-\x7f]*$/.test(rr.pdf));
  const bad = C.plotPDF(dA, { scale: 50, mmPerUnit: 1000, paper: "A4", raster: () => { throw new Error("x"); } });
  ok("raster failure is flagged INCOMPLETE", bad.incomplete === true && bad.pdf.includes("could not be drawn"));
}
{ // base direction of TEXT follows the first strong letter (Arabic first = RTL, Latin first = LTR)
  const seen = {}; const st = (str, h, rtl) => { seen[str] = rtl; return { w: 8, h: 8, hex: "ff".repeat(8), wMm: 8, hMm: 8, baseMm: 2 }; };
  const dm = new C.Doc(); dm.line([0, 0], [10, 0]); const A1 = "\u063a\u0631\u0641\u0629 12.5 room", A2 = "room \u063a\u0631\u0641\u0629";
  dm.text([1, 1], 0.5, A1); dm.text([1, 2], 0.5, A2); C.plotPDF(dm, { scale: 50, mmPerUnit: 1000, paper: "A4", raster: st });
  ok("Arabic-first TEXT is rasterised right-to-left", seen[A1] === true);
  ok("Latin-first mixed TEXT is rasterised left-to-right", seen[A2] === false);
}
{ // no-fit error carries the numbers needed to guide the user; nothing is changed automatically
  const dn = new C.Doc(); dn.line([0, 0], [86, 0]); dn.line([0, 0], [0, 115.65]);
  let er = null; try { C.plotPDF(dn, { scale: 1, mmPerUnit: 1000, paper: "A4" }); } catch (e) { er = e; }
  ok("no-fit error reports size in drawing units and standard scales (86 x 115.65 m: 1:500 on A4/A3, 1:150 on A1)", er && er.fit && Math.abs(er.fit.unitsW - 86) < 1e-9 && Math.abs(er.fit.unitsH - 115.65) < 1e-9 && er.fit.need === 500 && er.fit.needA3 === 500 && er.fit.needA1 === 150);
  const o5 = C.plotPDF(dn, { scale: 500, mmPerUnit: 1000, paper: "A4" }); ok("suggested 1:500 really fits A4: 172 x 231.3 mm", Math.abs(o5.drawingMm[0] - 172) < 1e-9 && Math.abs(o5.drawingMm[1] - 231.3) < 1e-6);
  let er2 = null; try { C.plotPDF(dn, { scale: 300, mmPerUnit: 1000, paper: "A4" }); } catch (e) { er2 = e; } ok("1:300 (below the suggested 1:500) is refused, not shrunk", er2 && /does not fit/.test(er2.message));
}
console.log(fail ? "FAILED" : "ALL PASS"); process.exit(fail ? 1 : 0);
