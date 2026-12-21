// F11: (trans pt from to [disp]) - the most-called name we refuse, 58 corpus files.
// Written to fail on the 0.31.330 code, where trans is on the refused list and throws.
// Checks are made inside LISP because eval returns display text.
const L = require(require("path").join(__dirname, "..", "lisp.js"));
const C = require(require("path").join(__dirname, "..", "cadcore.js"));
let bad = 0, n = 0;
const ok = (nm, c, extra) => { n++; if (!c) { bad++; console.log("FAIL " + nm + (extra ? " :: " + extra : "")); } };

const doc = new C.Doc();
doc.line([0, 0], [10, 10]);
const I = L.create(L.docHost(() => doc, {}));
const run = src => { try { return { r: I.eval(src) }; } catch (e) { return { err: e.message }; } };

const t = (nm, src, want) => { const r = run(src); ok(nm, !r.err && r.r === want, r.err || JSON.stringify(r.r)); };

// 0 = world, 1 = the user's own system. This app has no UCS, so the two are the same point.
t("world to user coordinates is the same point", "(equal (trans '(1 2 0) 0 1) '(1.0 2.0 0.0))", "T");
t("user to world coordinates is the same point", "(equal (trans '(1 2 0) 1 0) '(1.0 2.0 0.0))", "T");
t("a 2D point comes back with a zero Z", "(equal (trans '(3 4) 0 1) '(3.0 4.0 0.0))", "T");
t("the displacement flag changes nothing when the systems agree", "(equal (trans '(1 2 0) 0 1 T) '(1.0 2.0 0.0))", "T");
t("real numbers survive", "(equal (trans '(1.5 -2.25 7) 0 1) '(1.5 -2.25 7.0))", "T");

// an entity's own coordinate system: every entity we hold is planar with a +Z extrusion, so it is the world
t("an entity coordinate system is the world for a planar entity", "(equal (trans '(1 2 0) (ssname (ssget \"X\") 0) 0) '(1.0 2.0 0.0))", "T");

// things we cannot honour are refused, never silently answered with a wrong point
const v = run("(trans '(1 2 0) 0 2)");
ok("view coordinates are refused, not guessed", !!v.err && /view|paper/i.test(v.err), v.err || JSON.stringify(v.r));
const g = run("(trans '(1 2 0) 0 99999)");
ok("an unknown coordinate system is refused, not treated as an entity", !!g.err && /unknown coordinate system/i.test(g.err), g.err || JSON.stringify(g.r));
const b = run('(trans "x" 0 1)');
ok("a bad point is refused", !!b.err, b.err || JSON.stringify(b.r));

console.log(bad ? bad + " of " + n + " checks failed" : "all trans checks pass");
process.exit(bad ? 1 : 0);
