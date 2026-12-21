// 0.31.338: ssget filter operators. We refused every (-4 . ...) group, so a filter AutoCAD accepts either errored or -
// worse - selected the wrong things. Written to fail on the 0.31.337 code, where the error is
// "ssget: filter operators and this group are not supported".
const L = require(require("path").join(__dirname, "..", "lisp.js"));
const C = require(require("path").join(__dirname, "..", "cadcore.js"));
let bad = 0, n = 0;
const ok = (nm, c, extra) => { n++; if (!c) { bad++; console.log("FAIL " + nm + (extra ? " :: " + extra : "")); } };

const doc = new C.Doc();
doc.line([0, 0], [100, 0]);
doc.line([0, 10], [100, 10]);
doc.circle([50, 50], 20);
doc.text([0, 80], 5, "ROAD");
const I = L.create(L.docHost(() => doc, {}));
const q = s => { try { return { r: I.eval(s) }; } catch (e) { return { err: e.message }; } };
const count = (flt) => { const r = q("(sslength (ssget \"X\" '" + flt + "))"); return r.err ? "ERR: " + r.err : r.r; };

ok("a plain filter still works", count('((0 . "LINE"))') === "2", count('((0 . "LINE"))'));
ok("<OR> takes either type", count('((-4 . "<OR") (0 . "LINE") (0 . "CIRCLE") (-4 . "OR>"))') === "3", count('((-4 . "<OR") (0 . "LINE") (0 . "CIRCLE") (-4 . "OR>"))'));
ok("<AND> takes both conditions", count('((-4 . "<AND") (0 . "LINE") (8 . "0") (-4 . "AND>"))') === "2", count('((-4 . "<AND") (0 . "LINE") (8 . "0") (-4 . "AND>"))'));
ok("<NOT> excludes", count('((-4 . "<NOT") (0 . "TEXT") (-4 . "NOT>"))') === "3", count('((-4 . "<NOT") (0 . "TEXT") (-4 . "NOT>"))'));
ok("groups nest", count('((-4 . "<OR") (-4 . "<AND") (0 . "LINE") (8 . "0") (-4 . "AND>") (0 . "CIRCLE") (-4 . "OR>"))') === "3", count('((-4 . "<OR") (-4 . "<AND") (0 . "LINE") (8 . "0") (-4 . "AND>") (0 . "CIRCLE") (-4 . "OR>"))'));
ok("the operators are case-insensitive", count('((-4 . "<or") (0 . "CIRCLE") (0 . "TEXT") (-4 . "or>"))') === "2", count('((-4 . "<or") (0 . "CIRCLE") (0 . "TEXT") (-4 . "or>"))'));
const rel = q("(ssget \"X\" '((-4 . \">=\") (62 . 1)))");
ok("a relational operator applies to the group before it", !rel.err && rel.r === "nil", rel.err || JSON.stringify(rel.r));
const unclosed = String(count('((-4 . "<OR") (0 . "LINE"))'));
ok("an unclosed group is refused with a message", /ERR: .*never closed/i.test(unclosed), unclosed);
ok("extended data is still refused, and says so", /ERR: .*(-3|extended)/i.test(String(count('((-3 . "APP") (100 . "x"))'))), String(count('((-3 . "APP") (100 . "x"))')));

console.log(bad ? bad + " of " + n + " checks failed" : "all ssget filter checks pass");
process.exit(bad ? 1 : 0);
