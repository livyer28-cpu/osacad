// 0.31.252: a hand-written fixture for the two DIMALL behaviours the owner called out, with the numbers written out here
// instead of compared against a file. It replaced the comparison in test_lisp_dimscale.js, which measured the current
// DIMALL against a pre-fix copy that lived only in /tmp and was lost - a baseline that is not in the repository cannot be
// a baseline. Everything below is stated as a number in this file: three segments, two of them the same side drawn twice.
//
//   segment A  (0,0)    -> (1000,0)     drawn twice, once reversed: (1000,0) -> (0,0)
//   segment B  (0,500)  -> (1000,500)
//
// 1. With the shipped defaults a side drawn twice is dimensioned twice: 3 texts, one for each segment as drawn.
// 2. Two dimensions on the same line put their texts at the same height by default; with *DIMOVL* on, the second text
//    moves off the first (a different y), which is what the option exists for.
const C = require("./cadcore.js"), L = require("./lisp.js"), fs = require("fs");
let bad = 0, n = 0; const ok = (nm, c, x) => { n++; console.log((c ? "PASS " : "FAIL ") + nm + (x ? " :: " + x : "")); if (!c) bad++; };
const SRC = fs.readFileSync(__dirname + "/dall_sample.lsp", "utf8");

function rig() {
  const doc = new C.Doc(); const out = [];
  const I = L.create({ ...L.docHost(() => doc, { ask: null, getOsmode: () => 4133, setOsmode: () => { } }), ask: async () => ({ enter: true }), print: s => out.push(s) });
  return { doc, I, out };
}
const twice = d => { d.add({ t: "LINE", a: [0, 0], b: [1000, 0], layer: "0" }); d.add({ t: "LINE", a: [1000, 0], b: [0, 0], layer: "0" }); d.add({ t: "LINE", a: [0, 500], b: [1000, 500], layer: "0" }); };
const twoOnOneLine = d => { d.add({ t: "LINE", a: [0, 0], b: [1000, 0], layer: "0" }); d.add({ t: "LINE", a: [100, 0], b: [900, 0], layer: "0" }); };
const run = async (setup, pre) => { const r = rig(); setup(r.doc); r.I.load(SRC); if (pre) r.I.eval(pre); let m = null; try { await r.I.runAsync("DIMALL"); } catch (e) { m = e.message; } return { r, m, txt: r.doc.ents.filter(e => e.t === "TEXT") }; };

(async () => {
  { const x = await run(twice);
    ok("a side drawn twice is dimensioned twice: 3 texts", x.m === null && x.txt.length === 3, x.m || (x.txt.length + " texts")); }

  { const x = await run(twice, "(setq *DEDUPE* T)");
    ok("with *DEDUPE* on the reversed copy is skipped: 2 texts", x.m === null && x.txt.length === 2, x.m || (x.txt.length + " texts")); }

  { const a = await run(twoOnOneLine), b = await run(twoOnOneLine, "(setq *DIMOVL* T)");
    const ys = t => t.map(e => e.p[1].toFixed(3)).sort().join(",");
    ok("two dimensions on one line share the text height by default", a.m === null && a.txt.length === 2 && ys(a.txt).split(",")[0] === ys(a.txt).split(",")[1], ys(a.txt));
    ok("with *DIMOVL* on the second text moves off the first", b.m === null && b.txt.length === 2 && ys(b.txt).split(",")[0] !== ys(b.txt).split(",")[1], ys(b.txt)); }

  console.log(bad ? "FAILURES " + bad + " of " + n : "ALL " + n + " PASS");
  process.exit(bad ? 1 : 0);
})();
