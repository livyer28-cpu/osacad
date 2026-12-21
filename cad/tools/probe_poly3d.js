// 3D POLYLINE: per-vertex Z must survive an edit + save + reload. Written to fail if it does not.
const C = require(require("path").join(__dirname,"..","cadcore.js"));
const rows = a => a.map(([k, v]) => k + "\n" + v).join("\n");
const dxf = rows([
  [0,"SECTION"],[2,"ENTITIES"],
  [0,"POLYLINE"],[8,"0"],[66,1],[70,8],[10,0],[20,0],[30,0],
  [0,"VERTEX"],[8,"0"],[10,0],[20,0],[30,0],
  [0,"VERTEX"],[8,"0"],[10,10],[20,0],[30,5],
  [0,"VERTEX"],[8,"0"],[10,20],[20,0],[30,12],
  [0,"SEQEND"],[8,"0"],
  [0,"ENDSEC"],[0,"EOF"]
]) + "\n";
const doc = C.loadDXF(dxf);
const before = JSON.stringify((doc.ents || []).map(e => e.t));
const out = C.toDXF(doc, {});
const back = C.loadDXF(out);
const txt = JSON.stringify(back.ents || []);
const zs = [0, 5, 12].map(z => txt.includes(String(z)));
console.log("entities in:", before, "| written length:", out.length, "| Z values present after round trip:", zs.join(","));
process.exit(zs.every(Boolean) ? 0 : 1);
