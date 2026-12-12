// Raw SPLINE (top level and inside blocks, nested, scaled, rotated) and block MTEXT are DISPLAYED (view only) at the right place; undrawable ones are counted.
const C = require("./cadcore.js"); let fail = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) fail++; };
const sp = (ctrl, extra) => { const pr = [["0", "SPLINE"], ["8", "0"], ["70", "8"], ["71", "3"], ["73", String(ctrl.length)]]; const kn = [0, 0, 0, 0, 1, 1, 1, 1]; kn.forEach(k => pr.push(["40", String(k)])); ctrl.forEach(c => { pr.push(["10", String(c[0])]); pr.push(["20", String(c[1])]); pr.push(["30", "0"]); }); return { type: "SPLINE", pairs: pr.concat(extra || []) }; };
const d = new C.Doc(); d.raw = [sp([[0, 0], [1, 2], [3, 2], [4, 0]])];
let g = C.rawGeom(d); ok("top-level SPLINE becomes a display item", g.items.length === 1 && g.items[0].t === "SP");
const q = g.items[0].pts; ok("starts and ends on the end control points", Math.hypot(q[0][0] - 0, q[0][1] - 0) < 1e-9 && Math.hypot(q[q.length - 1][0] - 4, q[q.length - 1][1]) < 1e-9);
ok("curve peak is the hand-computed 1.5 at the middle (cubic Bezier 0,2,2,0)", Math.abs(Math.max(...q.map(u => u[1])) - 1.5) < 0.01);
ok("document unchanged: still raw, not converted", d.raw.length === 1 && d.ents.length === 0);
const bad = new C.Doc(); const b3 = sp([[0, 0], [1, 2], [3, 2], [4, 0]]); b3.pairs = b3.pairs.map(p => p[0] === "30" ? ["30", "5"] : p); bad.raw = [b3]; const gb = C.rawGeom(bad);
ok("3D spline not drawn, counted as skipped", gb.items.length === 0 && gb.skipped === 1);
// block
const e = new C.Doc(); e.blocks.B = { base: [0, 0], ents: [], raw: [sp([[0, 0], [1, 2], [3, 2], [4, 0]]), { type: "MTEXT", pairs: [[0, "MTEXT"], [8, "0"], [10, "1"], [20, "1"], [40, "0.5"], [1, "hi"]] }] };
e.ents.push({ id: 1, t: "INSERT", name: "B", p: [100, 50], s: 2, rot: 90, layer: "L1" });
const ge = C.rawGeom(e); const sps = ge.items.filter(i => i.t === "SP"), mts = ge.items.filter(i => i.t === "MT");
ok("block spline and MTEXT are placed", sps.length === 1 && mts.length === 1);
const s0 = sps[0].pts[0], s1 = sps[0].pts[sps[0].pts.length - 1];
ok("scale 2 and rotation 90: (0,0)->(100,50), (4,0)->(100,58)", Math.hypot(s0[0] - 100, s0[1] - 50) < 1e-6 && Math.hypot(s1[0] - 100, s1[1] - 58) < 1e-6);
ok("MTEXT moved to (1,1)->(98,52), height 1, rotation 90", Math.hypot(mts[0].p[0] - 98, mts[0].p[1] - 52) < 1e-6 && Math.abs(mts[0].h - 1) < 1e-9 && Math.abs(mts[0].rot - 90) < 1e-9);
ok("layer 0 inside the block takes the insert layer", sps[0].layer === "L1" && mts[0].layer === "L1");
// nested
e.blocks.O = { base: [0, 0], ents: [{ t: "INSERT", name: "B", p: [10, 0], s: 1, rot: 0, layer: "0" }] };
e.ents.push({ id: 2, t: "INSERT", name: "O", p: [0, 1000], s: 1, rot: 0, layer: "L2" });
const gn = C.rawGeom(e).items.filter(i => i.t === "SP"); ok("nested block spline drawn once more at (10,1000)", gn.length === 2 && gn.some(i => Math.hypot(i.pts[0][0] - 10, i.pts[0][1] - 1000) < 1e-6));
// moving an insert refreshes the display
e.ents[0].p = [0, 0]; e._v = (e._v || 0) + 1; const gm = C.rawGeom(e).items.filter(i => i.t === "SP"); ok("moved insert: display follows", gm.some(i => Math.hypot(i.pts[0][0], i.pts[0][1]) < 1e-6));
// plot includes them
e.ents.push({ id: 3, t: "INSERT", name: "B", p: [0, 0], s: 1, rot: 0, layer: "L1" }); e.layers.L1 = { color: 1 }; e.layers.L2 = { color: 2 }; e.layers["0"] = { color: 7 }; e.ents.push({ id: 4, t: "LINE", a: [0, 0], b: [10, 0], layer: "0" });
const pr = C.plotPDF(e, { scale: 5, mmPerUnit: 1, paper: "A1" }); ok("plot draws the spline curves (1 line + 3 spline curves)", pr.polylines === 4 && !pr.skipped.SPLINE && !/kept SPLINE/.test(JSON.stringify(pr.skipped)));
console.log(fail ? "FAILED " + fail : "ALL PASS"); process.exit(fail ? 1 : 0);
