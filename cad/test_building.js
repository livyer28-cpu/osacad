const B=require("../app/engine.js"),C=require("./cadcore.js"),assert=require("assert"),fs=require("fs");
const g=B.generate(B.DEFAULT); const sheets=Array.isArray(g.sheets)?g.sheets:Object.values(g.sheets||g);
let all=0,uns={};
sheets.forEach(s=>{const d=C.loadDXF(B.toDXF(s)); all+=d.ents.length; for(const k in d.unsupported)uns[k]=(uns[k]||0)+d.unsupported[k];
  assert(d.ents.length>0,s.title);
  const n=d.ents.length; d.cmd("MOVE "+d.ents[0].id+" 1,1"); d.cmd("U"); const d2=C.loadDXF(C.toDXF(d)); assert.strictEqual(d2.ents.length,n);});
console.log(sheets.length,"sheets loaded into core, total entities",all,"unsupported",JSON.stringify(uns));
const big=sheets.reduce((a,s)=>{const d=C.loadDXF(B.toDXF(s));return d.ents.length>a[0]?[d.ents.length,s,d]:a;},[0]);
fs.writeFileSync("/tmp/plan_core.dxf",C.toDXF(big[2])); console.log("largest:",big[1].title||big[1].id,big[0]);
