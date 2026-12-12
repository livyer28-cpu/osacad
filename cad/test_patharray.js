const C = require("./cadcore.js"); let f = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) f++; };
const near = (p, x, y, t = 1e-9) => Math.abs(p[0] - x) < t && Math.abs(p[1] - y) < t; const thr = fn => { try { fn(); return null; } catch (e) { return e.message; } };
// LINE path 0,0 -> 12,0, 4 items: step 4. Item = vertical tick at x=0 (0,0 -> 0,1), aligned: no rotation as the path is horizontal.
{ const d = new C.Doc(); const t = d.cmd("LINE 0,0 0,1"), p = d.cmd("LINE 0,0 12,0"); const out = d.cmd("PATHARRAY " + t + " " + p + " 4");
  ok("3 copies for count 4", out.length === 3); const xs = out.map(i => d.get(i).a[0]).sort((a, b) => a - b); ok("copies at x = 4, 8, 12: " + xs, xs.join() === "4,8,12"); ok("tick keeps its shape (0,0 -> 0,1)", out.every(i => near(d.get(i).b, d.get(i).a[0], 1)));
}
// diagonal straight path 3-4-5: 0,0 -> 6,8 (length 10), count 3 -> step 5: copies start at (3,4) and (6,8). A straight path never changes direction, so the item keeps its own direction (horizontal tick stays horizontal), aligned or not.
{ const d = new C.Doc(); const t = d.cmd("LINE 0,0 1,0"), p = d.cmd("LINE 0,0 6,8"); const out = d.cmd("PATHARRAY " + t + " " + p + " 3"); const e1 = d.get(out[0]), e2 = d.get(out[1]);
  ok("copy 1 = (3,4)->(4,4): " + JSON.stringify([e1.a, e1.b]), near(e1.a, 3, 4) && near(e1.b, 4, 4)); ok("copy 2 starts at the path end (6,8)", near(e2.a, 6, 8)); }
// ALIGN on a corner: tick (0,0)->(0,1), polyline 0,0 4,0 4,3 (length 7), count 3 -> step 3.5. Copy 1 at (3.5,0) still on the first segment: unrotated. Copy 2 at (4,3) on the second segment (direction +90 deg): tick rotates 90 deg: (0,1) -> (-1,0), so it ends at (3,3). NOALIGN: ends at (4,4).
{ const mkd = al => { const d = new C.Doc(); const t = d.cmd("LINE 0,0 0,1"), p = d.cmd("PLINE 0,0 4,0 4,3"); const o = d.cmd("PATHARRAY " + t + " " + p + " 3" + (al ? "" : " NOALIGN")); return [d.get(o[0]), d.get(o[1])]; };
  const [a1, a2] = mkd(true), [n1, n2] = mkd(false);
  ok("ALIGN copy 1 on first segment unrotated: " + JSON.stringify([a1.a, a1.b]), near(a1.a, 3.5, 0) && near(a1.b, 3.5, 1)); ok("ALIGN copy 2 at (4,3) rotated 90 deg to end (3,3): " + JSON.stringify([a2.a, a2.b]), near(a2.a, 4, 3) && near(a2.b, 3, 3));
  ok("NOALIGN copy 2 keeps direction, ends (4,4)", near(n2.a, 4, 3) && near(n2.b, 4, 4)); }
// CIRCLE path r=5 centre 0,0, count 4 -> closed, step quarter: points (0,5)? start at angle 0 -> (5,0); copies at (0,5), (-5,0), (0,-5)
{ const d = new C.Doc(); const t = d.cmd("CIRCLE 5,0 0.5"), p = d.cmd("CIRCLE 0,0 5"); const out = d.cmd("PATHARRAY " + t + " " + p + " 4"); const cs = out.map(i => d.get(i).c);
  ok("circle path: copies at (0,5), (-5,0), (0,-5): " + JSON.stringify(cs.map(c => c.map(v => +v.toFixed(9)))), near(cs[0], 0, 5) && near(cs[1], -5, 0) && near(cs[2], 0, -5)); }
// ARC path: quarter arc r=10 from 0 to 90 deg, count 3 -> items at 0, 45, 90 deg
{ const d = new C.Doc(); const t = d.cmd("CIRCLE 10,0 1"), p = d.cmd("ARC 0,0 10 0 90"); const out = d.cmd("PATHARRAY " + t + " " + p + " 3"); const c1 = d.get(out[0]).c, c2 = d.get(out[1]).c;
  ok("arc path: copy 1 at 45 deg (7.0711,7.0711): " + c1, near(c1, 10 * Math.SQRT1_2, 10 * Math.SQRT1_2, 1e-9)); ok("arc path: last copy at 90 deg (0,10)", near(c2, 0, 10, 1e-9)); }
// PLINE path with a corner: 0,0 -> 4,0 -> 4,3 (length 7), count 3 -> step 3.5: (3.5,0) and (4,3)
{ const d = new C.Doc(); const t = d.cmd("CIRCLE 0,0 0.2"), p = d.cmd("PLINE 0,0 4,0 4,3"); const out = d.cmd("PATHARRAY " + t + " " + p + " 3"); const c1 = d.get(out[0]).c, c2 = d.get(out[1]).c; ok("polyline path: copy 1 on first segment (3.5,0): " + c1, near(c1, 3.5, 0)); ok("polyline path: last copy at the end (4,3): " + c2, near(c2, 4, 3)); }
// closed polyline square 0,0 4,0 4,4 0,4, count 4 -> step 4: corners
{ const d = new C.Doc(); const t = d.cmd("CIRCLE 0,0 0.2"); const p = d.pline([[0, 0], [4, 0], [4, 4], [0, 4]], true); const out = d.cmd("PATHARRAY " + t + " " + p + " 4"); const cs = out.map(i => d.get(i).c); ok("closed polyline: copies at the 3 other corners", near(cs[0], 4, 0) && near(cs[1], 4, 4) && near(cs[2], 0, 4)); }
// refusals
{ const d = new C.Doc(); const t = d.cmd("LINE 0,0 0,1"), p = d.cmd("LINE 0,0 12,0"), c = d.cmd("CIRCLE 5,5 1"), b = d.pline([[0, 0], [2, 0], [2, 2]], false); d.get(b).bul = [0.5, 0]; const n = d.ents.length, u = d.undoS.length;
  [["count 1", () => d.cmd("PATHARRAY " + t + " " + p + " 1")], ["count 401", () => d.cmd("PATHARRAY " + t + " " + p + " 401")], ["path = selected", () => d.cmd("PATHARRAY " + t + " " + t + " 3")], ["unknown path", () => d.cmd("PATHARRAY " + t + " 999 3")], ["bulge polyline path", () => d.cmd("PATHARRAY " + t + " " + b + " 3")], ["text path", () => { const x = d.text([0, 0], 1, "a"); d.cmd("PATHARRAY " + t + " " + x + " 3"); }]].forEach(([nm, fn]) => { const m = thr(fn); ok("refuses " + nm + ": " + m, m !== null); });
  ok("refusals added no entities except the text entity the test created itself", d.ents.length === n + 1 && d.undoS.length >= u); }
// undo removes all copies at once
{ const d = new C.Doc(); const t = d.cmd("LINE 0,0 0,1"), p = d.cmd("LINE 0,0 12,0"); const n = d.ents.length; d.cmd("PATHARRAY " + t + " " + p + " 5"); ok("5 items = 4 new entities", d.ents.length === n + 4); d.undo(); ok("one undo removes all 4", d.ents.length === n); }
// lock: path array into a locked layer refused
{ const d = new C.Doc(); d.layer("LK", 1); const t = d.cmd("LINE 0,0 0,1"), p = d.cmd("LINE 0,0 12,0"); d.layerSet("LK", { lock: true }); d.layer("FR", 2); const n = d.ents.length; const m = thr(() => d.cmd("PATHARRAY " + t + " " + p + " 3")); ok("PATHARRAY copies on a locked layer are refused: " + m, /locked/.test(m) && d.ents.length === n); }
console.log(f ? "FAILED " + f : "patharray ok"); process.exit(f ? 1 : 0);
