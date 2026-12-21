const C=require('./cadcore.js');let f=0;const ok=(c,m)=>{if(!c){f++;console.log('FAIL',m)}else console.log('PASS',m)};const near=(a,b,t=1e-6)=>Math.abs(a-b)<t;
let d=new C.Doc();d.cmd('LINE 0,0 5,0');d.cmd('LINE 0,0 0,5');
let r=d.cmd('FILLET 1 2 1');let A=d.get(1),B=d.get(2),R=d.get(r[0]);
ok(R.t==='ARC'&&near(R.r,1)&&near(R.c[0],1)&&near(R.c[1],1),'fillet r1 centre (1,1)');
ok(near(A.a[0],1)&&near(A.a[1],0)&&near(B.a[0],0)&&near(B.a[1],1),'lines trimmed to tangent points');
ok(near(R.a0,180)&&near(R.a1,270),'arc angles '+R.a0+','+R.a1);
const mid=(()=>{const a=((R.a0+(((R.a1-R.a0)%360+360)%360)/2)*Math.PI/180);return [R.c[0]+R.r*Math.cos(a),R.c[1]+R.r*Math.sin(a)]})();
ok(near(Math.hypot(mid[0]-0,mid[1]-0),Math.SQRT2-1+0,1e-6)||near(mid[0],1-Math.SQRT1_2)&&near(mid[1],1-Math.SQRT1_2),'arc midpoint lies on the corner side (0.293,0.293)');
// fillet r=0 makes a sharp corner from crossing/short lines
d=new C.Doc();d.cmd('LINE 0,0 2,0');d.cmd('LINE 3,1 3,5');d.cmd('FILLET 1 2 0');ok(near(d.get(1).b[0],3)&&near(d.get(2).a[1],0),'r=0 extends both to the corner');
// pick points choose the kept side: crossing lines
d=new C.Doc();d.cmd('LINE -5,0 5,0');d.cmd('LINE 0,-5 0,5');d.cmd('FILLET 1 2 1 4,0 0,4');const R2=d.get(3);ok(near(R2.c[0],1)&&near(R2.c[1],1),'pick points keep +x and +y sides');
let t='';try{d.cmd('FILLET 1 2 9 4,0 0,4')}catch(e){t=e.message}ok(/too large/.test(t),'radius too large refused: '+t);
d=new C.Doc();d.cmd('LINE 0,0 5,0');d.cmd('LINE 0,1 5,1');t='';try{d.cmd('FILLET 1 2 1')}catch(e){t=e.message}ok(/parallel/.test(t),'parallel refused');
d=new C.Doc();d.cmd('LINE 0,0 5,0');d.cmd('LINE 0,0 0,5');d.cmd('CIRCLE 1,1 1');t='';try{d.cmd('FILLET 1 3 1')}catch(e){t=e.message}ok(/خطين أو بين خط وقوس/.test(t),'non-line refused (Arabic from the geometry engine, translated in the app): '+t); // 0.31.189: FILLET line-arc/arc-arc now comes from geomod.js, so its refusal is the engine's Arabic sentence
d=new C.Doc();d.cmd('LINE 0,0 5,0');d.cmd('LINE 0,0 0,5');const c=d.cmd('CHAMFER 1 2 1 2');const L=d.get(c[0]);ok(near(L.a[0],1)&&near(L.a[1],0)&&near(L.b[0],0)&&near(L.b[1],2),'chamfer 1,2 line (1,0)-(0,2)');
d.undo();ok(d.ents.length===2&&near(d.get(1).a[0],0),'undo restores lines and removes chamfer');
t='';try{d.cmd('CHAMFER 1 2 9')}catch(e){t=e.message}ok(/too large/.test(t),'chamfer too large refused');
const dd=C.loadDXF(C.toDXF((()=>{const z=new C.Doc();z.cmd('LINE 0,0 5,0');z.cmd('LINE 0,0 0,5');z.cmd('FILLET 1 2 1');return z})()));ok(dd.ents.length===3&&!dd.loss.length,'fillet DXF round trip');
process.exit(f?1:0);
