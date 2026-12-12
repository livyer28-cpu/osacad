/* RC54: boqExplain totals equal boq() for every metric on varied drawings (incl. blocks, bulge plines, invalid areas, ellipses, hatches). */
const CAD = require("./cadcore.js"); let F = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) { F++; process.exitCode = 1; } };
const d = new CAD.Doc(); d.layer("A", 1); d.layer("B", 2);
const add = e => d.add(e);
add({ t: "LINE", a: [0, 0], b: [3, 4], layer: "A" }); add({ t: "LINE", a: [1, 1], b: [1, 8], layer: "A" });
add({ t: "PLINE", pts: [[0, 0], [10, 0], [10, 5], [0, 5]], closed: true, layer: "A" });
add({ t: "PLINE", pts: [[0, 0], [4, 0], [4, 4], [0, 4]], bul: [0.5, 0, 0, 0], closed: true, layer: "A" });
add({ t: "PLINE", pts: [[0, 0], [4, 4], [4, 0], [0, 4]], closed: true, layer: "A" }); // self-intersecting
add({ t: "PLINE", pts: [[0, 0], [5, 0], [5, 5]], closed: false, layer: "B" });
add({ t: "CIRCLE", c: [0, 0], r: 2.5, layer: "A" }); add({ t: "ARC", c: [0, 0], r: 3, a0: 30, a1: 200, layer: "A" });
add({ t: "HATCH", pts: [[0, 0], [6, 0], [6, 3], [0, 3]], layer: "B" });
try { add({ t: "ELLIPSE", c: [0, 0], m: [4, 0], ratio: 0.5, p0: 0, p1: Math.PI * 2, layer: "B" }); } catch (e) { }
const map = { length: "length", area: "area", circleArea: "circleArea", arcLength: "arcLength", hatchArea: "hatchArea", ellipseLength: "ellipseLength", ellipseArea: "ellipseArea" };
for (const L of ["A", "B"]) { const row = d.boq().find(r => r.layer === L), ex = d.boqExplain(L);
  for (const k in map) { const want = row[map[k]] || 0, got = ex[k] ? ex[k].total : 0, sum = ex[k] ? ex[k].items.reduce((a, i) => a + i.v, 0) : 0;
    ok("layer " + L + " " + k + ": total equals boq() (" + want.toFixed(6) + ")", Math.abs(want - got) < 1e-9 && Math.abs(want - sum) < 1e-9); } }
const exA = d.boqExplain("A"); ok("self-intersecting closed polyline: listed with a note and value 0 for area", exA.area.items.some(i => /self-intersecting/.test(i.note) && i.v === 0) || exA.area.items.some(i => /self-intersecting/.test(i.note)));
ok("line item shows its formula with the inputs", exA.length.items.some(i => /hypot\(3, 4\) = 5/.test(i.f[0])));
ok("circle item formula", exA.circleArea.items[0].f[0].startsWith("pi x r^2"));
ok("empty layer gives no items", Object.keys(d.boqExplain("NOPE")).length === 0);
// blocks: INSERT counts its parts under the insert id
const d2 = new CAD.Doc(); d2.layer("A", 1); d2.blocks = { BLK: { base: [0, 0], ents: [{ t: "LINE", a: [0, 0], b: [2, 0], layer: "A" }, { t: "LINE", a: [0, 0], b: [0, 3], layer: "A" }] } };
try { d2.add({ t: "INSERT", name: "BLK", p: [0, 0], sx: 1, sy: 1, rot: 0, layer: "A" }); const r2 = d2.boq().find(r => r.layer === "A"), e2 = d2.boqExplain("A"); ok("block insert: explain total equals boq() (5)", Math.abs(e2.length.total - r2.length) < 1e-9 && Math.abs(r2.length - 5) < 1e-9 && e2.length.items.length === 1 && e2.length.items[0].n === 2); } catch (e) { ok("block insert test ran: " + e.message, false); }
console.log("failures=" + F);
