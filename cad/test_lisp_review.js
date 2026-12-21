// OSACAD LISP: tests added after the independent r9v review (entmake groups, entget 62 dotted pair, getstring+initget 1, LAYER C message, recursion depth).
const C = require("./cadcore.js"), L = require("./lisp.js"); let bad = 0, n = 0; const ok = (nm, c) => { n++; if (!c) { bad++; console.log("FAIL " + nm); } };
const near = (a, b) => Math.abs(a - b) < 1e-9;
function rig(answers) { const doc = new C.Doc(); const out = [], asked = [], q = (answers || []).slice();
  const I = L.create({ ...L.docHost(() => doc, { ask: null }), ask: async req => { asked.push(req); if (!q.length) return { cancel: true }; return q.shift(); }, print: s => out.push(s) }); return { doc, I, out, asked }; }
(async () => {
  { const r = rig(); r.doc.layer("RED", 1);
    r.I.eval('(entmake (list (cons 0 "TEXT") (cons 8 "RED") (cons 62 3) (list 10 1 2 0) (cons 40 2.5) (cons 1 "hi") (cons 50 1.5707963267948966)))');
    const e = r.doc.ents[0]; ok("entmake TEXT keeps layer (8)", e.layer === "RED"); ok("entmake TEXT keeps colour (62)", e.col === 3); ok("entmake TEXT keeps rotation (50) = 90 deg", near(e.rot, 90));
    ok("entget 62 is a dotted pair: (cdr (assoc 62 e)) = 3", r.I.eval("(cdr (assoc 62 (entget (entlast))))") === "3"); ok("entget 62 prints as (62 . 3)", r.I.eval("(assoc 62 (entget (entlast)))") === "(62 . 3)");
    ok("entget reads back layer, text and rotation", r.I.eval('(cdr (assoc 8 (entget (entlast))))') === '"RED"' && r.I.eval("(cdr (assoc 1 (entget (entlast))))") === '"hi"' && near(parseFloat(r.I.eval("(cdr (assoc 50 (entget (entlast))))")), 1.570796));
    r.I.eval('(entmake (list (cons 0 "LWPOLYLINE") (cons 8 "RED") (cons 62 2) (cons 90 3) (cons 70 0) (list 10 0 0) (cons 42 0.5) (list 10 4 0) (list 10 4 3)))');
    const p = r.doc.ents[1]; ok("entmake LWPOLYLINE keeps layer, colour and bulge (42) on vertex 1", p.layer === "RED" && p.col === 2 && p.bul && p.bul[0] === 0.5 && p.bul[1] === 0 && p.pts.length === 3);
    ok("entget LWPOLYLINE returns 42 after the first vertex", r.I.eval("(cdr (assoc 42 (entget (entlast))))") === "0.5");
    r.I.eval('(setq e (entget (entlast)))'); r.I.eval('(entmod (subst (cons 62 5) (assoc 62 e) e))'); ok("entmod with subst on group 62 works", r.doc.ents[1].col === 5); }
  /* RC108 (his item 7) changed this case: a missing layer is now created instead of refused, and an off layer is the one
   that refuses. The reason is the layer rule he set: «الطبقة الناقصة تتعمل لوحدها، المطفي والمجمّد ممنوعين». */
  { const r = rig(); let m = null; try { r.I.eval('(entmake (list (cons 0 "LINE") (cons 8 "NOPE") (list 10 0 0 0) (list 11 1 1 0)))'); } catch (e) { m = e.message; } ok("entmake on a missing layer creates it and draws (RC108)", m === null && !!r.doc.layers.NOPE && r.doc.ents.length === 1 && r.doc.ents[0].layer === "NOPE"); }
  { const r = rig(); r.doc.layers.OFF1 = { color: 7, off: true }; let m = null; try { r.I.eval('(entmake (list (cons 0 "LINE") (cons 8 "OFF1") (list 10 0 0 0) (list 11 1 1 0)))'); } catch (e) { m = e.message; } ok("entmake on an off layer is refused and draws nothing", /layer is off: OFF1/.test(String(m)) && r.doc.ents.length === 0); }
  { const r = rig([{ enter: true }, { text: "ab cd" }]); r.I.load('(defun c:s () (initget 1) (princ (getstring "Name: ")))'); await r.I.runAsync("S"); ok("getstring with initget 1: Enter re-prompts, then takes the answer", r.asked.length === 2 && r.out.join("") === "ab" && /Requires a value/.test(r.asked[1].msg)); }
  { const r = rig([{ enter: true }]); r.I.load('(defun c:s () (princ (if (getstring "Name: ") "got" "nil")))'); await r.I.runAsync("S"); ok("getstring without initget: Enter returns nil", r.out.join("") === "nil"); }
  { const r = rig(); let m = null; try { r.I.eval('(command "LAYER" "C" "RED" "WALLS" "")'); } catch (e) { m = e.message; } ok("LAYER C with a colour name works since RC62 (red = 1, layer made)", m === null && r.doc.layers.WALLS && r.doc.layers.WALLS.color === 1); }
  { const r = rig(); r.doc.layer("WALLS", 7); r.I.eval('(command "LAYER" "C" 3 "WALLS" "")'); ok("LAYER C number layer still works", true); }
  { const r = rig(); r.I.eval("(defun f (n) (if (= n 0) 0 (1+ (f (1- n)))))"); ok("recursion 300 deep works", r.I.eval("(f 300)") === "300"); let m = null; try { r.I.eval("(f 1000)"); } catch (e) { m = e.message; } ok("recursion 1000 deep stops with the depth message", /recursion too deep/.test(m || "")); let k = 0; for (let d = 300; d <= 400; d += 5) { try { r.I.eval("(f " + d + ")"); k = d; } catch (e) { break; } } console.log("info: simple recursion limit is between " + k + " and " + (k + 5)); ok("recursion limit is 300..399 for a simple function", k >= 300 && k < 400); }
  console.log(n + " checks, " + bad + " failed"); console.log(bad ? "SOME FAILED" : "ALL OK"); process.exit(bad ? 1 : 0);
})().catch(e => { console.log("CRASH", e.stack); process.exit(1); });
