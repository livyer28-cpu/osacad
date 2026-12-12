// Dimension text must not round small measured values to nothing.
const C = require("./cadcore.js"); let fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fail++; };
const d = new C.Doc(); const c = d.add({ t: "CIRCLE", c: [0, 0], r: 0.004 }); d.dimRadial(c.id, 30, false); d.dimRadial(c.id, 30, true);
d.dimLinear([0, 0], [0.0123, 0], 0.01, "H"); d.dimLinear([1, 1], [13.3456, 1], 1, "H"); d.dimLinear([0, 0], [0, 0.5], 0.1, "V"); const c2 = d.add({ t: "CIRCLE", c: [3, 4], r: 7.5 }); d.dimRadial(c2.id, 0, false); d.dimRadial(c2.id, 0, true);
const t = d.ents.filter(e => e.t === "TEXT").map(e => e.s);
ok(JSON.stringify(t) === JSON.stringify(["R0.004", "DIA 0.008", "0.0123", "12.35", "0.5", "R7.5", "DIA 15"]), "texts " + JSON.stringify(t));
{ const d2 = new C.Doc(); const r = [1e-7, 0.0000123, 0.99999, 100, 12.5, 1e-10]; for (const x of r) { const c = d2.add({ t: "CIRCLE", c: [0, 0], r: x }); d2.dimRadial(c.id, 30, false); } const t2 = d2.ents.filter(e => e.t === "TEXT").map(e => e.s); ok(JSON.stringify(t2) === JSON.stringify(["R0.0000001", "R0.0000123", "R1", "R100", "R12.5", "R0.0000000001"]) && !t2.some(x => /e/i.test(x)), "no exponent notation, trailing zeros trimmed: " + JSON.stringify(t2)); }
console.log(fail ? "FAILED" : "ALL PASSED"); process.exit(fail ? 1 : 0);
