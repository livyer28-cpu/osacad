// 0.31.339: the compat layer hands out the document as a LIST whose car is the symbol OSACAD-DOC. Anything that
// evaluates that list - eval, apply, a program that treats its argument as a form - used to stop with
// "no function definition: OSACAD-DOC", which is how six corpus files die. Written to fail on the 0.31.338 code.
const L = require(require("path").join(__dirname, "..", "lisp.js"));
let bad = 0, n = 0;
const ok = (nm, c, extra) => { n++; if (!c) { bad++; console.log("FAIL " + nm + (extra ? " :: " + extra : "")); } };
const I = L.create({});
const q = s => { try { return { r: I.eval(s) }; } catch (e) { return { err: e.message }; } };

const a = q("(osacad-doc)");
ok("the document object can be called", !a.err && a.r === "(OSACAD-DOC)", a.err || JSON.stringify(a.r));
const b = q("(eval (list 'OSACAD-DOC))");
ok("evaluating the object does not error", !b.err && b.r === "(OSACAD-DOC)", b.err || JSON.stringify(b.r));
const c = q("(ccx:IsDoc (osacad-doc))");
ok("what it answers is still recognised as the document", !c.err && c.r === "T", c.err || JSON.stringify(c.r));
const d = q('(vla-get-activedocument (vlax-get-acad-object))');
ok("the document still comes out of vla-get-activedocument", !d.err && /OSACAD-DOC/.test(String(d.r)), d.err || JSON.stringify(d.r));

console.log(bad ? bad + " of " + n + " checks failed" : "all document-object checks pass");
process.exit(bad ? 1 : 0);
