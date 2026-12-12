// Associative dimensions: references, live resolution, edit operations, undo/redo and app-specific DXF round trip.
const assert = require("assert");
const C = require(process.env.CADCORE_PATH || "./cadcore.js");
const ok = (condition, message) => { if (!condition) throw new Error("FAIL " + message); console.log("PASS " + message); };
const close = (a, b, eps = 1e-8) => Math.abs(a - b) <= eps;

const d = new C.Doc();
const l1 = d.line([0, 0], [10, 0]);
const l2 = d.line([0, 5], [10, 5]);
const source1 = d.get(l1), source2 = d.get(l2);
if (typeof d.dimAssociative !== "function") {
  console.log("FAIL Doc.dimAssociative is not implemented");
  process.exit(1);
}
const dimId = d.dimAssociative("aligned", [
  { id: l1, feature: "line-end", end: 0 },
  { id: l2, feature: "line-end", end: 0 }
], 2);
let dim = d.get(dimId);
ok(dim.t === "DIM" && dim.status === "associative", "creates one associative DIM entity");
ok(dim.refs.length === 2 && dim.refs[0].handle === source1.handle && dim.refs[1].handle === source2.handle,
  "stores stable source handles and endpoint anchors");
let resolved = d.resolveDimension(dimId);
ok(resolved.status === "associative" && close(resolved.measurement, 5), "resolves initial aligned measurement");
assert.throws(() => d.dimAssociative("radial", [], 1), /kind must be aligned/);
assert.throws(() => d.dimAssociative("aligned", [{ id: l1, feature: "line-end", end: 0 }, { id: l1, feature: "line-end", end: 0 }], 1), /coincide/);
assert.throws(() => d.dimAssociative("aligned", [{ id: l1, feature: "line-end", end: 0 }, { id: 999999, feature: "line-end", end: 0 }], 1), /no entity/);
ok(true, "rejects unsupported kinds, identical anchors and absent entity IDs");

const axisDoc = new C.Doc(), hA = axisDoc.line([0, 0], [10, 0]), hB = axisDoc.line([2, 5], [8, 5]);
const hDim = axisDoc.dimAssociative("horizontal", [{ id: hA, feature: "line-end", end: 0 }, { id: hB, feature: "line-end", end: 0 }], 2);
const hGeo = axisDoc.dimensionGeometry(hDim);
ok(close(axisDoc.resolveDimension(hDim).measurement, 2) && close(hGeo.points[0][1], 2) && close(hGeo.points[1][1], 2), "horizontal dimension resolves axis distance and offset geometry");
const vA = axisDoc.line([20, 0], [20, 6]), vB = axisDoc.line([28, 2], [28, 9]);
const vDim = axisDoc.dimAssociative("vertical", [{ id: vA, feature: "line-end", end: 0 }, { id: vB, feature: "line-end", end: 0 }], 3);
const vGeo = axisDoc.dimensionGeometry(vDim);
ok(close(axisDoc.resolveDimension(vDim).measurement, 2) && close(vGeo.points[0][0], 23) && close(vGeo.points[1][0], 23), "vertical dimension resolves axis distance and offset geometry");
const pDoc = new C.Doc(), pId = pDoc.pline([[0, 0], [4, 0], [4, 3]], false);
const pDim = pDoc.dimAssociative("aligned", [{ id: pId, feature: "pline-vertex", index: 0 }, { id: pId, feature: "pline-vertex", index: 2 }], 1);
pDoc.stretch([-0.1, -0.1], [0.1, 0.1], -2, 1);
ok(close(pDoc.resolveDimension(pDim).points[0][0], -2) && close(pDoc.resolveDimension(pDim).measurement, Math.hypot(6, 2)), "straight PLINE vertex references follow STRETCH");
const arcDoc = new C.Doc(), arcPl = arcDoc.pline([[0, 0], [5, 0], [5, 5]], false); arcDoc.get(arcPl).bul = [0.5, 0];
assert.throws(() => arcDoc.dimAssociative("aligned", [{ id: arcPl, feature: "pline-vertex", index: 1 }, { id: arcPl, feature: "pline-vertex", index: 2 }], 1), /not a valid/);
ok(true, "rejects a PLINE vertex adjacent to a bulged arc");

// MOVE source: the measured endpoints are resolved from the current source geometry, not cached linework.
d.move([l2], 0, 3, false);
resolved = d.resolveDimension(dimId);
ok(close(resolved.measurement, 8) && close(resolved.points[1][1], 8), "MOVE updates dimension points and measurement");

// MOVE the DIM alone changes its display offset but never moves the measured source.
const oldSource = JSON.stringify(d.get(l1).a), oldOffset = d.get(dimId).offset;
d.move([dimId], 2, 0, false);
resolved = d.resolveDimension(dimId);
ok(JSON.stringify(d.get(l1).a) === oldSource && !close(resolved.offset, oldOffset), "MOVE DIM changes offset without moving sources");

// STRETCH one line endpoint; association remains on the selected endpoint only.
d.stretch([-0.25, -0.25], [0.25, 0.25], 2, 0);
resolved = d.resolveDimension(dimId);
ok(close(resolved.points[0][0], 2) && close(resolved.measurement, Math.hypot(2, 8)), "STRETCH endpoint updates only its associative anchor");

// COPY both sources and their dimension: the copied DIM must refer to copied entities.
const copied = d.move([l1, l2, dimId], 20, 0, true);
const copyIds = new Set(copied);
const copiedDimId = copied.find(id => d.get(id).t === "DIM");
const copiedDim = d.get(copiedDimId);
ok(copyIds.size === 3 && copiedDim.refs.every(r => copied.some(id => d.get(id).handle === r.handle)),
  "COPY of sources and DIM remaps references to copied source handles");
ok(copiedDim.refs.every(r => ![source1.handle, source2.handle].includes(r.handle)), "COPY leaves original references untouched");

// COPY of a source alone does not rewrite existing associations.
const refBefore = d.get(dimId).refs.map(r => r.handle).join("|");
d.move([l1], -20, 0, true);
ok(d.get(dimId).refs.map(r => r.handle).join("|") === refBefore, "COPY source alone does not retarget the original DIM");
const dimOnlyCopyDoc = new C.Doc(), ca = dimOnlyCopyDoc.line([0, 0], [2, 0]), cb = dimOnlyCopyDoc.line([0, 4], [2, 4]);
const cd = dimOnlyCopyDoc.dimAssociative("aligned", [{ id: ca, feature: "line-end", end: 0 }, { id: cb, feature: "line-end", end: 0 }], 1);
const dimOnlyCopy = dimOnlyCopyDoc.move([cd], 2, 0, true)[0];
ok(dimOnlyCopyDoc.get(dimOnlyCopy).refs.every((r, i) => r.handle === dimOnlyCopyDoc.get(cd).refs[i].handle) && dimOnlyCopyDoc.resolveDimension(cd).offset !== dimOnlyCopyDoc.resolveDimension(dimOnlyCopy).offset, "COPY DIM alone retains source references and applies its display translation");

// ERASE keeps the DIM and marks a missing source orphan; UNDO/REDO restore exact states.
d.erase([l1]);
ok(d.get(dimId).status === "orphan" && d.ents.some(e => e.id === dimId), "ERASE marks dependent DIM orphan instead of deleting it");
ok(d.resolveDimension(dimId).status === "orphan", "orphan resolution remains explicit");
ok(d.undo() && d.get(dimId).status === "associative", "UNDO restores source and associative status");
ok(d.redo() && d.get(dimId).status === "orphan", "REDO restores orphan status");

// App-generated DXF retains source handles and the application XDATA association on reload.
const dx = C.toDXF(d, { allowLoss: true });
ok(dx.includes("OSACAD_ASSOC") && /\n1001\nOSACAD_ASSOC\n/.test(dx), "DXF writes registered application XDATA for associative DIM");
const reloaded = C.loadDXF(dx);
const reDim = reloaded.ents.find(e => e.t === "DIM");
ok(!!reDim && reDim.status === "orphan", "DXF reload restores DIM and orphan status");
ok(reloaded.ents.some(e => e.t === "LINE" && e.handle === source2.handle),
  "DXF round trip preserves a referenced source handle");
const dx2 = C.toDXF(reloaded, { allowLoss: true });
const reloaded2 = C.loadDXF(dx2);
const reDim2 = reloaded2.ents.find(e => e.t === "DIM");
ok(!!reDim2 && reDim2.status === "orphan" && reDim2.refs[0].handle === reDim.refs[0].handle,
  "second DXF round trip does not silently lose associative metadata");
const unknownVersion = dx.replace(/OSACAD_DIM_XDATA_V1/g, "OSACAD_DIM_XDATA_V9"), unknownDoc = C.loadDXF(unknownVersion);
ok(!unknownDoc.ents.some(e => e.t === "DIM") && unknownDoc.raw.some(e => e.type === "DIMENSION") && unknownDoc.loss.some(x => /DIMENSION/.test(x)), "unknown XDATA version remains raw and is reported rather than discarded");
assert.throws(() => C.toDXF(unknownDoc), /DXF save blocked/);
ok(true, "normal DXF save is blocked when an unsupported dimension association would be lost");

console.log("ALL OK associative dimension acceptance");
