const assert=require("assert"),fs=require("fs"),C=require("./cadcore.js");
const near=(a,b,m)=>assert(Math.abs(a-b)<1e-9,(m||"")+" "+a+" vs "+b);
let n=0; const ok=(c,m)=>{assert(c,m);n++;};
let d=new C.Doc();
const l1=d.cmd("LINE 0,0 10,0"),l2=d.cmd("LINE 5,-5 5,5"); d.cmd("CIRCLE 3,3 2"); d.cmd("PLINE 0,0 4,0 4,3 C"); d.cmd("TEXT 1,1 0.25 Hello CAD");
ok(d.ents.length===5);
// snaps
const s=C.nearestSnap(d,[5.01,0.01],0.1); ok(s&&s.k==="int"||s.k==="mid"); near(s.p[0],5); near(s.p[1],0);
ok(C.nearestSnap(d,[3,3],0.1).k==="cen"); ok(C.nearestSnap(d,[100,100],0.1)===null);
// move/copy/rotate/mirror/offset
d.cmd("MOVE "+l1+" 0,2"); near(d.get(l1).a[1],2);
const cp=d.cmd("COPY "+l1+" 0,1"); near(d.get(cp[0]).a[1],3); ok(d.ents.length===6);
d.cmd("ROTATE "+l2+" 5,0 90"); near(d.get(l2).a[0],10); near(d.get(l2).a[1],0,"rot a"); near(d.get(l2).b[0],0,"rot b");
const m=d.cmd("MIRROR "+cp[0]+" 0,0 1,0 COPY"); near(d.get(m[0]).a[1],-3);
const off=d.cmd("OFFSET "+cp[0]+" 1"); near(d.get(off).a[1],cp.length?3+1:0); // left of +x direction is +y
const cid=d.ents.find(e=>e.t==="CIRCLE").id; const oc=d.offset(cid,1,1); near(d.get(oc).r,3);
assert.throws(()=>d.offset(cid,5,-1)); assert.throws(()=>d.cmd("OFFSET "+d.ents.find(e=>e.t==="TEXT").id+" 1"),/OFFSET supports/);
assert.throws(()=>d.cmd("CIRCLE 0,0 -1")); assert.throws(()=>d.cmd("FOO")); n+=3;
// scale
const before=d.ents.length; d.cmd("SCALE "+cid+" 0,0 2"); near(d.get(cid).r,4); near(d.get(cid).c[0],6);
// arc rotate keeps angles
const ar=d.cmd("ARC 0,0 5 0 90"); d.cmd("ROTATE "+ar+" 0,0 45"); near(d.get(ar).a0,45); near(d.get(ar).a1,135);
// undo/redo stepwise
const cnt=d.ents.length; d.cmd("ERASE "+ar); ok(d.ents.length===cnt-1); d.cmd("U"); ok(d.ents.length===cnt); d.cmd("REDO"); ok(d.ents.length===cnt-1); d.cmd("U");
// full undo to empty
let k=0; while(d.undo()) k++; ok(d.ents.length===0&&k>10,"undo all");
// rebuild for dxf
d=new C.Doc(); d.cmd("LAYER WALLS 1"); d.cmd("LINE 0,0 10,0"); d.cmd("PLINE 0,0 4,0 4,3 C"); d.cmd("CIRCLE 3,3 2"); d.cmd("ARC 0,0 5 10 80"); d.cmd("LAYER TXT 3"); d.cmd("TEXT 1,1 0.25 Room A");
const x=C.toDXF(d); fs.writeFileSync("/tmp/core_out.dxf",x);
const r=C.loadDXF(x); ok(r.ents.length===d.ents.length); ok(r.layers.WALLS.color===1&&r.layers.TXT.color===3);
d.ents.forEach((e,i)=>{const q=r.ents[i]; ok(q.t===e.t&&q.layer===e.layer,"type/layer "+i); ["a","b","c","p"].forEach(f=>{if(e[f])near(q[f][0],e[f][0]),near(q[f][1],e[f][1]);}); if(e.pts)e.pts.forEach((p,j)=>{near(q.pts[j][0],p[0]);near(q.pts[j][1],p[1]);}); if(e.r)near(q.r,e.r); if(e.s)ok(q.s===e.s);});
const e1=d.extents(); near(e1[0],-5); ok(e1[2]>=10); // arcs use full-circle bbox (conservative)
console.log("CORE OK",n+"+ checks");
