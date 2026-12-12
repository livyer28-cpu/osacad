// A bulged polyline segment whose end points coincide (zero chord) must not produce NaN geometry.
const C = require("./cadcore.js"); let fail = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) fail++; };
const e = { t: "PLINE", pts: [[0, 0], [0, 0], [4, 0]], bul: [1, 0], closed: false };
const segs = C.plSegs(e), fin = a => JSON.stringify(a).indexOf("null") < 0;
ok("plSegs finite, covers (0,0)->(4,0)", fin(segs) && segs.length === 2 && segs[1][1][0] === 4);
ok("plLength is 4 (hand-computed: zero chord + 4)", C.plLength(e) === 4);
ok("plArea finite", Number.isFinite(C.plArea(Object.assign({}, e, { closed: true }))));
const d = new C.Doc(); d.ents.push(Object.assign({ id: 1, layer: "0" }, e)); d.nid = 2;
ok("bbox finite [0,0,4,0]", JSON.stringify(d.bbox(d.ents[0])) === "[0,0,4,0]");
ok("plot works", C.plotPDF(d, { scale: 1, mmPerUnit: 1, paper: "A4" }).polylines === 1);
ok("DXF save has no NaN", !/NaN|null/.test(C.toDXF(d)));
const e2 = { t: "PLINE", pts: [[0, 0], [2, 0], [2, 0], [0, 0]], bul: [0.5, 1, 0.5, 0], closed: true }; ok("closed with a zero-chord bulge: segments finite", fin(C.plSegs(e2)) && Number.isFinite(C.plLength(e2)) && C.plLength(e2) > 0);
const e3 = { t: "PLINE", pts: [[0, 0], [2, 0]], bul: [1], closed: false }; ok("normal semicircle unchanged: length pi", Math.abs(C.plLength(e3) - Math.PI) < 1e-9);
process.exit(fail ? 1 : 0);
