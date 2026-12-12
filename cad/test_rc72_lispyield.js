// RC72: a long async LISP run hands control back to the screen instead of aborting; the sync run keeps the time limit; runaway loops still stop (step limit), and Cancel works at a work hand-back.
const C = require("./cadcore.js"), L = require("./lisp.js"); let bad = 0; const ok = (nm, c) => { console.log((c ? "PASS " : "FAIL ") + nm); if (!c) bad++; };
const mk = (extra) => { const doc = new C.Doc(); const ticks = []; const host = { ...L.docHost(() => doc, {}), timeLimitMs: 150, ask: async () => ({ enter: true }), tick: async r => { ticks.push(r); await new Promise(z => setTimeout(z, 0)); return extra && extra.onTick ? extra.onTick(r, ticks) : {}; } }; return { I: L.create(host), ticks, doc }; };
const SPIN = "(defun c:spin (/ i s) (setq i 0 s 0) (while (< i 600000) (setq s (+ s (sqrt (+ i 1.0))) i (1+ i))) (princ s))";
(async () => {
  { const r = mk(); r.I.load(SPIN); const t0 = Date.now(); let m = null; try { await r.I.runAsync("SPIN"); } catch (e) { m = e.message; } const ms = Date.now() - t0;
    ok("async busy program finishes (took " + ms + " ms, limit 150 ms): " + m, m === null && ms > 150);
    ok("it handed control back " + r.ticks.length + " times, all flagged as work ticks", r.ticks.length >= 1 && r.ticks.every(t => t.work === true)); }
  { const r = mk(); r.I.load(SPIN); let m = null; try { r.I.run("SPIN"); } catch (e) { m = e.message; } ok("the same program in a sync run still stops at the time limit: " + m, /time limit/.test(String(m))); }
  { const r = mk(); r.I.load("(defun c:forever () (while t (setq x 1)))"); r.I.setLimit(400000); let m = null; try { await r.I.runAsync("FOREVER"); } catch (e) { m = e.message; } ok("an endless loop in an async run still stops: " + m, /step limit|time limit/.test(String(m))); }
  { const r = mk({ onTick: (t, ticks) => ticks.length >= 2 ? { cancel: true } : {} }); r.I.load(SPIN); let m = null; try { await r.I.runAsync("SPIN"); } catch (e) { m = e.message; } ok("Cancel at a work hand-back stops the run: " + m, /cancel/i.test(String(m))); }
  console.log("failures=" + bad); process.exit(bad ? 1 : 0);
})();
