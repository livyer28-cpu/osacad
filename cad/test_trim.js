const assert=require("assert"),C=require("./cadcore.js");const near=(a,b)=>assert(Math.abs(a-b)<1e-9,a+" vs "+b);
let d=new C.Doc(),t=d.line([0,0],[10,0]),b1=d.line([3,-1],[3,1]),b2=d.line([7,-1],[7,1]);
// pick middle -> two pieces
let k=d.cmd(`TRIM ${t} 5,0 ${b1},${b2}`);assert(k.length===2);near(d.get(t).b[0],3);near(d.get(k[1]).a[0],7);near(d.get(k[1]).b[0],10);
d.undo();assert(d.ents.length===3);near(d.get(t).b[0],10);
// pick end -> shorten
d.cmd(`TRIM ${t} 9,0 ${b1},${b2}`);near(d.get(t).b[0],7);
d.undo();d.cmd(`TRIM ${t} 1,0 ${b1},${b2}`);near(d.get(t).a[0],3);
assert.throws(()=>d.cmd(`TRIM ${t} 5,0 ${b1+100}`));
// extend
let d2=new C.Doc(),l=d2.line([0,0],[4,0]),w=d2.line([6,-5],[6,5]);d2.cmd(`EXTEND ${l} 3.9,0 ${w}`);near(d2.get(l).b[0],6);near(d2.get(l).a[0],0);
d2.undo();assert.throws(()=>d2.cmd(`EXTEND ${l} 0.1,0 ${w}`));console.log("trim/extend ok");
// 0.31.250: a polyline that a dimension is anchored to is refused, because the trim renumbers its vertices and the
// dimension would then measure a different point without saying so. Detach or delete the dimension first.
{ const d=new C.Doc(); const p=d.pline([[0,0],[10,0],[10,10]],false), w=d.line([5,-2],[5,2]);
  d.dimAssociative("aligned",[{id:p,feature:"pline-vertex",index:0},{id:p,feature:"pline-vertex",index:2}],1);
  assert.throws(()=>d.trim(p,[8,0],[w]),/associative dimension/);
  const q=new C.Doc(); const p2=q.pline([[0,0],[10,0],[10,10]],false), w2=q.line([5,-2],[5,2]);
  const k=q.trim(p2,[8,0],[w2]); assert(k.length===1); console.log("polyline trim with/without a dimension ok"); }
// extra edge cases: large offsets, vertex shared by two boundary segments (dedupe), extend onto touching endpoint
{ let d=new C.Doc(),o=1e6; const t=d.line([o,o],[o+10,o]); const pl=d.pline([[o+4,o-2],[o+4,o],[o+4,o+2]],false); const k=d.trim(t,[o+9,o],[pl]); near(d.get(t).b[0],o+4); assert(k.length===1);
  let e=new C.Doc(); const l=e.line([0,0],[4,0]), w=e.line([4,-1],[4,1]); assert.throws(()=>e.extend(l,[3.9,0],[w]),/لا يوجد تقاطع/); // 0.31.189: the refusal now comes from the geometry engine (geomod.js) and is Arabic; it is translated for en/fr in the app (GEO_WHY) // already touching: no-op error, no loop
  let g=new C.Doc(); const a=g.line([0,0],[10,0]), z=g.line([5,0],[5,0.0000000001]); console.log("edge cases ok"); }
