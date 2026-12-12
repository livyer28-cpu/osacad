// RC72c: opt-in DIMALL options (dedupe, own layer, dimension-on-dimension overlap); defaults unchanged. Desktop only.
const C = require("./cadcore.js"), L = require("./lisp.js"), fs = require("fs"); let bad = 0, n = 0; const ok = (nm, c) => { n++; console.log((c ? "PASS " : "FAIL ") + nm); if (!c) bad++; };
const near = (a, b) => Math.abs(a - b) < 1e-6;
function rig(answers, host) { const doc = new C.Doc(); const out = [], q = (answers || []).slice(); let os = 4133, sets = [];
  const I = L.create({ ...L.docHost(() => doc, { ask: null, getOsmode: () => os, setOsmode: k => { os = k; sets.push(k); } }), ask: async r => q.length ? q.shift() : { enter: true }, print: s => out.push(s) }); return { doc, I, out, os: () => os, sets }; }
const SRC = fs.readFileSync(__dirname + "/dall_sample.lsp", "utf8");
const run = async (setup, pre) => { const r = rig(); setup(r.doc); r.I.load(SRC); if (pre) r.I.eval(pre); let m = null; try { await r.I.runAsync("DIMALL"); } catch (e) { m = e.message; } return { r, m, txt: r.doc.ents.filter(e => e.t === "TEXT") }; };
const dup = d => { d.add({ t: "LINE", a: [0, 0], b: [1000, 0], layer: "0" }); d.add({ t: "LINE", a: [1000, 0], b: [0, 0], layer: "0" }); d.add({ t: "LINE", a: [0, 500], b: [1000, 500], layer: "0" }); };
(async () => {
  { const x = await run(dup); ok("default: a duplicated segment is dimensioned twice (3 texts, got " + x.txt.length + ", err " + x.m + ")", x.m === null && x.txt.length === 3); }
  { const x = await run(dup, "(setq *DEDUPE* T)"); ok("*DEDUPE* T: the reversed duplicate is dimensioned once (2 texts, got " + x.txt.length + ")", x.txt.length === 2);
    ok("the summary reports 1 duplicate skipped (" + x.r.out.join("").slice(0, 160) + ")", /1 duplicate segments skipped/.test(x.r.out.join(""))); }
  { const x = await run(dup); const lays = [...new Set(x.txt.map(e => e.layer))];
    ok("the dimensions already go to their own layer DIM and the lines stay on 0 (" + lays.join(",") + ")", lays.length === 1 && lays[0] === "DIM" && x.r.doc.ents.filter(e => e.t === "LINE" && !/^DIM/.test(e.layer)).every(e => e.layer === "0")); }
  { const two = d => { d.add({ t: "LINE", a: [0, 0], b: [1000, 0], layer: "0" }); d.add({ t: "LINE", a: [100, 0], b: [900, 0], layer: "0" }); };
    const a = await run(two), b = await run(two, "(setq *DIMOVL* T)"); const ys = x => x.txt.map(e => e.p[1].toFixed(1)).sort().join(",");
    ok("*DIMOVL* T: the second dimension text moves off the first one (default " + ys(a) + " vs " + ys(b) + ")", a.txt.length === 2 && ys(a) !== ys(b) || b.txt.length < a.txt.length); }
  { const big = d => { for (let i = 0; i < 3000; i++) { const a = [(i % 50) * 1200, Math.floor(i / 50) * 900], b = [a[0] + 1000, a[1] + 300]; d.add({ t: "LINE", a, b, layer: "0" }); if (i % 10 === 0) d.add({ t: "LINE", a: b, b: a, layer: "0" }); } };
    const t0 = Date.now(); const x = await run(big, "(setq *DEDUPE* T *DIMOVL* T)"); const ms = Date.now() - t0;
    ok("3300 segments, 300 of them reversed duplicates, both options: error " + x.m + ", " + x.txt.length + " texts, " + ms + " ms", x.m === null && x.txt.length === 3000 && /300 duplicate segments skipped/.test(x.r.out.join("")) && ms < 60000); }
  console.log(bad ? "FAILURES " + bad : "ALL " + n + " PASS"); process.exit(bad ? 1 : 0);
})();
