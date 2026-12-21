/* 0.31.275 — the parent's rule: no quantity may be silently excluded.
   Four cases, each with the number worked by hand in the comment. */
const C = require("./cadcore.js"); let bad = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) bad++; };
const near = (a, b, e) => Math.abs(a - b) < (e || 1e-3);
const row = (d, key) => C.takeoff(d, { unit: "m" }).rows.find(r => r.key === key);

// 1) a layer made only of arcs: r=10, 0..90 = 15.708 m. Formwork h=3000 mm -> 15.708 x 3 = 47.124 m2.
let a = new C.Doc(); a.layer("ARCONLY", 1); a.arc([0, 0], 10, 0, 90);
const ra = row(a, "ARCONLY"), ca = C.takeoffCalc(ra, { cls: "formwork", h: 3000 }, 1);
ok("an arc-only layer computes instead of going empty", ca.blocked.length === 0 && ca.items.length === 2);
ok("arc length 15.708 m gives formwork 47.124 m2", near(ca.items[0].v, 10 * Math.PI / 2, 1e-3) && near(ca.items[1].v, 10 * Math.PI / 2 * 3, 1e-3));
ok("the row says the arc was included", ca.notes.some(n => /arc length included/i.test(n)));

// 2) slab 5x4 with a 1x1 opening: 20 - 1 = 19 m2, x 0.2 = 3.8 m3 (the old code gave 21 and 4.2).
let s = new C.Doc(); s.layer("SLAB", 1);
s.pline([[0, 0], [5, 0], [5, 4], [0, 4]], true); s.pline([[1, 1], [2, 1], [2, 2], [1, 2]], true);
const rs = row(s, "SLAB"), cs = C.takeoffCalc(rs, { cls: "concrete", thk: 200 }, 1);
ok("a 1x1 opening inside a 5x4 slab is deducted: 19 m2", near(rs.parea, 19) && rs.holes === 1 && near(rs.holeArea, 1));
ok("the concrete volume is 3.8 m3, not 4.2", near(cs.items[0].v, 19) && near(cs.items[cs.items.length - 1].v, 3.8));
ok("the deduction is shown as its own line", cs.items.some(x => /Holes deducted: 1 \(1 m2\)/.test(x.label) && near(x.v, -1)));

// 3) three loops deep: 10x10 outer, 4x4 hole, 1x1 island inside the hole -> 100 - 16 + 1 = 85.
let n = new C.Doc(); n.layer("NEST", 1);
n.pline([[0, 0], [10, 0], [10, 10], [0, 10]], true); n.pline([[3, 3], [7, 3], [7, 7], [3, 7]], true); n.pline([[4.5, 4.5], [5.5, 4.5], [5.5, 5.5], [4.5, 5.5]], true);
const rn = row(n, "NEST");
ok("nesting is even-odd: 100 - 16 + 1 = 85 m2", near(rn.parea, 85) && rn.holes === 1 && near(rn.holeArea, 16));

// 4) a full ellipse is a closed shape and counts: 4x4 square 16 + ellipse r=2 (12.5664) = 28.5664 m2.
let e = new C.Doc(); e.layer("MIX", 1); e.pline([[0, 0], [4, 0], [4, 4], [0, 4]], true); e.ellipse([10, 10], [2, 0], 1);
const re = row(e, "MIX"), ce = C.takeoffCalc(re, { cls: "concrete", thk: 100 }, 1);
ok("a full ellipse counts as area: 16 + 12.5664 = 28.5664 m2", near(re.earea, Math.PI * 4, 1e-3) && near(ce.items[0].v, 16 + Math.PI * 4, 1e-3));
ok("the row says elliptical arcs are not counted", ce.notes.some(x => /elliptical arcs are not/i.test(x)));
// 5) a hatch is NOT counted in concrete (it normally fills a boundary that is already counted), and the row
//    names it and its area instead of dropping it: 4x4 square = 16 m2, hatch over 2x2 = 4 m2, still 16 m2.
let h = new C.Doc(); h.layer("HAT", 1); h.pline([[0, 0], [4, 0], [4, 4], [0, 4]], true); h.hatch([[1, 1], [3, 1], [3, 3], [1, 3]]);
const rh = row(h, "HAT"), ch = C.takeoffCalc(rh, { cls: "concrete", thk: 100 }, 1);
ok("a hatch is not counted as concrete area (16 m2, not 20)", near(ch.items[0].v, 16));
ok("the row names the hatch area it left out", ch.notes.some(x => /hatch areas are not counted \(4 m2\)/.test(x)));
// 6) loops that TOUCH - ordinary on a structural sheet, and the case a bare vertex probe gets wrong.
//    a) an opening sharing the left edge of the slab: 10x10 minus 4x4 = 84 m2
let t1 = new C.Doc(); t1.layer("EDGE", 1);
t1.pline([[0, 0], [10, 0], [10, 10], [0, 10]], true); t1.pline([[0, 3], [4, 3], [4, 7], [0, 7]], true);
const rt1 = row(t1, "EDGE");
ok("an opening sharing an edge is deducted: 100 - 16 = 84 m2", near(rt1.parea, 84) && rt1.holes === 1 && near(rt1.holeArea, 16));
//    b) an opening sharing one corner with the slab: 100 - 4 = 96 m2
let t2 = new C.Doc(); t2.layer("CORNER", 1);
t2.pline([[0, 0], [10, 0], [10, 10], [0, 10]], true); t2.pline([[0, 0], [2, 0], [2, 2], [0, 2]], true);
const rt2 = row(t2, "CORNER");
ok("an opening sharing a corner is deducted: 100 - 4 = 96 m2", near(rt2.parea, 96) && rt2.holes === 1 && near(rt2.holeArea, 4));
//    c) clockwise outer loop with a counter-clockwise opening: orientation must not matter
let t3 = new C.Doc(); t3.layer("CW", 1);
t3.pline([[0, 0], [0, 10], [10, 10], [10, 0]], true); t3.pline([[2, 2], [4, 2], [4, 4], [2, 4]], true);
const rt3 = row(t3, "CW");
ok("a clockwise outer loop still deducts its opening: 100 - 4 = 96 m2", near(rt3.parea, 96) && rt3.holes === 1);
process.exit(bad ? 1 : 0);
