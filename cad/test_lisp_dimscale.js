/* RC73x (Telegram 93593102/93594148): his DIMALL run on a real drawing reported
   834 found, 386 dimensioned, 297 skipped as shorter than the minimum, 151 skipped for text
   overlap. Root cause: the automatic minimum was 0.5% of the LONGEST segment, so one long
   border line pushed real edges under it; and the overlap box height was 7% of the SEGMENT
   length, not the real text height, so long segments got a phantom box that collided.
   This test reproduces both on a synthetic drawing, proves the old script fails and the fixed
   one passes, and checks the app clears the selection after a LISP run. */
const C = require("./cadcore.js"), L = require("./lisp.js"), fs = require("fs");
let bad = 0, n = 0; const ok = (nm, c) => { n++; console.log((c ? "PASS " : "FAIL ") + nm); if (!c) bad++; };
function rig(doc) { const out = []; const I = L.create({ ...L.docHost(() => doc, { ask: null }), ask: async () => ({ enter: true }), print: s => out.push(s) }); return { I, out, txt: () => out.join("") }; }
async function run(script, doc) { const r = rig(doc); r.I.load(fs.readFileSync(script, "utf8")); await r.I.runAsync("DALL"); return r.txt(); }
const FIXED = __dirname + "/dall_sample.lsp", ORIG = "/tmp/dall_orig.lsp";
/* 0.31.252 (honest gap, not a fix): this suite compares the fixed DIMALL against the pre-fix copy it was written from.
   That copy lived only in /tmp and was removed by a disk cleanup on 2026-12-16, and it was never in the repository, so
   the comparison cannot run here. It is NOT silently skipped - the run stops with this line instead of a stack trace.
   To restore it, put a faithful pre-fix DIMALL at the path below (the fix replaced the segment-length estimate of the
   text box with the real text height) and commit it INSIDE the repo next time, so no machine state can lose it. */
/* 0.31.252, the parent's decision: the old-script half is RETIRED, not reconstructed. A file rebuilt from the description of
   a fix is a fiction measured against itself. The two behaviours it protected are now written out as numbers in
   test_dimall_fixture.js, inside the repository. The fixed-script half below still runs and still has to pass. */
const HAS_ORIG = fs.existsSync(ORIG);
if (!HAS_ORIG) console.log("NOTE: the pre-fix copy at " + ORIG + " is gone (it lived only in /tmp); the old-script half is retired, see test_dimall_fixture.js");

function dense() { const d = new C.Doc(); d.add({ t: "LINE", a: [0, 0], b: [200000, 0] });
  for (let i = 0; i < 300; i++) { const x = (i % 20) * 90, y = Math.floor(i / 20) * 90; d.add({ t: "LINE", a: [x, y], b: [x + 80, y] }); } return d; }

(async () => {
  { const oldTxt = HAS_ORIG ? await run(ORIG, dense()) : "", newTxt = await run(FIXED, dense());
    if (HAS_ORIG) ok("old script: one long border line hides every real edge (" + oldTxt.trim().split("\n").pop() + ")", /300 shorter than the minimum skipped/.test(oldTxt) && /: 1 dimensioned/.test(oldTxt));
    ok("fixed script dimensions all 301 segments (" + newTxt.trim().split("\n").pop() + ")", /: 301 dimensioned/.test(newTxt) && !/shorter than the minimum/.test(newTxt)); }

  // phantom overlap: a 20,000-unit segment next to one short text, plus normal 500-unit edges.
  // Old box height = 7% of 20000 = 1400 units and it swallows the neighbour text; new box uses
  // the real text height (5% of the 500 median = 25 units) and dimensions it.
  function longseg() { const d = new C.Doc(); d.add({ t: "LINE", a: [0, 0], b: [20000, 0] });
    for (let i = 0; i < 40; i++) d.add({ t: "LINE", a: [i * 600, 300], b: [i * 600 + 500, 300] });
    d.add({ t: "TEXT", p: [10000, 900], h: 30, s: "CL" }); return d; }
  { const oldTxt = HAS_ORIG ? await run(ORIG, longseg()) : "", newTxt = await run(FIXED, longseg());
    if (HAS_ORIG) ok("old script skips the long segment for text overlap (" + oldTxt.trim().split("\n").pop() + ")", /text overlap/.test(oldTxt));
    ok("fixed script dimensions the long segment too (" + newTxt.trim().split("\n").pop() + ")", /: 41 dimensioned/.test(newTxt) && !/text overlap/.test(newTxt)); }

  // RC74x (Telegram 94716602): the app draws DIMALIGNED as an exploded dimension (5 lines
  // and a text on layer DIM), so a second run used to dimension the dimension's own linework
  // and print the same measurement again (2.71 twice). Now: linework on a dimension layer is
  // skipped, a segment matching a real DIMENSION entity is skipped, and repeats inside one
  // run are skipped. Fixture 1: run twice, nothing new may appear.
  const dimTxt = d => d.ents.filter(e => e.t === "TEXT" && /^DIM$/i.test(e.layer || ""));
  const dimLines = d => d.ents.filter(e => e.t === "LINE" && /^DIM$/i.test(e.layer || ""));
  const ptkey = e => { const p = e.p || [0, 0]; return Math.round(p[0] * 1000) / 1000 + "," + Math.round(p[1] * 1000) / 1000; };
  // a duplicate is the same measurement printed twice (his screenshot: 2.71 twice)
  // same measurement printed at the same place = his duplicate; equal lengths on different
  // segments are legitimate, so the position is part of the key
  const dupTexts = d => { const c = {}; dimTxt(d).forEach(e => { const k = e.s + "@" + Math.round(e.p[0] * 100) + "," + Math.round(e.p[1] * 100); c[k] = (c[k] || 0) + 1; });
    return Object.values(c).filter(v => v > 1).length; };
  { const d = dense(); await run(FIXED, d); const t1 = dimTxt(d).length;
    const again = await run(FIXED, d), t2 = dimTxt(d).length;
    ok("second run adds no dimension text (" + t1 + " -> " + t2 + "; " + again.trim().split("\n").pop() + ")",
       t1 === 301 && t2 === 301 && /: 0 dimensioned/.test(again) && /already dimensioned, skipped/.test(again));
    ok("no measurement is printed twice (" + dupTexts(d) + ")", dupTexts(d) === 0); }

  // Fixture 2: his case - the drawing already carries dimensions (from a previous run) and a
  // segment drawn twice. The old script prints the same measurement again; the fixed one does not.
  function hiscase() { const d = new C.Doc();
    d.add({ t: "LINE", a: [0, 0], b: [2710, 0] });
    d.add({ t: "LINE", a: [0, 0], b: [2710, 0] });      // drawn twice
    d.add({ t: "LINE", a: [0, 500], b: [1410, 500] });
    d.add({ t: "LINE", a: [0, 500], b: [1410, 500] });  // drawn twice
    d.add({ t: "LINE", a: [0, 1000], b: [5250, 1000] });
    return d; }
  { const dOld = hiscase(); await run(FIXED, dOld);                       // one clean pass first
    const pre = dimTxt(dOld).length;
    if (HAS_ORIG) await run(ORIG, dOld);                                   // old script, second pass (retired when the copy is gone)
    const sameValue = d => { const c = {}; dimTxt(d).forEach(e => { c[e.s] = (c[e.s] || 0) + 1; });
      return Object.values(c).filter(v => v > 1).length; };
    if (HAS_ORIG) ok("old script re-dimensions the dimension it already made (" + pre + " -> " + dimTxt(dOld).length + " texts, " + sameValue(dOld) + " values printed twice)",
       dimTxt(dOld).length > pre && sameValue(dOld) > 0);
    const dNew = hiscase(); await run(FIXED, dNew); const pre2 = dimTxt(dNew).length;
    const txt = await run(FIXED, dNew);
    /* 0.31.252: this drawing has two sides drawn twice on purpose, and *DEDUPE* is off by default now (the owner: a side
       drawn twice is two sides in the takeoff), so two texts carrying the same measurement are the intended result here.
       What the check is for - a second run adds nothing new - is the count and the "already dimensioned" line; the number
       of repeated values is now expected to equal the two duplicated sides, and is printed so a change would show. */
    ok("fixed script adds nothing on the second pass (" + pre2 + " -> " + dimTxt(dNew).length + " texts, " + dupTexts(dNew) + " repeated values, " + txt.trim().split("\n").pop() + ")",
       dimTxt(dNew).length === pre2 && dupTexts(dNew) === 2 && /already dimensioned, skipped/.test(txt)); }

  // the app-side fix: no selection left behind after a LISP run
  const ui = fs.readFileSync(__dirname + "/index.src.html", "utf8");
  ok("a finished LISP run clears the selection (RC73x)", /focusNew\(doc\.ents\.filter\(e => e\.id >= n0\)\.map\(e => e\.id\)\); sel\.clear\(\);/.test(ui));
  console.log((bad ? "FAILURES " + bad : "ALL OK") + " (" + n + " checks)");
  process.exit(bad ? 1 : 0);
})();
