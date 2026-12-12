const assert=require("assert"),C=require("./cadcore.js");const near=(a,b,m)=>assert(Math.abs(a-b)<1e-6,(m||"")+" "+a+" vs "+b);
let d=new C.Doc(); const a=d.line([0,0],[2,2]),b=d.line([5,5],[6,6]),c=d.circle([10,0],1),t=d.text([1,1],0.5,"hi"),pl=d.pline([[1,-3],[2,-3],[2,-2]],true);
let w=d.cmd("WINDOW 0,0 3,3"); assert.deepStrictEqual(w.sort(),[a,t].sort(),"window fully inside only: "+w);
let cr=d.cmd("WINDOW 3,3 1.5,1.5"); assert(cr.includes(a)&&cr.includes(t)&&!cr.includes(b)&&!cr.includes(c),"crossing "+cr);
// dim
const n0=d.ents.length; const ids=d.cmd("DIM 0,0 10,0 2"); assert(ids.length===6&&d.ents.length===n0+6); const tx=d.get(ids[5]); assert(tx.t==="TEXT"&&tx.s==="10"&&tx.layer==="DIM"); assert(d.layers.DIM); assert(d.cur!=="DIM");
d.undo(); assert(d.ents.length===n0);
assert.throws(()=>d.cmd("DIM 1,1 1,1 1"));
// hatch + DXF roundtrip + move + boq
const h=d.cmd("HATCH 0,10 4,10 4,13 0,13"); d.cmd("MOVE "+h+" 1,0"); near(d.get(h).pts[0][0],1);
const bq=Object.fromEntries(d.boq().map(r=>[r.layer,r])); near(bq["0"].hatchArea,12,"hatch area");
const txt=C.toDXF(d); const d2=C.loadDXF(txt); assert(!d2.loss.length,"own hatch reloads without loss: "+d2.loss); const h2=d2.ents.find(e=>e.t==="HATCH"); assert(h2&&h2.pts.length===4); near(h2.pts[2][1],13);
assert(d2.unsupported&&!d2.unsupported.HATCH,"no verbatim raw hatch");
require("fs").writeFileSync("/tmp/wdh.dxf",txt); console.log("window/dim/hatch ok");
