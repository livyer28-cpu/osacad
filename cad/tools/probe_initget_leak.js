// F4 from the audit: a command that declared initget keywords and then aborted used to leave those keywords behind
// for the next command, which then accepted a keyword it never declared. The p5 script in the repro kit could not
// show this because its B answers "Yes" whatever happens; this probe answers with a keyword B never declared and
// asks whether B was even offered a keyword list.
// Usage: node tools/probe_initget_leak.js [path-to-lisp.js]   (default: ../lisp.js)
const path = require("path");
const L = require(process.argv[2] ? path.resolve(process.argv[2]) : path.join(__dirname, "..", "lisp.js"));
const C = require(path.join(__dirname, "..", "cadcore.js"));
let bad = 0;
const t2 = (n, ok, d) => { console.log((ok ? "PASS " : "FAIL ") + n + (d ? " :: " + d : "")); if (!ok) bad++; };
const rig = () => {
  const doc = new C.Doc(); const base = L.docHost(() => doc, { ask: null });
  const asked = []; const printed = [];
  const host = Object.assign({}, base, { ask: async r => { asked.push(r); return asked.length === 1 ? { text: "Yes" } : { text: "Maybe" }; }, print: s => printed.push(String(s)), cmd: () => "ok", fileDone: () => { } });
  return { I: L.create(host), asked, printed };
};
(async () => {
  const r = rig();
  r.I.load('(defun c:a () (initget 1 "Yes No") (exit))');
  r.I.load('(defun c:b () (princ (getkword "Pick: ")))');
  let e1 = ""; try { await r.I.runAsync("A"); } catch (x) { e1 = x.message; }
  const askedAfterA = r.asked.length;
  let e2 = ""; try { await r.I.runAsync("B"); } catch (x) { e2 = x.message; }
  const askedInB = r.asked.length - askedAfterA;
  const said = r.printed.join("");
  t2("A still aborts as the kit's script expects", /abort|quit|exit/i.test(e1), e1);
  t2("B is not offered the keywords A declared", askedInB === 0, "B asked " + askedInB + " time(s), printed " + JSON.stringify(said));
  t2("B gets no keyword answer it never declared", said === "nil" && e2 === "", "printed " + JSON.stringify(said) + " err " + e2);
  {
    // and the positive half: a command that DOES declare keywords still gets them, in the same engine
    const r2 = rig();
    r2.I.load('(defun c:k () (initget 1 "Yes No") (princ (getkword "Pick: ")))');
    let e3 = ""; try { await r2.I.runAsync("K"); } catch (x) { e3 = x.message; }
    t2("a command that declares its own keywords still gets them", r2.printed.join("") === "Yes" && e3 === "", "printed " + JSON.stringify(r2.printed.join("")) + " err " + e3);
  }
  console.log(bad ? bad + " initget check(s) failed" : "all initget checks pass");
  process.exit(bad ? 1 : 0);
})();
