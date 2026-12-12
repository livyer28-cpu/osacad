/* RC64: quantity table (lengths and areas per layer, unit required, CSV + PDF). Expected values are worked by hand. */
const C = require("./cadcore.js"), fs = require("fs"), cp = require("child_process"); let bad = 0, n = 0; const ok = (nm, c) => { n++; console.log((c ? "PASS " : "FAIL ") + nm); if (!c) bad++; };
const near = (a, b) => Math.abs(a - b) < 1e-4;
const mk = () => { const d = new C.Doc(); d.layer("WALLS", 3); d.layer("SLAB", 5); d.layer("HID", 2);
  d.add({ t: "LINE", a: [0, 0], b: [3, 4], layer: "WALLS" });                                   /* 5 */
  d.add({ t: "PLINE", pts: [[0, 0], [4, 0], [4, 3], [0, 3]], closed: true, layer: "SLAB" });     /* perimeter 14, area 12 */
  d.add({ t: "CIRCLE", c: [0, 0], r: 2, layer: "SLAB" });                                        /* area 4 pi */
  d.add({ t: "ARC", c: [0, 0], r: 10, a0: 0, a1: 90, layer: "WALLS" });                          /* 5 pi */
  d.add({ t: "LINE", a: [0, 0], b: [0, 6], layer: "HID" }); d.layers.HID.off = true; return d; };
const q = C.qtyTable(mk(), { unit: "m" }), R = n => q.rows.find(r => r.layer === n);
ok("WALLS: line 5 and arc 5 pi", near(R("WALLS").len, 5) && near(R("WALLS").arc, 5 * Math.PI));
ok("SLAB: perimeter 14, polyline area 12, circle area 4 pi, one circle", near(R("SLAB").len, 14) && near(R("SLAB").parea, 12) && near(R("SLAB").carea, 4 * Math.PI) && R("SLAB").n === 1);
ok("hidden layer is included and marked", R("HID").hidden === true && near(R("HID").len, 6) && /^HID\*,/m.test(q.csv));
ok("totals add the columns (length 5+14+6=25)", near(q.total.len, 25) && near(q.total.parea, 12));
ok("units are stated in the headers and notes (m and m2)", /Length of lines and polylines \(m\)/.test(q.csv) && /Closed polyline area \(m2\)/.test(q.csv) && q.notes[0].includes("areas in m2"));
ok("area columns are not combined: no 'total area' column", !/total area/i.test(q.csv));
for (const bu of [undefined, "", "   "]) { let m = ""; try { C.qtyTable(mk(), { unit: bu }); } catch (e) { m = e.message; } ok("missing unit is refused: " + JSON.stringify(bu), /needs the drawing unit/.test(m)); }
{ let m = ""; try { C.qtyTable(mk(), { unit: "m;rm" }); } catch (e) { m = e.message; } ok("odd unit text is refused", /unit:/.test(m)); }
{ const d = mk(); d.layer("=HYP", 1); d.add({ t: "LINE", a: [0, 0], b: [1, 0], layer: "=HYP" }); const c = C.qtyTable(d, { unit: "cm" }).csv; ok("a layer name starting with = is neutralised in the CSV", /\n'=HYP,/.test(c)); }
{ const d = new C.Doc(); d.layer("بلاطة", 3); d.add({ t: "LINE", a: [0, 0], b: [2, 0], layer: "بلاطة" }); const r = C.qtyTable(d, { unit: "m" }); ok("Arabic layer name stays in the CSV, prints ? in the PDF, and a note says so", r.csv.includes("بلاطة") && !/[^\x00-\x7f]/.test(r.pdf) && r.notes.some(x => /non-Latin/.test(x))); }
{ const d = new C.Doc(); for (let i = 0; i < 120; i++) { d.layer("L" + i, 1 + i % 7); d.add({ t: "LINE", a: [0, 0], b: [i + 1, 0], layer: "L" + i }); } const r = C.qtyTable(d, { unit: "m" }); fs.writeFileSync("/tmp/qt_test.pdf", Buffer.from(r.pdf, "latin1")); let info = ""; try { info = cp.execSync("pdfinfo /tmp/qt_test.pdf 2>&1").toString(); } catch (e) { info = String(e.stdout || e); }
  ok("120 layers make a valid multi-page PDF (" + r.pages + " pages; pdfinfo agrees)", r.pages >= 4 && new RegExp("Pages:\\s+" + r.pages).test(info) && near(r.total.len, 120 * 121 / 2)); const txt = (() => { try { return cp.execSync("pdftotext -layout /tmp/qt_test.pdf - 2>&1").toString(); } catch (e) { return ""; } })(); ok("last layer and TOTAL are in the PDF text", /L119\s+120/.test(txt) && /TOTAL\s+7260/.test(txt)); }
ok("PDF starts with the header and ends with %%EOF", q.pdf.startsWith("%PDF-1.4") && /%%EOF\n$/.test(q.pdf));
console.log("checks=" + n + " failures=" + bad); process.exit(bad ? 1 : 0);
