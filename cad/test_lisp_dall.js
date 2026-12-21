// RC57: the user's own DALL program (dall_sample.lsp, as sent from the phone) runs end to end: OSMODE get/set, ssget "X" with a 410/CTAB filter, vl-remove-if-not, getdist default, polar, command DIMALIGNED. Plus sysvar behaviour.
const C = require("./cadcore.js"), L = require("./lisp.js"), fs = require("fs"); let bad = 0, n = 0; const ok = (nm, c) => { n++; console.log((c ? "PASS " : "FAIL ") + nm); if (!c) bad++; };
const near = (a, b) => Math.abs(a - b) < 1e-6;
function rig(answers, host) { const doc = new C.Doc(); const out = [], q = (answers || []).slice(); let os = 4133, sets = [];
  const I = L.create({ ...L.docHost(() => doc, { ask: null, getOsmode: () => os, setOsmode: k => { os = k; sets.push(k); } }), ask: async r => q.length ? q.shift() : { enter: true }, print: s => out.push(s) }); return { doc, I, out, os: () => os, sets }; }
(async () => {
  { const r = rig(); r.doc.add({ t: "LINE", a: [0, 0], b: [1000, 0] }); r.doc.add({ t: "PLINE", pts: [[2000, 0], [3000, 0], [3000, 400]], closed: true });
    r.I.load(fs.readFileSync(__dirname + "/dall_sample.lsp", "utf8")); let m = null; try { await r.I.runAsync("DALL"); } catch (e) { m = e.message; }
    const dims = r.doc.ents.filter(e => e.t === "DIM" || /DIM/i.test(String(e.t)) || /DIM/i.test(String(e.layer)));
    ok("DALL runs to the end without error (" + m + ")", m === null);
    ok("DALL prints Found 2 lines/polylines: 4 dimensioned.", /Found 2 lines\/polylines: 4 dimensioned\./.test(r.out.join("")));
    ok("OSMODE was set to 0 during the run and restored to 4133 afterwards (sets " + JSON.stringify(r.sets) + ")", r.sets[0] === 0 && r.sets[r.sets.length - 1] === 4133 && r.os() === 4133);
    ok("one dimension per segment: 1 (line) + 3 (closed polyline incl. closing segment) = 4 dimension groups (ents added " + r.doc.ents.length + ")", r.doc.ents.length > 2 + 4);
    const txt = r.doc.ents.filter(e => e.t === "TEXT").map(e => e.s).sort(); ok("dimension texts carry the measured lengths 1000, 1000, 400, 1077.03 (got " + txt.join(",") + ")", ["1000", "400", "1077.03"].every(v => txt.some(s => Math.abs(parseFloat(s) - +v) < 0.5)) && txt.filter(s => Math.abs(parseFloat(s) - 1000) < 0.5).length === 2 ); }
  { const r = rig([{ text: "2" }]); r.doc.add({ t: "LINE", a: [0, 0], b: [1000, 0] }); r.I.load(fs.readFileSync(__dirname + "/dall_sample.lsp", "utf8")); await r.I.runAsync("DALL");
    const t = r.doc.ents.filter(e => e.t === "TEXT")[0]; // RC73x changed the text height from 7% of the segment to the drawing's real height, and with
// no dimstyle it is *TXTMED* 0.05 x median (50 on a 1000-unit segment), so the same typed
// offset 2 now puts the text at 2 + 0.6*50 = 32 instead of the old 44.
    ok("typed offset 2 is used for the dimension line (text y " + (t && t.p[1]) + "; height 0.05 x 1000 = 50, so y = 2 + 0.6*50 = 32)", t && Math.abs(t.p[1] - 32) < 1); }
  { const r = rig(); r.I.load('(defun c:q () (princ (strcat (getvar "CTAB") "|" (itoa (getvar "OSMODE")))))'); await r.I.runAsync("Q"); ok("getvar CTAB is Model and OSMODE reads the host value", r.out.join("") === "Model|4133"); }
  { const r = rig(); let m = ""; try { r.I.eval('(setvar "OSMODE" 99999)'); } catch (e) { m = e.message; } ok("OSMODE out of range is refused", /0 to 32767/.test(m));
    ok("stored sysvars: set then get, unset reads nil", r.I.eval('(setvar "DIMSCALE" 50.0)') === "50.0" && r.I.eval('(getvar "DIMSCALE")') === "50.0" && r.I.eval('(getvar "DIMTXT")') === "nil");
    m = ""; try { r.I.eval('(setvar "NOSUCHVAR" 1)'); } catch (e) { m = e.message; } ok("unknown sysvar is still refused with a clear message", /NOSUCHVAR is not supported/.test(m)); }
  { const r = rig(); r.doc.add({ t: "LINE", a: [0, 0], b: [1000, 0], layer: "0" }); r.I.load('(defun c:n () (princ (sslength (ssget "X" (list (cons 0 "LINE") (cons 410 "Layout1"))))))'); let m = ""; try { await r.I.runAsync("N"); } catch (e) { m = e.message; } ok("ssget 410 for another layout name matches nothing (model space only) [" + m + "]", /bad argument|nil/i.test(m) || r.out.join("") === "0"); }
  { const r = rig(); let m = ""; try { r.I.eval('(command "_.DIMALIGNED" (list 0 0) (list 0 0) (list 1 1))'); } catch (e) { m = e.message; } ok("DIMALIGNED with coinciding points is refused", /coincide/.test(m)); }
  { const r = rig(); for (let i = 0; i < 1500; i++) r.doc.add({ t: "LINE", a: [(i % 50) * 1200, Math.floor(i / 50) * 900], b: [(i % 50) * 1200 + 1000, Math.floor(i / 50) * 900 + 300] });
    /* 0.31.362: the load takes its own snapshot (audit F6 made a load all-or-nothing), so the count that matters
       for "no per-command snapshots" starts after the load, not before it. */
    r.I.load(fs.readFileSync(__dirname + "/dall_sample.lsp", "utf8")); const u0 = r.doc.undoS.length; const t0 = Date.now(); let m = null; try { await r.I.runAsync("DALL"); } catch (e) { m = e.message; } const ms = Date.now() - t0;
    ok("1500-line drawing: DALL finishes in under 5 s (" + ms + " ms, " + r.doc.ents.length + " entities, error " + m + ")", m === null && ms < 5000 && r.doc.ents.length === 1500 * 7);
    /* 0.31.323/0.31.362: the app keeps exactly one snapshot for the whole run, however many commands it drew, and
       undoing it puts the drawing back to where the run started. */
    ok("a LISP run keeps one undo snapshot, not one per command (stack grew by " + (r.doc.undoS.length - u0) + ")", r.doc.undoS.length - u0 === 1 && !r.doc._hold);
    const n1 = r.doc.ents.length; r.doc.undo();
    ok("undoing that one snapshot puts the drawing back to where the run started", r.doc.ents.length === 1500 && n1 > 1500, "after undo " + r.doc.ents.length); }
  { const doc = new C.Doc(); for (let i = 0; i < 100; i++) doc.add({ t: "LINE", a: [i * 1200, 0], b: [i * 1200 + 1000, 300] }); let ticks = 0, cancelAt = 0, seenN = [];
    const mk = (cancel, d) => L.create({ ...L.docHost(() => d, { ask: null }), ask: async () => ({ enter: true }), print: () => { }, tick: async r => { ticks++; seenN.push(r.n); return cancel && ticks >= cancel ? { cancel: true } : {}; } });
    let I = mk(0, doc); I.load(fs.readFileSync(__dirname + "/dall_sample.lsp", "utf8")); await I.runAsync("DALL");
    ok("a long run hands control back to the screen every 25 commands (" + ticks + " ticks, last count " + seenN[seenN.length - 1] + ")", ticks === 4 && seenN[0] === 25);
    // fresh doc: a second DALL run on the same drawing now finds its own dim texts and skips - overlap avoidance is intended (RC60)
    const doc2 = new C.Doc(); for (let i = 0; i < 100; i++) doc2.add({ t: "LINE", a: [i * 1200, 0], b: [i * 1200 + 1000, 300] });
    ticks = 0; seenN = []; I = mk(3, doc2); I.load(fs.readFileSync(__dirname + "/dall_sample.lsp", "utf8")); let m = ""; try { await I.runAsync("DALL"); } catch (e) { m = e.message; }
    ok("Cancel at a tick stops the run with 'Function cancelled' (" + m + ", " + ticks + " ticks)", /Function cancelled/.test(m) && ticks === 3); }
  // RC60 (Telegram 72450588): an explicit *MINLEN* is a hard threshold in drawing units, independent of INSUNITS.
  // RC72k: the default is automatic now, so these filter tests set *MINLEN* themselves (reason in CHANGES.md).
  { const r = rig(); r.doc.insunits = 6; r.doc.add({ t: "LINE", a: [0, 0], b: [100, 0] }); r.doc.add({ t: "LINE", a: [0, 500], b: [130, 500] }); r.doc.add({ t: "LINE", a: [0, 1000], b: [200, 1000] });
    r.I.load(fs.readFileSync(__dirname + "/dall_sample.lsp", "utf8")); r.I.eval("(setq *MINLEN* 130.0)"); await r.I.runAsync("DIMALL");
    const lens = r.doc.ents.filter(e => e.t === "TEXT").map(e => parseFloat(e.s)).sort((x, y) => x - y);
    ok("metre drawing: 100 skipped, exactly 130 kept (threshold is >=), 200 kept (texts " + lens.join(",") + ")", lens.length === 2 && Math.abs(lens[0] - 130) < 0.05 && Math.abs(lens[1] - 200) < 0.05);
    ok("the summary reports 1 shorter skipped", /1 shorter than the minimum skipped/.test(r.out.join(""))); }
  { const r = rig(); r.doc.insunits = 4; r.doc.add({ t: "LINE", a: [0, 0], b: [100, 0] }); r.doc.add({ t: "LINE", a: [0, 5], b: [200, 5] });
    r.I.load(fs.readFileSync(__dirname + "/dall_sample.lsp", "utf8")); r.I.eval("(setq *MINLEN* 130.0)"); await r.I.runAsync("DIMALL");
    const lens = r.doc.ents.filter(e => e.t === "TEXT").map(e => parseFloat(e.s));
    ok("millimetre drawing: the same explicit 130-unit threshold (INSUNITS not used) - 100 skipped, 200 kept", lens.length === 1 && Math.abs(lens[0] - 200) < 0.05); }
  { const r = rig(); r.doc.add({ t: "LINE", a: [0, 0], b: [50, 0] }); r.doc.add({ t: "LINE", a: [0, 5], b: [150, 5] });
    r.I.load(fs.readFileSync(__dirname + "/dall_sample.lsp", "utf8"));
    ok("RC72k: *MINLEN* is nil at rest = automatic (got " + r.I.eval("*MINLEN*") + ")", r.I.eval("*MINLEN*") === "nil");
    ok("(dimminlen) survives a caller local named minlen (the shadowing bug in the MINLEN edit) and returns nil while automatic", r.I.eval("(progn (defun c:SH ( / minlen) (setq minlen (dimminlen)) minlen) (c:SH))") === "nil");
    await r.I.runAsync("DALL");
    const lens = r.doc.ents.filter(e => e.t === "TEXT").map(e => parseFloat(e.s));
    ok("automatic minimum on 50 and 150: both dimensioned (0.5% of 150 = 0.75), texts " + lens.join(","), lens.length === 2 && Math.abs(Math.min.apply(null, lens) - 50) < 0.05);
    ok("the automatic value is not left in the global (" + r.I.eval("*MINLEN*") + ")", r.I.eval("*MINLEN*") === "nil"); }
  // RC72k: Osama's drawing (2026-12-09 screenshot): 739 segments whose longest is 76 units, a metre
  // drawing. The old fixed 130 skipped every one of them and printed "nothing dimensioned".
  { const r = rig(); r.doc.insunits = 6; for (let i = 0; i < 739; i++) { const x = (i % 40) * 90, y = Math.floor(i / 40) * 60; r.doc.add({ t: "LINE", a: [x, y], b: [x + (i % 7 === 0 ? 76 : 55), y] }); }
    r.I.load(fs.readFileSync(__dirname + "/dall_sample.lsp", "utf8")); await r.I.runAsync("DIMALL");
    const made = r.doc.ents.filter(e => e.t === "TEXT").length, msg = r.out.join("");
    ok("his drawing: the 76-unit longest segment no longer blocks everything (" + made + " dimensioned)", made > 700 && !/Nothing dimensioned/.test(msg));
    ok("the summary no longer names a 130 minimum (" + msg.slice(0, 80) + ")", !/minimum is 130/.test(msg)); }
  { const r = rig(); r.doc.insunits = 4;
    ok("getvar INSUNITS reads the drawing unit", r.I.eval('(getvar "INSUNITS")') === "4");
    ok("setvar INSUNITS writes it back", r.I.eval('(setvar "INSUNITS" 6)') === "6" && r.doc.insunits === 6);
    let m = ""; try { r.I.eval('(setvar "INSUNITS" 99)'); } catch (e) { m = e.message; } ok("setvar INSUNITS out of range is refused", /0 to 20/.test(m));
    r.doc.insunits = undefined; ok("getvar INSUNITS with unit unknown reads 0", r.I.eval('(getvar "INSUNITS")') === "0"); }
  console.log("failures=" + bad + " of " + n); process.exit(bad ? 1 : 0);
})();
