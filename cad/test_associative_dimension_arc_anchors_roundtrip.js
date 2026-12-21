"use strict";
const assert = require("assert");
const C = require("./cadcore.js");
const close = (a, b, eps = 1e-6) => Math.abs(a - b) <= eps;

function roundTrip(feature, sourceType, anchor) {
  const d = new C.Doc();
  const sourceId = sourceType === "ARC" ? d.arc([0, 0], 5, 0, 180) : d.circle([0, 0], 5);
  const lineId = d.line([20, 0], [20, 10]);
  const dimId = d.dimAssociative("aligned", [
    Object.assign({ id: sourceId, feature }, anchor),
    { id: lineId, feature: "line-end", end: 0 }
  ], 2);
  const before = d.resolveDimension(dimId);
  const reopened = C.loadDXF(C.toDXF(d, { allowLoss: true }));
  const dim = reopened.ents.find(e => e.t === "DIM");
  assert(dim, `${feature}: supported DIMENSION must be restored, not left raw`);
  assert.strictEqual(dim.status, "associative");
  assert.deepStrictEqual(dim.refs[0], d.get(dimId).refs[0], `${feature}: quadrant/ref fields must survive XDATA parse`);
  const after = reopened.resolveDimension(dim.id);
  assert(close(after.measurement, before.measurement));
  assert(!reopened.raw.some(e => e.type === "DIMENSION"));
}

// Three valid reference types must round-trip; quadrant is part of the reference identity.
roundTrip("arc-mid", "ARC", {});
roundTrip("arc-quadrant", "ARC", { quadrant: 90 });
roundTrip("circle-quadrant", "CIRCLE", { quadrant: 90 });

// Invalid quadrant must remain a raw DIMENSION; it must never become a false associative DIM.
{
  const d = new C.Doc();
  const arc = d.arc([0, 0], 5, 0, 180);
  const line = d.line([20, 0], [20, 10]);
  const id = d.dimAssociative("aligned", [
    { id: arc, feature: "arc-quadrant", quadrant: 90 },
    { id: line, feature: "line-end", end: 0 }
  ], 2);
  let dx = C.toDXF(d, { allowLoss: true });
  dx = dx.replace('"feature":"arc-quadrant","quadrant":90', '"feature":"arc-quadrant","quadrant":45');
  const reopened = C.loadDXF(dx);
  assert(!reopened.ents.some(e => e.t === "DIM"), "invalid quadrant must not load as an associative DIM");
  assert(reopened.raw.some(e => e.type === "DIMENSION"), "invalid quadrant DIMENSION must be preserved raw");
}
console.log("ALL OK associative ARC/CIRCLE anchor DXF round-trip regression");
