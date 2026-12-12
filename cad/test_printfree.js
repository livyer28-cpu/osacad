// Print check for a free-layout (board) project: generate, round-trip the DXF, plot to PDF, verify sizes against hand values.
const E = require("../app/engine.js"), C = require("./cadcore.js"); let fail = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) fail++; };
const P = Object.assign({}, E.DEFAULT, { area: 100, aspect: 1, floors: 1, free: { floors: [{ rooms: [{ name: "Hall", x: 0, y: 0, w: 10, h: 4, kind: "room" }, { name: "Bed", x: 0, y: 4, w: 5, h: 6 }, { name: "Kitchen", x: 5, y: 4, w: 5, h: 6 }] }] } });
const g = E.generate(P), PAP = { A4: [297, 210], A3: [420, 297], A1: [841, 594] };
const ext = d => { let bb = [1e9, 1e9, -1e9, -1e9]; d.ents.forEach(e => { [e.a, e.b, e.p, e.c].filter(Boolean).forEach(q => { bb[0] = Math.min(bb[0], q[0]); bb[1] = Math.min(bb[1], q[1]); bb[2] = Math.max(bb[2], q[0]); bb[3] = Math.max(bb[3], q[1]); }); }); return [bb[2] - bb[0], bb[3] - bb[1]]; };
ok("7 sheets generated for a one-floor free layout: " + g.sheets.length, g.sheets.length === 7);
g.sheets.forEach(sh => { const d = C.loadDXF(E.toDXF(sh)); const [wd, ht] = ext(d); ok(sh.title + ": DXF reloads, " + d.ents.length + " entities, extent " + wd.toFixed(1) + " x " + ht.toFixed(1) + " m", d.ents.length > 5 && wd > 0 && ht > 0);
  for (let [paper, sc] of [["A3", 100], ["A1", 50]]) { let r, pp = PAP[paper]; try { r = C.plotPDF(d, { scale: sc, mmPerUnit: 1000, paper }); } catch (e) {
      // refusal is the correct, safe behaviour when the sheet is larger than the paper: it must say so and name a scale that fits
      const need = e.fit && e.fit["need" + paper]; ok("  " + paper + " 1:" + sc + ": too big for the paper, refused with a fitting scale (1:" + need + "), no silent shrink", /does not fit/.test(e.message) && need > sc); r = C.plotPDF(d, { scale: need, mmPerUnit: 1000, paper }); sc = need; console.log("  INFO plotted at the suggested 1:" + need); }
    ok("  " + paper + " 1:" + sc + ": paper " + r.paperMm.join("x") + " mm, drawing " + r.drawingMm.map(x => x.toFixed(0)).join("x") + " mm >= entity extent/scale (text may extend it by up to 20 mm)", Math.abs(Math.max(...r.paperMm) - Math.max(...pp)) < 1.5 && r.drawingMm[0] >= wd * 1000 / sc - 0.6 && r.drawingMm[0] <= wd * 1000 / sc + 20 && r.drawingMm[1] >= ht * 1000 / sc - 0.6 && r.drawingMm[1] <= ht * 1000 / sc + 20);
    ok("  " + paper + ": no INCOMPLETE, nothing skipped " + JSON.stringify(r.skipped), !r.pdf.includes("INCOMPLETE") && Object.keys(r.skipped).length === 0);
    const fits = r.drawingMm[0] <= r.paperMm[0] - 20.01 && r.drawingMm[1] <= r.paperMm[1] - 20.01; console.log("  INFO " + sh.title + " " + paper + " 1:" + sc + " fits inside 10 mm margins: " + fits); } });
{ const fp = g.sheets.find(s => /FLOOR PLAN/.test(s.title)), [wd] = ext(C.loadDXF(E.toDXF(fp))); ok("floor plan extent width " + wd.toFixed(2) + " m contains the 10 m building (extent includes title, axes and dimensions)", wd >= 10 && wd <= 20); }
process.exit(fail ? 1 : 0);
