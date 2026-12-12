/* RC71: adapted from the Manus final package regression test (names changed to this build: dimAssociative, resolveDimension). Covers TEXT output kept, H/V move offsets, arc-mid and quadrant anchors. */
const assert = require("assert");
const C = require(process.env.CADCORE_PATH || "./cadcore.js");
const close = (a, b, eps = 1e-8) => Math.abs(a - b) <= eps;
const ok = (v, s) => { if (!v) throw new Error("FAIL " + s); console.log("PASS " + s); };

// Regression: existing exploded dimensions must continue to create their TEXT.
{
  const d = new C.Doc();
  const before = d.ents.length;
  d.dimAligned([0, 0], [10, 0], 2);
  const made = d.ents.slice(before);
  ok(made.some(e => e.t === "TEXT" && e.layer === "DIM"), "exploded aligned dimension still writes TEXT");
  d.dimLinear([0, 0], [10, 0], 2, "H");
  ok(d.ents.filter(e => e.t === "TEXT" && e.layer === "DIM").length === 2, "exploded H dimension writes a second TEXT");
}

// Regression: moving a horizontal/vertical associative DIM uses screen/display axes.
{
  const d = new C.Doc();
  const a = d.line([0, 0], [10, 0]), b = d.line([0, 5], [10, 5]);
  const h = d.dimAssociative("horizontal", [
    { id: a, feature: "line-end", end: 0 },
    { id: b, feature: "line-end", end: 1 }
  ], 2);
  d.move([h], 3, 4, false);
  ok(close(d.get(h).offset, 6), "moving horizontal DIM follows dy for offset");
  const va = d.line([0, 0], [0, 10]), vb = d.line([5, 0], [5, 10]);
  const v = d.dimAssociative("vertical", [
    { id: va, feature: "line-end", end: 0 },
    { id: vb, feature: "line-end", end: 1 }
  ], 2);
  d.move([v], 3, 4, false);
  ok(close(d.get(v).offset, 5), "moving vertical DIM follows dx for offset");
  const vc = d.move([v], 2, 0, true)[0];
  ok(close(d.get(vc).offset, 7), "copying vertical DIM follows dx for offset");
}

// ARC/CIRCLE associative anchors: end, mid, centre and quadrant (snap families).
{
  const d = new C.Doc();
  const arc = d.arc([0, 0], 10, 0, 180);
  const circle = d.circle([30, 0], 5);
  const dim = d.dimAssociative("aligned", [
    { id: arc, feature: "arc-end", end: 0 },
    { id: circle, feature: "circle-quadrant", quadrant: 180 }
  ], 2);
  let r = d.resolveDimension(dim);
  ok(r.status === "associative" && close(r.points[0][0], 10) && close(r.points[1][0], 25), "ARC endpoint and CIRCLE quadrant resolve");
  d.move([arc], 0, 3, false);
  r = d.resolveDimension(dim);
  ok(close(r.points[0][1], 3), "ARC associative endpoint follows MOVE");
  const mid = d.dimAssociative("aligned", [
    { id: arc, feature: "arc-mid" },
    { id: circle, feature: "center" }
  ], 1);
  r = d.resolveDimension(mid);
  ok(r.status === "associative" && r.points[0].every(Number.isFinite) && r.points[1][0] === 30, "ARC midpoint and CIRCLE centre resolve");
  assert.throws(() => d.dimAssociative("aligned", [{ id: circle, feature: "circle-quadrant", quadrant: 45 }, { id: circle, feature: "center" }], 1), /associative dimension reference/);
  ok(true, "rejects unsupported CIRCLE anchor angle");
}

console.log("ALL OK associative regression and ARC/CIRCLE acceptance");
