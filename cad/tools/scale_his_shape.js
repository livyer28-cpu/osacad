// What his file's shape does through the importer now: the same mix of entity types and the same counts he reported
// (38,655 entities on a tilted plane, 963 MTEXT with a filled background, 386 curved-boundary HATCH, 353 empty HATCH,
// 9 DIMENSION, 13 MULTILEADER, 5 INSERT with a refused block name, 21 POINT in dimension blocks). Synthetic, built
// here - it measures what the code does with that shape, not what his file contains.
global.window = global; global.self = global;
const D = require("../dwgimport.js");
const n = [0, 0.6, 0.8], nn = Math.hypot(n[0], n[1], n[2]);
const ex = { x: n[0] / nn, y: n[1] / nn, z: n[2] / nn };
const ENT = (t, o) => Object.assign({ type: t, layer: "A", ownerBlockRecordSoftId: "1F", colorIndex: 256, lineType: "", lineweight: 29, isVisible: true, extrusionDirection: ex }, o || {});
const ents = [];
const mix = [["LINE", 22254], ["ARC", 10285], ["HATCH", 1983], ["LWPOLYLINE", 1518], ["TEXT", 1503], ["CIRCLE", 1112]];
let k = 0;
for (const [ty, cnt] of mix) {
  for (let i = 0; i < cnt; i++) {
    const x = 80000 + (k % 400) * 25, y = -683500 - Math.floor(k / 400) * 25; k++;
    if (ty === "LINE") ents.push(ENT("LINE", { startPoint: { x, y, z: 0 }, endPoint: { x: x + 20, y: y + 5, z: 0 } }));
    else if (ty === "ARC") ents.push(ENT("ARC", { center: { x, y, z: 0 }, radius: 6, startAngle: 0, endAngle: Math.PI }));
    else if (ty === "CIRCLE") ents.push(ENT("CIRCLE", { center: { x, y, z: 0 }, radius: 6 }));
    else if (ty === "TEXT") ents.push(ENT("TEXT", { startPoint: { x, y, z: 0 }, textHeight: 3, text: "P" + i, rotation: 0 }));
    else if (ty === "LWPOLYLINE") ents.push(ENT("LWPOLYLINE", { flag: 512, vertices: [{ x, y, bulge: 0 }, { x: x + 10, y, bulge: 0 }, { x: x + 10, y: y + 10, bulge: 0 }] }));
    else ents.push(ENT("HATCH", { solidFill: 1, gradientFlag: 0, hatchStyle: 0, numberOfBoundaryPaths: 1, boundaryPaths: [{ boundaryPathTypeFlag: 2, isClosed: true, vertices: [{ x, y, bulge: 0 }, { x: x + 10, y, bulge: 0 }, { x: x + 10, y: y + 10, bulge: 0 }, { x, y: y + 10, bulge: 0 }] }] }));
  }
}
// 963 MTEXT with a background fill and 24 without
for (let i = 0; i < 987; i++) ents.push(ENT("MTEXT", { handle: "M" + i, insertionPoint: { x: 90000 + i, y: -683000, z: 0 }, textHeight: 3, rectWidth: 40, attachmentPoint: 1, drawingDirection: 5, text: "NOTE " + i, lineSpacingStyle: 1, lineSpacing: 1, backgroundFill: i < 963 ? 1 : 0, columnType: 0, direction: { x: 1, y: 0, z: 0 }, rotation: 0 }));
// 386 curved-boundary hatches (arc edge)
for (let i = 0; i < 386; i++) { const x = 95000 + (i % 60) * 12, y = -684000 - Math.floor(i / 60) * 12;
  ents.push(ENT("HATCH", { solidFill: 1, gradientFlag: 0, hatchStyle: 0, numberOfBoundaryPaths: 1, boundaryPaths: [{ boundaryPathTypeFlag: 1, numberOfEdges: 4, edges: [
    { type: 1, start: { x, y }, end: { x: x + 10, y } },
    { type: 2, center: { x: x + 10, y: y + 5 }, radius: 5, startAngle: -Math.PI / 2, endAngle: Math.PI / 2, counterClockWise: true },
    { type: 1, start: { x: x + 10, y: y + 10 }, end: { x, y: y + 10 } },
    { type: 1, start: { x, y: y + 10 }, end: { x, y } }] }] })); }
// 353 hatches with an empty boundary
for (let i = 0; i < 353; i++) ents.push(ENT("HATCH", { solidFill: 1, gradientFlag: 0, hatchStyle: 0, numberOfBoundaryPaths: 1, boundaryPaths: [{ boundaryPathTypeFlag: 1, numberOfEdges: 0, edges: [] }] }));
// 21 POINTs
for (let i = 0; i < 21; i++) ents.push(ENT("POINT", { position: { x: 80500 + i, y: -683600, z: 0 }, thickness: 0, angle: 0 }));
// 13 MULTILEADER and 9 DIMENSION
for (let i = 0; i < 13; i++) ents.push(ENT("MULTILEADER", { handle: "L" + i }));
for (let i = 0; i < 9; i++) ents.push(ENT("DIMENSION", { handle: "D" + i, subclassMarker: "AcDbAlignedDimension", dimensionType: 33, name: "*D" + i, definitionPoint: { x: 80500 + i, y: -683400, z: 0 }, textPoint: { x: 80510 + i, y: -683400, z: 0 }, subDefinitionPoint1: { x: 80500 + i, y: -683500, z: 0 }, subDefinitionPoint2: { x: 80520 + i, y: -683500, z: 0 }, measurement: 20, text: "", textRotation: 0, styleName: "S1", textLineSpacingStyle: 1, textLineSpacingFactor: 1, rotationAngle: 0, obliqueAngle: 0 }));
const blocks = [{ name: "*Model_Space", handle: "1F" }];
for (let i = 0; i < 9; i++) blocks.push({ name: "*D" + i, handle: "3" + i, basePoint: { x: 0, y: 0, z: 0 }, entities: [ENT("LINE", { startPoint: { x: 80500 + i, y: -683500, z: 0 }, endPoint: { x: 80520 + i, y: -683500, z: 0 } })] });
for (let i = 0; i < 5; i++) blocks.push({ name: "PILE|GRID=" + i, handle: "B" + i, basePoint: { x: 0, y: 0, z: 0 }, entities: [ENT("LINE", { startPoint: { x: 0, y: 0, z: 0 }, endPoint: { x: 5, y: 0, z: 0 } })] });
for (let i = 0; i < 5; i++) ents.push(ENT("INSERT", { name: "PILE|GRID=" + i, insertionPoint: { x: 81000 + i * 10, y: -683700, z: 0 }, xScale: 1, yScale: 1, zScale: 1, rotation: 0, columnCount: 1, rowCount: 1, attribs: [] }));
const db = { entities: ents, header: { INSUNITS: 4 }, tables: { LAYER: { entries: [{ name: "A", colorIndex: 7 }] }, STYLE: { entries: [{ name: "Standard", handle: "11" }] }, DIMSTYLE: { entries: [{ name: "S1", handle: "2A", DIMSCALE: 1, DIMASZ: 2.5, DIMTXT: 2.5, DIMTAD: 1, DIMDEC: 2, DIMTXSTY: 17, DIMCLRD: { index: 0, flag: 0 } }] }, BLOCK_RECORD: { entries: blocks } } };
const r = D.toDoc(db, 0);
const byType = {}; r.doc.ents.forEach(e => { byType[e.t] = (byType[e.t] || 0) + 1; });
console.log(JSON.stringify({ total: r.report.total, mapped: r.report.mappedTotal, notCarried: r.report.notCarriedTotal, emptyHatch: r.report.emptyHatch || 0, mtextBg: r.report.mtextBg || 0, carried: byType, notCarriedList: r.report.notCarried }, null, 1));
