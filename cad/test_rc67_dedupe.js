/* RC67: duplicate-line cleanup, hand-worked cases. */
const CAD = require("./cadcore.js"); let F = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) { F++; process.exitCode = 1; } };
const mk = () => { const d = new CAD.Doc(); d.layer("A", 1); d.layer("B", 2); return d; }; const L = (d, a, b, ly) => d.add({ t: "LINE", a, b, layer: ly || "A" }).id;
let d = mk(); const i1 = L(d, [0, 0], [10, 0]), i2 = L(d, [0, 0], [10, 0]); let r = CAD.dedupeLines(d); ok("exact duplicate: second removed, first kept", r.removed.length === 1 && r.removed[0] === i2 && !r.removed.includes(i1));
d = mk(); const j1 = L(d, [0, 0], [10, 0]), j2 = L(d, [10, 0], [0, 0]); r = CAD.dedupeLines(d); ok("reversed duplicate removed", r.removed.length === 1 && r.removed[0] === j2);
d = mk(); const k1 = L(d, [0, 0], [10, 0]), k2 = L(d, [2, 0], [5, 0]); r = CAD.dedupeLines(d); ok("shorter line fully under a longer one removed", r.removed.length === 1 && r.removed[0] === k2);
d = mk(); const m1 = L(d, [2, 0], [5, 0]), m2 = L(d, [0, 0], [10, 0]); r = CAD.dedupeLines(d); ok("order does not matter (short drawn first): short one removed", r.removed.length === 1 && r.removed[0] === m1 && !r.removed.includes(m2));
d = mk(); L(d, [0, 0], [10, 0]); L(d, [5, 0], [15, 0]); r = CAD.dedupeLines(d); ok("partial overlap is NOT removed", r.removed.length === 0);
d = mk(); L(d, [0, 0], [10, 0]); L(d, [0, 0], [10, 0], "B"); r = CAD.dedupeLines(d); ok("same place on different layers is NOT removed", r.removed.length === 0);
d = mk(); L(d, [0, 0], [10, 0]); L(d, [0, 0.001], [10, 0.001]); r = CAD.dedupeLines(d); ok("parallel lines 0.001 apart are NOT removed", r.removed.length === 0);
d = mk(); L(d, [0, 0], [10, 10]); const n2 = L(d, [3, 3], [4, 4]); L(d, [0, 0], [10, 1]); r = CAD.dedupeLines(d); ok("diagonal: contained piece removed, other angle kept", r.removed.length === 1 && r.removed[0] === n2);
d = mk(); L(d, [0, 0], [10, 0]); L(d, [0, 0], [10, 0.0000001]); r = CAD.dedupeLines(d); ok("float noise 1e-7 counts as the same line", r.removed.length === 1);
d = mk(); L(d, [0, 0, 0], [10, 0, 0]); L(d, [0, 0, 5], [10, 0, 5]); r = CAD.dedupeLines(d); ok("same XY at different heights is NOT removed", r.removed.length === 0);
d = mk(); L(d, [1, 1], [1, 1]); L(d, [1, 1], [1, 1]); r = CAD.dedupeLines(d); ok("zero-length lines are left alone", r.removed.length === 0);
d = mk(); const t0 = Date.now(); for (let i = 0; i < 20000; i++) L(d, [i, 0], [i + 1, 0]); for (let i = 0; i < 20000; i += 2) L(d, [i, 0], [i + 1, 0]); r = CAD.dedupeLines(d); ok("20000 lines + 10000 duplicates: exactly 10000 removed in " + (Date.now() - t0) + " ms", r.removed.length === 10000);
console.log(F ? "FAILED " + F : "ALL OK");
