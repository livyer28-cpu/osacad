/* RC65: box select with an explicit mode, select by layer, quick dimension text edit. Hand-worked numbers. */
const C = require("./cadcore.js"); let bad = 0, n = 0; const ok = (nm, c) => { n++; console.log((c ? "PASS " : "FAIL ") + nm); if (!c) bad++; };
const d = new C.Doc(); d.layer("A", 3); d.layer("B", 5);
const inside = d.add({ t: "LINE", a: [1, 1], b: [2, 2], layer: "A" }).id, cross = d.add({ t: "LINE", a: [3, 1], b: [8, 1], layer: "A" }).id, outside = d.add({ t: "LINE", a: [20, 20], b: [21, 21], layer: "B" }).id;
const box = [[0, 0], [5, 5]];
ok("window mode: only the line fully inside", JSON.stringify(d.selectWindow(box[0], box[1], "window")) === JSON.stringify([inside]));
ok("crossing mode: inside and the line that crosses the edge, not the far one", JSON.stringify(d.selectWindow(box[0], box[1], "crossing").sort()) === JSON.stringify([inside, cross].sort()));
ok("the order of the corners does not change the result in a given mode", JSON.stringify(d.selectWindow(box[1], box[0], "window")) === JSON.stringify([inside]) && d.selectWindow(box[1], box[0], "crossing").length === 2);
ok("without a mode the old rule holds: second corner right = window, left = crossing", d.selectWindow(box[0], box[1]).length === 1 && d.selectWindow(box[1], box[0]).length === 2);
{ const r = d.selectLayer("A"); ok("select by layer A gives its 2 entities", r.ids.length === 2 && r.skipped === 0); }
d.layers.B.lock = true; { const r = d.selectLayer("B"); ok("locked layer: nothing selected, reason reported, count skipped", r.ids.length === 0 && r.skipped === 1 && r.why === "locked"); }
d.layers.B.lock = false; d.layers.B.off = true; ok("off layer is skipped", d.selectLayer("B").why === "off"); d.layers.B.off = false; d.layers.B.frz = true; ok("frozen layer is skipped", d.selectLayer("B").why === "frozen");
{ let m = ""; try { d.selectLayer("NOPE"); } catch (e) { m = e.message; } ok("unknown layer is an error", /unknown layer: NOPE/.test(m)); }
const dd = new C.Doc(); const out = dd.dimAligned([0, 0], [10, 0], 3); const tx = dd.ents.find(e => e.t === "TEXT"), h0 = tx.h, p0 = tx.p.slice(), nEnt = dd.ents.length, lines0 = JSON.stringify(dd.ents.filter(e => e.t === "LINE"));
/* 0.31.252: the check set the height to 2.5 and required that it CHANGED - but 2.5 is the RC92 default now (cadcore.js:
   2.5 mm in the drawing's own units), so h0 was already 2.5 and the check could never be true. It sets 4.0 instead: the
   point of the check is that dimTextEdit applies a new height, not which number it was. */
dd.dimTextEdit(tx.id, { h: 4.0, dx: 1, dy: -0.5 });
ok("dimension text: height set to 4.0", dd.get(tx.id).h === 4.0 && h0 !== 4.0);
ok("dimension text: moved by (1, -0.5)", Math.abs(dd.get(tx.id).p[0] - (p0[0] + 1)) < 1e-12 && Math.abs(dd.get(tx.id).p[1] - (p0[1] - 0.5)) < 1e-12);
ok("dimension lines are untouched and no entity added (not associative)", JSON.stringify(dd.ents.filter(e => e.t === "LINE")) === lines0 && dd.ents.length === nEnt);
dd.undo(); ok("undo restores height and position", dd.get(tx.id).h === h0 && dd.get(tx.id).p[0] === p0[0]);
for (const bad_ of [0, -1, "x"]) { let m = ""; try { dd.dimTextEdit(tx.id, { h: bad_ }); } catch (e) { m = e.message; } ok("bad height refused: " + bad_, /above 0/.test(m)); }
{ let m = ""; try { dd.dimTextEdit(dd.ents.find(e => e.t === "LINE").id, { h: 1 }); } catch (e) { m = e.message; } ok("a line is refused", /not a dimension text/.test(m)); }
{ const d2 = new C.Doc(); const t2 = d2.add({ t: "TEXT", p: [0, 0], h: 1, s: "x", layer: "0" }); let m = ""; try { d2.dimTextEdit(t2.id, { h: 2 }); } catch (e) { m = e.message; } ok("ordinary text (not on DIM) is refused", /not a dimension text/.test(m)); }
console.log("checks=" + n + " failures=" + bad); process.exit(bad ? 1 : 0);
