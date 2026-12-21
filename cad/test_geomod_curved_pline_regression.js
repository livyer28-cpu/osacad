"use strict";
const assert = require("assert");
const G = require("./geomod.js");
const C = require("./cadcore.js");
const close = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

// Positive bulge from (-5,6) to (5,6): lower semicircle, centre (0,6), R=5.
const curved = { t: "PLINE", pts: [[-5, 6], [5, 6]], closed: false, bul: [1] };

// Existing curved ARC-target path: preserve coverage for ARC x curved PLINE.
const arcCut = G.trim({ t: "ARC", c: [0, 0], r: 5, a0: 0, a1: 180 }, [curved], [0, 5]);
assert.strictEqual(arcCut.changed, true, "ARC x curved PLINE TRIM must find true arc intersections");
assert.strictEqual(arcCut.result.length, 2);
const arcExtend = G.extend({ t: "ARC", c: [0, 0], r: 5, a0: 0, a1: 30 }, [curved], [5 * Math.cos(Math.PI / 6), 5 * Math.sin(Math.PI / 6)]);
assert.strictEqual(arcExtend.changed, true, "ARC EXTEND must find the actual curved PLINE boundary");
assert(close(arcExtend.result.a1, Math.atan2(3, 4) * 180 / Math.PI), "ARC EXTEND reaches the nearest bulge intersection");

// LINE x curved PLINE: the chord y=6 misses y=2; the actual bulge arc crosses twice.
const lineCut = G.trim({ t: "LINE", a: [-10, 2], b: [10, 2] }, [curved], [0, 2]);
assert.strictEqual(lineCut.changed, true, "LINE x curved PLINE TRIM must intersect the arc, not its chord");
assert.strictEqual(lineCut.result.length, 2);
assert(close(lineCut.result[0].b[0], -3), "left curved-boundary intersection");
assert(close(lineCut.result[1].a[0], 3), "right curved-boundary intersection");

// Extend a LINE toward the nearest intersection with the same curved PLINE.
const lineExtend = G.extend({ t: "LINE", a: [0, 2], b: [2, 2] }, [curved], [1.9, 2]);
assert.strictEqual(lineExtend.changed, true, "EXTEND LINE to curved PLINE must use the bulge arc");
assert(close(lineExtend.result.b[0], 3), "EXTEND ends at the nearest forward curved intersection");

// bulge=0 must remain byte-for-byte equivalent in geometric output to a straight segment.
const straightA = { t: "PLINE", pts: [[-5, 6], [5, 6]], closed: false, bul: [0] };
const straightB = { t: "PLINE", pts: [[-5, 6], [5, 6]], closed: false };
assert.deepStrictEqual(G.trim({ t: "LINE", a: [0, 0], b: [0, 10] }, [straightA], [0, 5]),
  G.trim({ t: "LINE", a: [0, 0], b: [0, 10] }, [straightB], [0, 5]),
  "bulge=0 must preserve the legacy straight-segment result exactly");

// A curved PLINE stored inside a block must reach the same geometry path through Doc._cutters.
const d = new C.Doc();
const source = d.pline([[-5, 6], [5, 6]], false);
d.get(source).bul = [1];
const insert = d.defineBlock("CURVED_BOUND", [0, 0], [source]);
const target = d.line([-10, 2], [10, 2]);
const kept = d.trim(target, [0, 2], [insert]);
assert.strictEqual(kept.length, 2, "block INSERT curved PLINE must be expanded by _cutters and trim correctly");
assert(close(d.get(target).b[0], -3));
const blockExtendTarget = d.line([0, 2], [2, 2]);
d.extend(blockExtendTarget, [1.9, 2], [insert]);
assert(close(d.get(blockExtendTarget).b[0], 3), "block INSERT curved PLINE must also bound EXTEND through _cutters");

// 0.31.199 (Instinct review): the delivered report describes a block-held curved PLINE case, but the file as delivered
// did not carry one. It is here now: cadcore expands an INSERT to its parts through _cutters, so the same bulge path
// must answer for a curved PLINE that lives inside a block.
{
  const d = new C.Doc();
  const pl = d.pline([[-5, 6], [5, 6]]);
  d.get(pl).bul = [1];
  d.defineBlock("CURVED", [0, 0], [pl]);
  const arcId = d.arc([0, 0], 5, 0, 180);
  const insId = d.insert("CURVED", [0, 0], 1, 0);
  /* the pick must sit inside a piece: [4,3] is the intersection itself, and 0.31.200 refuses a pick on a boundary */
  const cut = d.trim(arcId, [0, 5], [insId]);
  assert.strictEqual(cut.length, 2, "TRIM through a block-held curved PLINE must cut the ARC in two");
  assert.strictEqual(cut[0], arcId, "the picked piece keeps the original entity id");
  const d2 = new C.Doc();
  const pl2 = d2.pline([[-5, 6], [5, 6]]);
  d2.get(pl2).bul = [1];
  d2.defineBlock("CURVED", [0, 0], [pl2]);
  const arc2 = d2.arc([0, 0], 5, 0, 30);
  const ins2 = d2.insert("CURVED", [0, 0], 1, 0);
  d2.extend(arc2, [5 * Math.cos(Math.PI / 6), 5 * Math.sin(Math.PI / 6)], [ins2]);
  assert(close(d2.get(arc2).a1, Math.atan2(3, 4) * 180 / Math.PI), "EXTEND through a block-held curved PLINE reaches the arc");
}

console.log("ALL OK curved PLINE geometry regression");
