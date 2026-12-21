// F5 from the audit: a runtime error must name where it happened - the function, the line, the failing expression,
// and the file when the routine came from one. Before this, a command started from the command bar reported
// "[in C:BAD, expression nil]": no line, no expression, because a command has no calling form.
// Usage: node tools/probe_error_location.js [path-to-lisp.js]   (default: ../lisp.js)
const path = require("path");
const L = require(process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, "..", "lisp.js"));
const C = require(path.join(__dirname, "..", "cadcore.js"));
let bad = 0;
const t2 = (n, ok, d) => { console.log((ok ? "PASS " : "FAIL ") + n + (d ? " :: " + d : "")); if (!ok) bad++; };
const rig = () => {
  const doc = new C.Doc(); const base = L.docHost(() => doc, { ask: null });
  const host = Object.assign({}, base, { ask: async () => ({ cancel: true }), print: () => {}, cmd: () => "ok", fileDone: () => {} });
  return L.create(host);
};
const runCmd = async (I, src, name, cmd) => { try { I.load(src, name); await I.runAsync(cmd); return ""; } catch (x) { return x.message; } };

(async () => {
  {
    const m = await runCmd(rig(), '(defun c:bad ()\n  (setq x 1)\n  (car 5)\n)', "demo.lsp", "BAD");
    t2("names the function", /\[in C:BAD/.test(m), m);
    t2("names the line", /at line 3\b/.test(m), m);
    t2("names the failing expression", /expression \(CAR 5\)/i.test(m), m);
    t2("names the file it came from", /of demo\.lsp/.test(m), m);
  }
  {
    const m = await runCmd(rig(), '(defun c:outer ()\n  (inner 5))\n\n(defun inner (x)\n  (setq y 1)\n  (car x))', "demo.lsp", "OUTER");
    t2("innermost function wins", /\[in INNER/.test(m), m);
    t2("innermost line wins", /at line 6\b/.test(m), m);
    t2("stack shows the callers", /stack: C:OUTER <- INNER/.test(m), m);
  }
  {
    /* a cancel is a control signal, not a defect: its message stays exactly "Function cancelled" */
    const I = rig(); I.load('(defun c:ask () (getpoint "p"))');
    let m = ""; try { await I.runAsync("ASK"); } catch (x) { m = x.message; }
    t2("a cancel stays bare", m === "Function cancelled", m);
  }
  {
    /* a syntax error already named line and column before this change; it must still do so */
    const I = rig(); let m = ""; try { I.load('(defun c:x ()\n  (princ 1)\n', "broken.lsp"); } catch (x) { m = x.message; }
    t2("a syntax error still names line and column", /opened at line \d+, column \d+/.test(m), m);
  }
  console.log(bad ? bad + " error-location check(s) failed" : "all error-location checks pass");
  process.exit(bad ? 1 : 0);
})();
