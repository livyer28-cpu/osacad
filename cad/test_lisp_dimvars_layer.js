/* RC62: DIM variables drive DIMALIGNED for the run that sets them; LAYER command accepts the AutoCAD forms (colour as text, several options, ON/OFF/F/T/LO/U, names with commas and *). */
const C = require("./cadcore.js"), L = require("./lisp.js"); let bad = 0, n = 0; const ok = (nm, c) => { n++; console.log((c ? "PASS " : "FAIL ") + nm); if (!c) bad++; };
const near = (a, b) => Math.abs(a - b) < 1e-9;
const rig = () => { const doc = new C.Doc(); const I = L.create({ ...L.docHost(() => doc, { ask: null }), ask: async () => ({ enter: true }), print: () => { } }); return { doc, I }; };
const run = async (r, src, nm = "T") => { r.I.load(src); try { await r.I.runAsync(nm); return null; } catch (e) { return e.message; } };
const DIM = '(command "DIMALIGNED" (list 0 0 0) (list 100 0 0) (list 50 20 0))';
const dims = d => d.ents.filter(e => e.layer === "DIM"), txt = d => dims(d).find(e => e.t === "TEXT"), ext = d => dims(d).filter(e => e.t === "LINE" && Math.abs(e.a[0] - e.b[0]) < 1e-9);
const alen = d => { const a = dims(d).filter(e => e.t === "LINE" && e.a[1] === 20 && e.a[0] === 0 && e.b[0] > 0 && e.b[1] !== 20)[0]; return a ? Math.hypot(a.b[0] - a.a[0], a.b[1] - a.a[1]) : NaN; };
(async () => {
  /* 0.31.252: the golden was re-captured, with the owner's approval, and the whole difference is the dimension's own text
     height - nothing else changed shape. RC92 made the default text 2.5 mm in the drawing's own units where it used to be
     7, and everything in this dimension scales from it:
       extension lines   0.2 x height:  y 1.4..23.5  ->  0.5..21.25
       arrow barbs       0.8 x height:  length 5.6   ->  2.0   (style "arrow", which this block sets)
       text position     0.6 x height above the line: y 24.2 -> 21.5
     The line count is the same 7 lines + 1 TEXT in both. The tick style would be 5 + 1 (one slash per end instead of two
     strokes), and the tick stays the app's default - the owner's decision, 2026-12-16: a working default is not changed
     for a test. */
  { C.dsSet({ arrow: "arrow" }); const r = rig(); const m = await run(r, "(defun c:T () " + DIM + ")"); const g = require("fs").readFileSync(__dirname + "/golden_dimaligned.json", "utf8");
    ok("no DIM variable set: output equals the RC60 golden (ignoring internal handles)", m === null && JSON.stringify(r.doc.ents.map(e => { const o = { ...e }; delete o.id; delete o.handle; return o; })) === g.trim()); }
  { const r = rig(); const m = await run(r, '(defun c:T () (setvar "DIMTXT" 7.5) (setvar "DIMEXO" 2) (setvar "DIMEXE" 3) ' + DIM + ")");
    ok("DIMTXT sets the text height (7.5)", m === null && near(txt(r.doc).h, 7.5)); const x = ext(r.doc)[0];
    ok("DIMEXO and DIMEXE set the extension line: starts 2 from the point, ends 3 past the dimension line", near(x.a[1], 2) && near(x.b[1], 23)); }
  { const r = rig(); await run(r, '(defun c:T () (setvar "DIMTXT" 7.5) (setvar "DIMEXO" 2) (setvar "DIMEXE" 3) (setvar "DIMSCALE" 2) ' + DIM + ")"); const x = ext(r.doc)[0];
    ok("DIMSCALE 2 doubles text height and both extension distances", near(txt(r.doc).h, 15) && near(x.a[1], 4) && near(x.b[1], 26)); }
  { const r1 = rig(), r2 = rig(); await run(r1, '(defun c:T () (setvar "DIMASZ" 4) ' + DIM + ")"); await run(r2, '(defun c:T () (setvar "DIMASZ" 8) ' + DIM + ")"); const a1 = alen(r1.doc), a2 = alen(r2.doc);
    ok("DIMASZ scales the arrow (8 gives twice the length of 4, and 4 is about 4.19 for the barbed line)", a1 > 0 && near(a2 / a1, 2) && Math.abs(a1 - 4 * Math.hypot(0.8, 0.25) / 0.8) < 1e-9); }
  { const r = rig(); await run(r, '(defun c:T () (setvar "DIMTXT" 7.5) ' + DIM + ")"); const h1 = txt(r.doc).h; await run(r, "(defun c:T () " + DIM + ")"); const t2 = r.doc.ents.filter(e => e.layer === "DIM" && e.t === "TEXT");
    /* 0.31.252: the style default text height is 2.5, not 7 - RC92 in cadcore.js: "with no stored style the text height is
       2.5 mm expressed in the drawing's own units (INSUNITS 4 = mm, 5 = cm, 6 = m), so a plan in metres does not get
       2.5-metre text". 7 was the number before that decision. Measured: a plain DIMALIGNED with no stored style gives a
       TEXT height of 2.5. What this check is about - the script value does not survive into the next run - is unchanged. */
    ok("the script value applies for that run only: the next run is back to the style screen (text 7.5 then 2.5)", near(h1, 7.5) && near(t2[t2.length - 1].h, 2.5)); }
  { const r = rig(); const m = await run(r, '(defun c:T () (setvar "DIMTXT" 7.5) (list (getvar "DIMTXT")))'); ok("getvar returns the value set in the same run", m === null); }
  { const r = rig(); await run(r, '(defun c:T () (setvar "DIMTXT" -3) (setvar "DIMEXE" 0) ' + DIM + ")"); ok("zero or negative values are ignored (style used)", near(txt(r.doc).h, 2.5)); } /* 0.31.252: the style default is 2.5 (RC92), not 7 - same reason as above */
  /* LAYER */
  { const r = rig(); const m = await run(r, '(defun c:T () (command "_.LAYER" "_C" "3" "A-AREA" ""))'); ok("C with the colour as text and a trailing Enter creates the layer in colour 3 (" + m + ")", m === null && r.doc.layers["A-AREA"] && r.doc.layers["A-AREA"].color === 3 && r.doc.cur === "0"); }
  { const r = rig(); await run(r, '(defun c:T () (command "LAYER" "M" "X1" "C" "red" "X1" ""))'); ok("M then C in one call: colour name red = 1, X1 stays current", r.doc.layers.X1 && r.doc.layers.X1.color === 1 && r.doc.cur === "X1"); }
  { const r = rig(); await run(r, '(defun c:T () (command "LAYER" "N" "A,B,C" "") (command "LAYER" "S" "B" ""))'); ok("N with a comma list makes three layers, S sets the current one", ["A", "B", "C"].every(k => r.doc.layers[k]) && r.doc.cur === "B"); }
  { const r = rig(); await run(r, '(defun c:T () (command "LAYER" "N" "A,B" "") (command "LAYER" "OFF" "A" "LO" "B" "") (command "LAYER" "F" "A" ""))'); ok("OFF, LO and F set off, lock and freeze", r.doc.layers.A.off && r.doc.layers.A.frz && r.doc.layers.B.lock); }
  { const r = rig(); await run(r, '(defun c:T () (command "LAYER" "N" "A,B" "") (command "LAYER" "OFF" "A,B" "") (command "LAYER" "ON" "*" "") (command "LAYER" "LO" "*" "") (command "LAYER" "U" "B" ""))'); ok("* means every layer; ON clears off; U unlocks", !r.doc.layers.A.off && !r.doc.layers.B.off && r.doc.layers.A.lock && !r.doc.layers.B.lock); }
  { const r = rig(); const m = await run(r, '(defun c:T () (command "LAYER" "OFF" "NOPE" ""))'); ok("unknown layer is an error", /unknown layer: NOPE/.test(m || "")); }
  { const r = rig(); const m = await run(r, '(defun c:T () (command "LAYER" "C" "999" "A" ""))'); ok("bad colour is refused", /colour must be/.test(m || "")); }
  { const r = rig(); const m = await run(r, '(defun c:T () (command "LAYER" "Q" "A" ""))'); ok("unknown option is refused and nothing made", /unknown option Q/.test(m || "") && !r.doc.layers.A); }
  { const r = rig(); await run(r, '(defun c:T () (command "LAYER" "M" "A-AREA") (command "LAYER" "M" "A-WALL" "") )'); ok("the old forms still work (M with and without Enter)", r.doc.layers["A-AREA"] && r.doc.cur === "A-WALL"); }
  { const r = rig(); const m = await run(r, '(defun c:T () (command "LAYER" "OFF" "0" ""))'); ok("turning off the current layer is refused with the engine message", /current layer/.test(m || "")); }
  console.log("checks=" + n + " failures=" + bad); process.exit(bad ? 1 : 0);
})();
