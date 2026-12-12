// RC72d: \U+XXXX escapes in LISP entmake TEXT (what OSAPLAN writes for Arabic room names) must become the real letters, as AutoCAD does. DXF load/save of a literal backslash is covered by test_escape_literal.js.
const C = require("./cadcore.js"), L = require("./lisp.js"), P = require("./plangen.js");
let bad = 0; const ok = (m, c) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) bad++; };
function rig() { const doc = new C.Doc(); const I = L.create({ ...L.docHost(() => doc, { ask: null }), ask: async () => ({ cancel: true }), print: () => {} }); return { doc, I }; }
(async () => {
  { const r = rig(); r.I.eval('(entmake (list (cons 0 "TEXT") (list 10 0 0 0) (cons 40 2) (cons 1 "\\\\U+0646\\\\U+0648 3")))'); ok("entmake TEXT decodes \\U+ (LISP source with doubled backslash)", r.doc.ents[0].s === "\u0646\u0648 3"); }
  { const r = rig(); r.I.eval('(entmake (list (cons 0 "TEXT") (list 10 0 0 0) (cons 40 2) (cons 1 "plain \\\\U+12 and \\\\U+0000")))'); ok("short or control escapes stay as typed", r.doc.ents[0].s === "plain \\U+12 and \\U+0000"); }
  { const r = rig(); r.I.eval('(entmake (list (cons 0 "TEXT") (list 10 0 0 0) (cons 40 2) (cons 1 "x")))'); r.I.eval('(entmod (subst (cons 1 "\\\\U+0627") (assoc 1 (entget (entlast))) (entget (entlast))))'); ok("entmod TEXT decodes", r.doc.ents[0].s === "\u0627"); }
  { const r = rig(); r.I.eval('(command "TEXT" (list 1 1 0) 2 "\\\\U+0646\\\\U+0648")'); const e = r.doc.ents[0]; ok("(command TEXT) decodes: " + (e && JSON.stringify(e.s)), e && e.s === "\u0646\u0648"); }
  for (const tgt of ["app", "autocad"]) {
    const ps = P.parse("units m\nwall 0.20\ntext 0.25\ntitle \u0634\u0642\u0629\nroom \u063a\u0631\u0641\u0629 0 0 4 3\n"); const o = P.toLisp(ps, tgt); const lsp = o.lsp || o;
    ok(tgt + " plan LISP is ASCII only", !/[^\x00-\x7f]/.test(lsp));
    if (tgt === "app") { const r = rig(); try { r.I.eval(lsp); } catch (e) { ok("plan runs: " + e.message, false); }
      const t = r.doc.ents.filter(e => e.t === "TEXT").map(e => e.s); ok("app plan: Arabic room name and title are real letters, no escapes: " + JSON.stringify(t), t.some(s => s === "\u063a\u0631\u0641\u0629") && t.some(s => s === "\u0634\u0642\u0629") && !t.some(s => /U\+/.test(s)));
      const e = r.doc.ents.find(e => e.t === "TEXT" && e.s === "\u063a\u0631\u0641\u0629"); ok("app plan: room name sits near the room centre (x 2 +-0.6): " + (e && e.p), e && Math.abs(e.p[0] - 2) < 0.6); }
  }
  console.log(bad ? "FAILED" : "ALL PASSED"); process.exit(bad ? 1 : 0);
})();
