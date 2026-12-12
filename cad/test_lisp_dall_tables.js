const dir = process.argv[2] || __dirname;
const C = require(dir + "/cadcore.js"), L = require(dir + "/lisp.js"), fs = require("fs");
let bad = 0, n = 0; const ok = (nm, c) => { n++; console.log((c ? "PASS " : "FAIL ") + nm); if (!c) bad++; };
function rig(answers) { const doc = new C.Doc(); const out = [], q = (answers || []).slice(); let os = 4133;
  const I = L.create({ ...L.docHost(() => doc, { ask: null, getOsmode: () => os, setOsmode: k => { os = k; } }), ask: async () => q.length ? q.shift() : { enter: true }, print: s => out.push(s) });
  I.load(fs.readFileSync(__dirname + "/dall_sample.lsp", "utf8")); return { doc, I, out: () => out.join("") }; }
(async () => {
  // 1. threshold intact: 100/130/200. RC72k: the default minimum is automatic now, so this test
  // sets *MINLEN* explicitly to keep testing the threshold itself (reason in CHANGES.md).
  { const r = rig(); r.doc.add({ t: "LINE", a: [0, 0], b: [100, 0] }); r.doc.add({ t: "LINE", a: [0, 5], b: [130, 5] }); r.doc.add({ t: "LINE", a: [0, 10], b: [200, 10] });
    r.I.eval("(setq *MINLEN* 130.0)"); await r.I.runAsync("DIMALL");
    const lens = r.doc.ents.filter(e => e.t === "TEXT").map(e => parseFloat(e.s)).sort((a, b) => a - b);
    ok("100 skipped, 130 kept, 200 kept (texts " + lens.join(",") + ")", lens.length === 2 && Math.abs(lens[0] - 130) < 0.05 && Math.abs(lens[1] - 200) < 0.05);
    ok("summary: Found 3 lines/polylines: 2 dimensioned, 1 shorter...", /Found 3 lines\/polylines: 2 dimensioned, 1 shorter than the minimum skipped\./.test(r.out())); }
  // 2. table layers skipped (Arabic + English fragment)
  { const r = rig(); r.doc.add({ t: "LINE", a: [0, 0], b: [500, 0], layer: "جدول" }); r.doc.add({ t: "LINE", a: [0, 50], b: [500, 50], layer: "STEEL_TABLE_1" }); r.doc.add({ t: "LINE", a: [0, 100], b: [500, 100], layer: "WALLS" });
    await r.I.runAsync("DIMALL");
    ok("table layers skipped, wall dimensioned: " + JSON.stringify(r.out().match(/Found[^\n]*/)), /Found 3 lines\/polylines: 1 dimensioned, 2 table objects skipped\./.test(r.out())); }
  // 3. text overlap: blocker at offset x1 and x2 -> dim text lands at x3
  { const r = rig([{ text: "10" }]); r.doc.add({ t: "LINE", a: [0, 0], b: [200, 0] });
    r.doc.add({ t: "TEXT", p: [95, 14], h: 6, s: "XX" });   // blocks the k=1 estimate box only ([14,20] x [95,102.2])
    await r.I.runAsync("DIMALL");
    const t = r.doc.ents.filter(e => e.t === "TEXT" && /^2/.test(e.s))[0];
    // RC74x: the offset is now worked out per dimension from its own text height (*DIMBASE*,
    // *DIMSTEP*), so the exact y moved from the old fixed step (28.4). The point of the check
    // is that the text is clear of the blocker, which tops out at y = 20.
    ok("dim text stepped out past the blocker (y " + (t && t.p[1].toFixed(1)) + ", blocker top y = 20)", t && t.p[1] > 22); }
  // 4. all positions blocked -> skipped, counted, nothing created
  { const r = rig([{ text: "10" }]); r.doc.add({ t: "LINE", a: [0, 0], b: [200, 0] });
    // RC74x: *TXTMAX* candidates are tried (6 by default), so the fixture must block all of them
    [14, 24, 34, 44, 54, 64, 74, 84, 94, 104].forEach(y => r.doc.add({ t: "TEXT", p: [95, y], h: 6, s: "XX" }));
    const before = r.doc.ents.length; await r.I.runAsync("DIMALL");
    ok("fully blocked segment skipped: no new entities (" + (r.doc.ents.length - before) + "), counted", r.doc.ents.length === before && /1 skipped for text overlap/.test(r.out()));
    ok("nothing-dimensioned message names overlap, not units", /skipped for text overlap/.test(r.out()) && !/longest segment/.test(r.out())); }
  // 5. crossing grid: *TBLCROSS* nil -> all dimensioned; T -> all skipped
  { const r = rig(); for (let k = 0; k <= 2; k++) { r.doc.add({ t: "LINE", a: [k * 100, 0], b: [k * 100, 200] }); r.doc.add({ t: "LINE", a: [0, k * 100], b: [200, k * 100] }); }
    await r.I.runAsync("DIMALL"); ok("grid, *TBLCROSS* nil: 6 dimensioned", /Found 6 lines\/polylines: 6 dimensioned\./.test(r.out())); }
  { const r = rig(); r.doc.add({ t: "LINE", a: [0, 0], b: [500, 0] });          // a table row: crossed at interior points by both columns
    r.doc.add({ t: "LINE", a: [150, -75], b: [150, 75] }); r.doc.ents[r.doc.ents.length-1].a = [150, -75]; // column 1 (150 long) (1 crossing -> dimensioned)
    r.doc.add({ t: "LINE", a: [250, -75], b: [250, 75] });                      // column 2 (1 crossing -> dimensioned)
    r.I.eval("(setq *TBLCROSS* T)"); await r.I.runAsync("DIMALL");
    ok("grid, *TBLCROSS* T: the twice-crossed row is skipped, the columns dimensioned [" + (r.out().match(/Found[^\n]*/) || [""])[0] + "]",
       /Found 3 lines\/polylines: 2 dimensioned, 1 grid segments skipped\./.test(r.out())); }
  // 6. diagnostics: all segments short (metre drawing) -> longest-segment hint
  { const r = rig(); r.doc.add({ t: "LINE", a: [0, 0], b: [5.2, 0] }); r.doc.add({ t: "LINE", a: [0, 1], b: [12.4, 1] });
    r.I.eval("(setq *MINLEN* 130.0)"); await r.I.runAsync("DIMALL");
    ok("metre-scale drawing with an explicit 130: 0 made, 2 shorter skipped, hint names longest 12.40 vs min 130.00", /Found 2 lines\/polylines: 0 dimensioned, 2 shorter than the minimum skipped\./.test(r.out()) && /longest segment is 12\.40 drawing units, the minimum is 130\.00/.test(r.out()) && /metres/.test(r.out())); }
  // 7. diagnostics: no lines at all -> names other objects
  { const r = rig(); r.doc.add({ t: "CIRCLE", c: [0, 0], r: 50 }); r.doc.add({ t: "ARC", c: [10, 0], r: 20, a0: 0, a1: 90 });
    await r.I.runAsync("DIMALL");
    ok("no lines: reports the 2 other objects", /no lines or polylines found in Model space/.test(r.out()) && /2 other objects/.test(r.out())); }
  // 8. perf: 1500 lines
  { const r = rig(); for (let i = 0; i < 1500; i++) r.doc.add({ t: "LINE", a: [(i % 50) * 1200, Math.floor(i / 50) * 900], b: [(i % 50) * 1200 + 1000, Math.floor(i / 50) * 900 + 300] });
    const t0 = Date.now(); let m = null; try { await r.I.runAsync("DALL"); } catch (e) { m = e.message; } const ms = Date.now() - t0;
    ok("1500 lines finish under 8 s (" + ms + " ms, err " + m + ", ents " + r.doc.ents.length + ")", m === null && ms < 8000 && r.doc.ents.length === 1500 * 7); }
  // 9. his real drawing size (Telegram 72526237): ~1236 lines/plines (~2400 segments) + ~1300 texts, metre units, MINLEN 1.3, negative coordinates
  { const r = rig(); let seed = 42; const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
    for (let i = 0; i < 1000; i++) { const x = -100 + rnd() * 200, y = -100 + rnd() * 200, len = 2 + rnd() * 18, a = rnd() * Math.PI;
      r.doc.add({ t: "LINE", a: [x, y], b: [x + len * Math.cos(a), y + len * Math.sin(a)] }); }
    for (let i = 0; i < 236; i++) { const x = -100 + rnd() * 200, y = -100 + rnd() * 200, w = 3 + rnd() * 8, h = 2 + rnd() * 5;
      r.doc.add({ t: "PLINE", pts: [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], closed: true }); }
    for (let i = 0; i < 1300; i++) { const x = -100 + rnd() * 200, y = -100 + rnd() * 200;
      r.doc.add({ t: "TEXT", p: [x, y], h: 0.5 + rnd(), s: "F-" + (i % 97) }); }
    r.I.load('(setq *MINLEN* 1.3)');
    const t0 = Date.now(); let m = null; try { await r.I.runAsync("DIMALL"); } catch (e) { m = e.message; } const ms = Date.now() - t0;
    const steps = r.I.steps();
    ok("his drawing size: 1236 objects + 1300 texts, metre scale, finishes under the step limit (" + steps + " steps, " + ms + " ms, err " + m + ")",
       m === null && steps > 0 && steps < 3000000);
    ok("summary accounts for every segment (" + (r.out().match(/Found[^\n]*/) || [""])[0] + ")",
       /Found 1236 lines\/polylines \(\+1300 other objects\): \d+ dimensioned/.test(r.out())); }
  // 10. negative coordinates: the grid floor must place boxes in the right cells
  { const r = rig([{ text: "0.5" }]); r.doc.add({ t: "LINE", a: [-94, -88], b: [-88, -88] });
    r.doc.add({ t: "TEXT", p: [-91.2, -87.4], h: 0.4, s: "XXXX" });   // blocks the k=1 box (y -87.42..-87.0)
    r.I.load('(setq *MINLEN* 1.3)');
    await r.I.runAsync("DIMALL");
    const t = r.doc.ents.filter(e => e.t === "TEXT" && /^6/.test(e.s))[0];
    ok("negative coords: blocker near the segment is seen, dim text stepped out (y " + (t && t.p[1].toFixed(2)) + ", expected -86.75)",
       t && Math.abs(t.p[1] - (-88 + 1.0 + 0.6 * 0.42)) < 0.15 && t.p[1] > -87.0); }
  console.log("failures=" + bad + " of " + n); process.exit(bad ? 1 : 0);
})();
