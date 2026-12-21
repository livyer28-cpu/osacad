// 0.31.341: (getvar 'UNDOCTL) answered nil, so Lee Mac's LM:ENDUNDO - (logand 8 (getvar 'undoctl)) - died with
// "bad argument type: integerp: nil" in six corpus files. Written to fail on the 0.31.340 code.
const L = require(require("path").join(__dirname, "..", "lisp.js"));
let bad = 0, n = 0;
const ok = (nm, c, extra) => { n++; if (!c) { bad++; console.log("FAIL " + nm + (extra ? " :: " + extra : "")); } };
const I = L.create({});
const q = s => { try { return { r: I.eval(s) }; } catch (e) { return { err: e.message }; } };

ok("UNDOCTL answers a number, not nil", q('(getvar "UNDOCTL")').r === "1", JSON.stringify(q('(getvar "UNDOCTL")')));
ok("it accepts a quoted symbol too", q("(getvar 'UNDOCTL)").r === "1", JSON.stringify(q("(getvar 'UNDOCTL)")));
ok("no command group is open, so bit 8 is clear", q("(logand 8 (getvar 'UNDOCTL))").r === "0", JSON.stringify(q("(logand 8 (getvar 'UNDOCTL))")));
ok("Lee Mac's endundo loop does not run at all", q("(progn (defun LM:endundo (doc) (while (= 8 (logand 8 (getvar 'undoctl))) (vla-endundomark doc))) (LM:endundo nil) \"done\")").r === '"done"', JSON.stringify(q("(progn (defun LM:endundo (doc) (while (= 8 (logand 8 (getvar 'undoctl))) (vla-endundomark doc))) (LM:endundo nil) \"done\")")));

console.log(bad ? bad + " of " + n + " checks failed" : "all UNDOCTL checks pass");
process.exit(bad ? 1 : 0);
