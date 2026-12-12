// ELLIPSE core tests (reconstructed patch + independent hand values). Run: node test_ellipse.js [dxf-out-dir]
const C=require('./cadcore.js');const fs=require('fs');let f=0;
const ok=(c,m)=>{if(!c){f++;console.log('FAIL',m)}else console.log('PASS',m)};
const near=(a,b,t)=>Math.abs(a-b)<=(t||1e-9);
const thr=fn=>{try{fn();return 0}catch(e){return 1}};
const d=new C.Doc();
const id=d.ellipse([0,0],[4,0],0.5);const e=d.get(id);
ok(e.t==='ELLIPSE'&&e.ratio===0.5,'create');
let b=d.bbox(e);ok(near(b[0],-4)&&near(b[1],-2)&&near(b[2],4)&&near(b[3],2),'bbox a=4,b=2 -> [-4,-2,4,2]');
// perimeter of a=4,b=2: elliptic integral 4aE(e), e^2=0.75 -> 19.376896...
ok(near(C.ellLen(e),19.3768964,1e-5),'length a=4 b=2 = 19.37690 (reference value from elliptic integral)');
ok(near(Math.PI*4*2,25.132741,1e-5),'area ref');
const L=d.list?null:null;
// point on ellipse
let p=C.ellPt(e,Math.PI/2);ok(near(p[0],0)&&near(p[1],2),'point at t=90deg is (0,2)');
// rotation by 90 about origin -> major axis along +y, bbox swaps
d.rotate([id],[0,0],90,false);b=d.bbox(d.get(id));ok(near(b[0],-2)&&near(b[1],-4)&&near(b[2],2)&&near(b[3],4),'rotate 90: bbox [-2,-4,2,4]');
ok(near(d.get(id).m[0],0,1e-9)&&near(d.get(id).m[1],4,1e-9),'rotate 90: major axis (0,4)');
// scale 2 about origin
d.scale([id],[0,0],2);ok(near(Math.hypot(...d.get(id).m),8,1e-9)&&near(d.get(id).ratio,0.5),'scale x2: major 8, ratio kept');
// move
d.move([id],10,5,false);ok(near(d.get(id).c[0],10)&&near(d.get(id).c[1],5),'move');
// partial arc: 0..90 degrees of a=4,b=2 at origin
const d2=new C.Doc();const i2=d2.cmd('ELLIPSE 0,0 4,0 0.5 0 90');const e2=d2.ents[0];
b=d2.bbox(e2);ok(near(b[0],0,1e-9)&&near(b[1],0,1e-9)&&near(b[2],4,1e-9)&&near(b[3],2,1e-9),'quarter arc bbox [0,0,4,2]');
ok(near(C.ellLen(e2),4.84422,1e-4),'quarter length = 19.3769/4');
// mirror about the x axis flips parameters: arc 0..90 becomes -90..0 (same point set)
d2.mirror([e2.id],[0,0],[1,0],false);b=d2.bbox(d2.ents[0]);ok(near(b[1],-2,1e-9)&&near(b[3],0,1e-9),'mirror quarter arc to below x axis');
// errors
ok(thr(()=>d.ellipse([0,0],[0,0],0.5)),'zero axis refused');ok(thr(()=>d.ellipse([0,0],[1,0],1.5)),'ratio>1 refused');ok(thr(()=>d.ellipse([0,0],[1,0],0)),'ratio 0 refused');
ok(thr(()=>d.ellipse([0,0],[1,0],0.5,1,1)),'equal start/end refused');
// undo / redo
const n0=d.ents.length;d.ellipse([0,0],[1,0],0.5);d.undo();ok(d.ents.length===n0,'undo');d.redo();ok(d.ents.length===n0+1,'redo');
// DXF round trip
const dd=new C.Doc();dd.ellipse([1,2],[3,4],0.6);dd.ellipse([0,0],[5,0],0.4,0.5,2.5);dd.cmd('LINE 0,0 1,1');
const txt=C.toDXF(dd);ok(/\nELLIPSE\n/.test(txt),'ELLIPSE written to DXF');
const back=C.loadDXF(txt);const E=back.ents.filter(x=>x.t==='ELLIPSE');
ok(E.length===2,'reads back 2 ellipses');
ok(near(E[0].c[0],1)&&near(E[0].m[1],4)&&near(E[0].ratio,0.6),'full ellipse values kept');
ok(near(E[1].p0,0.5,1e-12)&&near(E[1].p1,2.5,1e-12),'partial parameters kept');
ok(!back.unsupported.ELLIPSE,'not reported as unsupported');
// snaps: centre and arc ends by default, quadrant on request; fast and slow searches agree
const ds=new C.Doc();ds.ellipse([0,0],[4,0],0.5,0,Math.PI/2);
const ks=C.snapPoints(ds).map(x=>x.k).sort().join();ok(ks==='cen,end,end','default snaps on a quarter arc: centre + 2 ends ('+ks+')');
const q=C.snapExt(ds,[0.05,2.02],0.5,{types:['qua']});ok(q&&q.k==='qua'&&near(q.p[0],0,1e-9)&&near(q.p[1],2,1e-9),'quadrant snap (0,2) on the arc');
const q2=C.snapExt(ds,[-4.05,0.02],0.5,{types:['qua']});ok(!q2,'no quadrant snap at (-4,0): that point is not on the 0..90 arc');
const f1=C.nearestSnap(ds,[4.1,0.05],0.5),s1=C.nearestSnapSlow(ds,[4.1,0.05],0.5);ok(JSON.stringify(f1)===JSON.stringify(s1)&&f1.k==='end','fast and slow nearest snap agree');
const full=new C.Doc();full.ellipse([0,0],[4,0],0.5);ok(C.snapExt(full,[-4.05,0.02],0.5,{types:['qua']}).k==='qua','full ellipse: 4 quadrants');
ok(C.snapPoints(full).map(x=>x.k).join()==='cen','full ellipse default snap: centre only');
// 0.15 features with ellipses: locked layer, linetype/lineweight in DXF
const dl=new C.Doc();dl.cmd('LAYER WALLS 1');const el=dl.ellipse([0,0],[4,0],0.5);dl.layerSet('0',{});dl.cmd('LAYER 0');
dl.layerSet('WALLS',{lock:true});const n1=dl.ents.length;
dl.cmd('LAYER WALLS');ok(thr(()=>dl.ellipse([0,0],[1,0],0.5)),'locked current layer refuses a new ellipse');ok(dl.ents.length===n1,'nothing added on locked layer');
dl.cmd('LAYER 0');dl.layerSet('WALLS',{lock:false});
const dz=new C.Doc();const ez=dz.ellipse([0,0],[4,0],0.5);dz.setProps([ez],{lt:'DASHED',lw:0.5});
const tz=C.toDXF(dz);const eb=C.loadDXF(tz).ents[0];ok(eb.t==='ELLIPSE'&&eb.lt==='DASHED'&&eb.lw===0.5,'ellipse linetype and lineweight survive DXF round trip ('+(eb&&eb.lt)+','+(eb&&eb.lw)+')');
const out=process.argv[2];if(out){fs.writeFileSync(out+'/osa_ellipse.dxf',txt);console.log('wrote dxf')}
console.log(f?'FAILED '+f:'ALL PASS');process.exit(f?1:0);
