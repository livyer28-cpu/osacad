// F3 from the audit: what happens to what a failing command already drew. The decision (0.31.362): a command that
// fails throws away everything it drew in that command and keeps everything drawn before it - a half-drawn wall
// never survives a crash. Before this, the two lines stayed and the user had to notice and undo them.
// Usage: node tools/probe_failed_command_discards.js [path-to-lisp.js]   (default: ../lisp.js)
const path = require("path");
const L = require(process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, "..", "lisp.js"));
const C = require(path.join(__dirname, "..", "cadcore.js"));
let bad = 0;
const t2 = (n, ok, d) => { console.log((ok ? "PASS " : "FAIL ") + n + (d ? " :: " + d : "")); if (!ok) bad++; };
const rig = () => {
  const doc = new C.Doc(); const base = L.docHost(() => doc, { ask: null });
  const host = Object.assign({}, base, { ask: async () => ({ cancel: true }), print: () => {}, cmd: () => "ok", fileDone: () => {} });
  return { doc, I: L.create(host) };
};
const SRC = '(defun c:half () (command "LINE" (list 0 0) (list 10 0) "") (command "LINE" (list 0 5) (list 10 5) "") (car 5))';
const GOOD = '(defun c:whole () (command "LINE" (list 0 0) (list 10 0) "") (command "LINE" (list 0 5) (list 10 5) ""))';

(async () => {
  {   // async command path (what the command bar uses)
    const r = rig(); r.I.load(SRC);                                // the load takes its own snapshot; drawing comes after it
    r.doc.line([100, 100], [200, 200]);                            // one line drawn before the command
    let m = "";
    try { await r.I.runAsync("HALF"); } catch (x) { m = x.message; }
    t2("the command still reports its error", /listp/.test(m), m);
    t2("the lines the failed command drew are gone", r.doc.ents.length === 1, "entities left " + r.doc.ents.length);
    t2("what was drawn before the command stays", r.doc.ents.length === 1 && r.doc.ents[0].a[0] === 100, JSON.stringify(r.doc.ents.map(e => e.a)));
    t2("undo still steps back over the earlier work", r.doc.undo() === true && r.doc.ents.length === 0, "after undo " + r.doc.ents.length);
  }
  {   // sync command path
    const r = rig(); r.I.load(SRC);
    r.doc.line([100, 100], [200, 200]);
    let m = "";
    try { r.I.run("HALF"); } catch (x) { m = x.message; }
    t2("the sync path discards too", r.doc.ents.length === 1, "entities left " + r.doc.ents.length + " :: " + m);
  }
  {   // a command that succeeds keeps everything
    const r = rig(); r.I.load(GOOD); await r.I.runAsync("WHOLE");
    t2("a successful command keeps its drawing", r.doc.ents.length === 2, "entities " + r.doc.ents.length);
  }
  {   // the command bar expression is not a command: its partial result stays so the person can see it
    const r = rig(); let m = "";
    try { r.I.eval('(progn (command "LINE" (list 0 0) (list 10 0) "") (car 5))'); } catch (x) { m = x.message; }
    t2("an eval keeps its partial result", r.doc.ents.length === 1, "entities " + r.doc.ents.length + " :: " + m);
  }
  console.log(bad ? bad + " failed-command check(s) failed" : "all failed-command checks pass");
  process.exit(bad ? 1 : 0);
})();
