// 0.31.337: (menucmd ...) answers a string, the way AutoCAD does. It returned nil, and programs that compare or
// strcat its result then died with "bad argument type: stringp: nil" - fifteen corpus files stop that way.
// Written to fail on the 0.31.336 code.
const L = require(require("path").join(__dirname, "..", "lisp.js"));
let bad = 0, n = 0;
const ok = (nm, c, extra) => { n++; if (!c) { bad++; console.log("FAIL " + nm + (extra ? " :: " + extra : "")); } };
const I = L.create({});
const q = s => { try { return { r: I.eval(s) }; } catch (e) { return { err: e.message }; } };

const a = q('(menucmd "P0=ACAD.DIM")');
ok("menucmd answers a string, not nil", !a.err && a.r === '""', a.err || JSON.stringify(a.r));
const b = q('(type (menucmd "S=OSNAP"))');
ok("its type is STR", !b.err && b.r === "STR", b.err || JSON.stringify(b.r));
const c = q('(strcat "x" (menucmd "P0=X"))');
ok("its answer can be concatenated without an error", !c.err && c.r === '"x"', c.err || JSON.stringify(c.r));
const d = q('(= (menucmd "S=OSNAP") "")');
ok("it compares equal to the empty string", !d.err && d.r === "T", d.err || JSON.stringify(d.r));
const e = q('(menucmd 5)');
ok("a non-string argument is still refused", !!e.err, e.err || JSON.stringify(e.r));

console.log(bad ? bad + " of " + n + " checks failed" : "all menucmd checks pass");
process.exit(bad ? 1 : 0);
