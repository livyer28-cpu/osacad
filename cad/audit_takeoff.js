const C = require("/tmp/osacad-new/cad/cadcore.js");
const P = (l, v) => console.log(l + " = " + (typeof v === "object" ? JSON.stringify(v) : v));

// 1) an ARC-only layer, formwork
let d = new C.Doc(); d.layer("ARCONLY", 1); d.arc([0, 0], 10, 0, 90);
const b1 = d.boq()[0];
P("ARC layer: boq.length", b1.length);
P("ARC layer: boq.arcLength", +b1.arcLength.toFixed(4));
const T1 = C.takeoff(d, { unit: "m" });
const r1 = T1.rows.find(r => r.key === "ARCONLY");
P("ARC layer: takeoff row {len,arc}", { len: r1.len, arc: r1.arc });
const c1 = C.takeoffCalc(r1, { cls: "formwork", h: 3000 }, 1);
P("ARC layer: formwork items", c1.items);
P("ARC layer: formwork blocked", c1.blocked);

// 2) slab 5x4 with a 1x1 opening
let s = new C.Doc(); s.layer("SLAB", 1);
s.pline([[0, 0], [5, 0], [5, 4], [0, 4]], true);
s.pline([[1, 1], [2, 1], [2, 2], [1, 2]], true);
const b2 = s.boq()[0];
P("SLAB: boq.area (outer 20 + opening 1)", b2.area);
const T2 = C.takeoff(s, { unit: "m" });
const r2 = T2.rows.find(r => r.key === "SLAB");
const c2 = C.takeoffCalc(r2, { cls: "concrete", thk: 200 }, 1);
P("SLAB: concrete items", c2.items.map(x => x.label + "=" + x.v + x.u));
P("SLAB: what it should be (20-1)*0.2", 3.8);

// 3) export headings and notes
const bk = C.takeoffBook(T2, [{ cls: "concrete", thk: 200 }], 1);
P("CSV header line", bk.csv.split("\n")[0].replace(/^\ufeff/, ""));
P("CSV notes row", bk.csv.split("\n").filter(l => /openings|Basis|Notes/.test(l)).slice(0, 2));

// 4) bulge in length and area
let g = new C.Doc(); g.layer("BULGE", 1);
const id = g.pline([[0, 0], [10, 0]], false); g.ents[g.ents.length - 1].bul = [1];
P("bulged open pline (chord 10, bulge 1 = semicircle): plLength", +C.plLength(g.ents[g.ents.length - 1]).toFixed(4));
P("  expected pi*5", +(Math.PI * 5).toFixed(4));
let g2 = new C.Doc(); g2.layer("BULGE2", 1);
g2.pline([[0, 0], [10, 0]], true); g2.ents[g2.ents.length - 1].bul = [1, 0];
P("bulged closed pline: plArea", +C.plArea(g2.ents[g2.ents.length - 1]).toFixed(4));
P("  expected half disc pi*25/2", +(Math.PI * 25 / 2).toFixed(4));
