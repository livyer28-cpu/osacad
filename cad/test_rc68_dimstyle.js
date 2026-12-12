/* RC68: LISP DIMALL/DIMALIGNED follow the drawing's own DIMSTYLE (text size x scale, decimals, scale factor, suffix unit), independent of the on-screen zoom. Hand-worked. */
const C = require("./cadcore.js"), L = require("./lisp.js"), fs = require("fs"); let bad = 0; const ok = (nm, c) => { console.log((c ? "PASS " : "FAIL ") + nm); if (!c) bad++; };
function rig(styles, dimH) { const doc = new C.Doc(); if (styles) doc.xraw = { blocks: [], dimstyles: styles }; if (dimH) doc.dimH = dimH; const out = [];
  const I = L.create({ ...L.docHost(() => doc, { ask: null, getOsmode: () => 0, setOsmode: () => { } }), ask: async () => ({ enter: true }), print: s => out.push(s) }); return { doc, I }; }
const ST = (name, o) => ({ name, pairs: [[2, name]].concat(Object.entries(o).map(([k, v]) => [+k, String(v)])) });
const run = async (r, extra) => { r.doc.add({ t: "LINE", a: [0, 0], b: [1000, 0] }); r.I.load(fs.readFileSync(__dirname + "/dall_sample.lsp", "utf8") + (extra || "")); await r.I.runAsync(extra ? "DX" : "DALL"); const t = r.doc.ents.filter(e => e.t === "TEXT")[0]; return t; };
(async () => {
  let t = await run(rig([ST("STANDARD", { 3: " mm", 40: 1, 140: 2.5, 144: 1, 271: 1 })])); ok("mm drawing, DIMTXT 2.5, DIMDEC 1, post ' mm': text height 2.5 and text '1000.0 mm' (" + (t && t.h) + ", " + (t && t.s) + ")", t && t.h === 2.5 && t.s === "1000.0 mm");
  t = await run(rig([ST("STANDARD", { 3: " mm", 40: 2, 140: 2.5, 271: 0 })])); ok("DIMSCALE 2 doubles the height: 5, DIMDEC 0: '1000 mm' (" + (t && t.h) + ", " + (t && t.s) + ")", t && t.h === 5 && t.s === "1000 mm");
  t = await run(rig([ST("STANDARD", { 3: " cm", 140: 0.25, 144: 0.1, 271: 1 })])); ok("cm: DIMLFAC 0.1 shows 1000 units as '100.0 cm', height 0.25 (" + (t && t.h) + ", " + (t && t.s) + ")", t && t.h === 0.25 && t.s === "100.0 cm");
  t = await run(rig([ST("STANDARD", { 3: "<> m", 140: 0.0025, 144: 0.001, 271: 2 })])); ok("m: post '<> m' with DIMLFAC 0.001: '1.00 m' (" + (t && t.s) + ")", t && t.s === "1.00 m" && t.h === 0.0025);
  t = await run(rig([ST("STANDARD", { 140: 2.5 })], () => 5000)); ok("zoomed-out screen (dimH 5000) does not change the text height: still 2.5 (" + (t && t.h) + ")", t && t.h === 2.5);
  t = await run(rig(null, () => 5000)); ok("no drawing style: the old behaviour is kept (screen-size based, " + (t && t.h) + ")", t && t.h === 5000);
  t = await run(rig(null)); ok("no drawing style, no dimH: 7% of the length = 70 (" + (t && t.h) + ")", t && Math.abs(t.h - 70) < 1e-9);
  t = await run(rig([ST("A", { 140: 2.5 }), ST("B", { 140: 9 })])); ok("two styles and none called STANDARD: no guessing, old behaviour (" + (t && t.h) + ")", t && Math.abs(t.h - 70) < 1e-9);
  t = await run(rig([ST("ONLY", { 140: 3 })])); ok("exactly one style, not called STANDARD: it is used (" + (t && t.h) + ")", t && t.h === 3);
  t = await run(rig([ST("STANDARD", { 140: 0 })])); ok("DIMTXT 0 in the file is ignored (old behaviour)", t && Math.abs(t.h - 70) < 1e-9);
  t = await run(rig([ST("STANDARD", { 140: 2.5, 3: " mm", 271: 1 })]), '(defun c:dx () (setvar "DIMTXT" 4.0) (dimall))'); ok("a script's own (setvar \"DIMTXT\" 4) still wins over the drawing's 2.5 (" + (t && t.h) + ")", t && t.h === 4 && t.s === "1000.0 mm");
  console.log(bad ? "FAILED " + bad : "ALL OK");
})();
