const B = require("./engine.js"), fs = require("fs"), assert = require("assert");
let n = 0;
for (const [fl, h, rm, ar] of [[1,[3],1,60],[1,[3],2,80],[3,[3.5,3,2.8],9,200],[5,[3.2],12,300],[2,[3.2],5,120],[2,[3.2],6,150]]) {
  const p = Object.assign({}, B.DEFAULT, { floors: fl, heights: h, rooms: rm, area: ar }), g = B.generate(p);
  assert.strictEqual(g.sheets.length, fl + 6); g.sheets.forEach(s => { assert(s.e.length > 4); fs.writeFileSync(`/tmp/js_${fl}_${rm}_${s.no}.dxf`, B.toDXF(s)); const v = B.toSVG(s); assert(v.includes("<svg")); n++; });
  g.required_bearing.forEach(r => assert.strictEqual(r.required_min_bearing_kpa, null)); assert(g.matrix.every(r => r.status === "UNVERIFIED"));
}
{ const p=Object.assign({},B.DEFAULT,{ov:{"0-0":{name:"Majlis",weight:2},"0-1":{win:false}}}); const l=B.layout(p,0), l2=B.layout(B.DEFAULT,0);
  assert.strictEqual(l.rooms[0].name,"Majlis"); assert(l.rooms[0].w>l2.rooms[0].w*1.2); assert.strictEqual(l.rooms[1].win,false);
  const sumS=l.rooms.filter(r=>r.band==="S").reduce((s,r)=>s+r.w,0); assert(Math.abs(sumS-l.L)<1e-9);
  assert.strictEqual(B.quantities(p).find(q=>q[0]==="Windows (count)")[1], B.quantities(B.DEFAULT).find(q=>q[0]==="Windows (count)")[1]-1); console.log("override tests ok"); }
const g = B.generate(B.DEFAULT); fs.writeFileSync("/tmp/js_quant.json", JSON.stringify(g.quantities)); console.log("JS OK", n, "sheets"); 
