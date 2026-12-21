const L = require("../engine/lisp.js"), C = require("../engine/cadcore.js");
const { makeStub } = require("./stub_host.js");
const { engine: I, doc } = makeStub(C, L);
let pass = 0, fail = 0, n = 0;
function check(name, expr, want) {
  let got; try { got = String(I.eval(expr)); } catch (e) { got = "ERR " + e.message; }
  const nums = s => (s.match(/-?\d+(\.\d+)?(e-?\d+)?/g) || []).map(Number);
  const ok = want instanceof RegExp ? want.test(got) : !got.startsWith("ERR") && nums(got).length === want.length && want.every((w, i) => Math.abs(nums(got)[i] - w) < 1e-4);
  console.log((ok ? "PASS" : "FAIL") + "  " + name + "  got " + got); ok ? pass++ : fail++;
}
const add = e => { doc.ents.push(Object.assign({ id: "t" + n++, layer: "0" }, e)); };
const E = "(entlast)";
add({ t: "PLINE", pts: [[0, 0], [2, 0], [12, 0]], closed: false, bul: [0, 1, 0] });
check("open pline endparam = segments", `(vlax-curve-getendparam ${E})`, [2]);
check("bulge on the right segment", `(vlax-curve-getdistatparam ${E} 2)`, [2 + 5 * Math.PI]);
check("vla-get-length agrees", `(vla-get-length ${E})`, [2 + 5 * Math.PI]);
check("point on arc segment", `(vlax-curve-getpointatparam ${E} 1.5)`, [7, -5, 0]);
check("param at dist", `(vlax-curve-getparamatdist ${E} 1.0)`, [0.5]);
check("end point", `(vlax-curve-getendpoint ${E})`, [12, 0, 0]);
check("closest to arc segment", `(vlax-curve-getclosestpointto ${E} '(7 -9))`, [7, -5, 0]);
check("closest to straight segment", `(vlax-curve-getclosestpointto ${E} '(1 3))`, [1, 0, 0]);
add({ t: "PLINE", pts: [[0, 0], [4, 0], [4, 3], [0, 3]], closed: true });
check("closed pline start", `(vlax-curve-getstartparam ${E})`, [0]);
check("closed pline end", `(vlax-curve-getendparam ${E})`, [4]);
add({ t: "ARC", c: [0, 0], r: 10, a0: 350, a1: 10 });
check("arc point at dist", `(vlax-curve-getpointatdist ${E} ${10 * Math.PI / 18})`, [10, 0, 0]);
check("arc closest, off the sweep", `(vlax-curve-getclosestpointto ${E} '(0 20))`, [10 * Math.cos(Math.PI / 18), 10 * Math.sin(Math.PI / 18), 0]);
const circ = '(ssname (ssget "_X") 1)';
check("circle point at dist", `(vlax-curve-getpointatdist ${circ} ${Math.PI})`, [5, 7, 0]);
check("circle closest", `(vlax-curve-getclosestpointto ${circ} '(5 50))`, [5, 7, 0]);
check("line closest clamps to end", '(vlax-curve-getclosestpointto (ssname (ssget "_X") 0) \'(20 5))', [10, 0, 0]);
check("dist beyond end throws", `(vlax-curve-getpointatdist ${circ} 100)`, /outside the curve/);
check("dotted bounds + fill in place", "(progn (setq s (vlax-make-safearray vlax-vbDouble '(0 . 2))) (vlax-safearray-fill s '(1 2 3)) (vlax-safearray->list s))", [1, 2, 3]);
check("put-element in place", "(progn (vlax-safearray-put-element s 1 9) (vlax-safearray->list s))", [1, 9, 3]);
check("lower bound respected", "(progn (setq u (vlax-make-safearray 5 '(1 . 2))) (vlax-safearray-put-element u 2 7) (vlax-safearray-get-element u 2))", [7]);
check("2-D throws", "(vlax-make-safearray 5 '(0 . 1) )  (vlax-make-safearray 5 '((0 . 1) (0 . 1)))", /ERR/);
check("boundingbox then safearray->list", "(progn (vla-getboundingbox (ssname (ssget \"_X\") 0) 'mn 'mx) (vlax-safearray->list mx))", [10, 0, 0]);
console.log(`\n${pass} pass, ${fail} fail`); process.exit(fail ? 1 : 0);
