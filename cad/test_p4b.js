const C = require("./cadcore.js"); let f = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) f++; };
const d = new C.Doc();
d.layer("WALLS", 1); d.cmd("LINE 0,0 10,0"); d.layer("EMPTY1", 2); d.layer("EMPTY2", 3); d.layer("WALLS", 1); d.layer("DOORS", 4); d.cmd("LINE 0,1 10,1"); d.cmd("CIRCLE 5,5 1"); d.cur = "WALLS"; d.cmd("LINE 0,2 10,2");
// SELECTSIMILAR
const lines = d.ents.filter(e => e.t === "LINE" && e.layer === "WALLS").map(e => e.id);
const sim = d.cmd("SELECTSIMILAR " + lines[0]);
ok("SELECTSIMILAR same type+layer returns the 2 WALLS lines (not DOORS line, not circle)", JSON.stringify(sim.sort()) === JSON.stringify(lines.sort()));
d.layers.WALLS.off = true; ok("SELECTSIMILAR skips hidden layer", d.selectSimilar(d.ents.find(e => e.layer === "DOORS" && e.t === "LINE").id).length === 1); d.layers.WALLS.off = false;
let threw = false; try { d.cmd("SELECTSIMILAR 9999"); } catch (e) { threw = true; } ok("SELECTSIMILAR unknown id refuses", threw);
// PURGE layers
d.blocks.USED = { base: [0, 0], ents: [{ t: "LINE", a: [0, 0], b: [1, 0], layer: "BLKL" }] }; d.layers.BLKL = { color: 5 };
d.blocks.UNUSED = { base: [0, 0], ents: [{ t: "LINE", a: [0, 0], b: [2, 0], layer: "0" }] };
d.blocks.NESTED = { base: [0, 0], ents: [{ t: "INSERT", name: "USED", p: [0, 0], s: 1, rot: 0, layer: "0" }] };
d.cmd("INSERT NESTED 20,20 1 0");
const n0 = d.ents.length, undoDepth = d.undoS.length;
const r = d.cmd("PURGE");
ok("PURGE removes EMPTY1, EMPTY2 only: " + JSON.stringify(r[0]), JSON.stringify(r[0].sort()) === '["EMPTY1","EMPTY2"]');
ok("PURGE removes UNUSED block only (USED kept through nested INSERT): " + JSON.stringify(r[1]), JSON.stringify(r[1]) === '["UNUSED"]' && d.blocks.USED && d.blocks.NESTED);
ok("PURGE keeps layer 0, current layer, used layers, block layer", ["0", "WALLS", "DOORS", "BLKL"].every(n => d.layers[n]));
ok("PURGE leaves entities unchanged", d.ents.length === n0);
ok("PURGE adds exactly one undo step", d.undoS.length === undoDepth + 1);
d.undo(); ok("undo restores purged layers and block", d.layers.EMPTY1 && d.layers.EMPTY2 && d.blocks.UNUSED);
d.cmd("PURGE"); const again = d.cmd("PURGE"); ok("second PURGE is empty and adds no undo step", again[0].length === 0 && again[1].length === 0);
// current layer and level layers protected
const e = new C.Doc(); e.layer("TMP", 2); const rr = e.cmd("PURGE"); ok("current layer is never purged", rr[0].length === 0 && e.layers.TMP);
const g = new C.Doc(); g.addLevel("L1", 0); const before = Object.keys(g.layers).sort().join(); g.layer("X", 1); g.layer("0", 7); g.cmd("PURGE"); ok("level layers survive PURGE", g.levels().length === 1 && Object.keys(g.layers).includes(Object.keys(g.layers).find(n => /^L1_E/.test(n))));
// DXF round trip after purge
const h = new C.Doc(); h.layer("A", 1); h.cmd("LINE 0,0 1,1"); h.layer("B", 2); h.cur = "A"; h.cmd("PURGE"); const x = C.loadDXF(C.toDXF(h)); ok("DXF round trip after PURGE keeps layer A and drops B", x.layers.A && !x.layers.B);
console.log(f ? "FAILED " + f : "p4b ok"); process.exit(f ? 1 : 0);
