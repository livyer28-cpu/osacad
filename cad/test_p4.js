const C=require('./cadcore.js');let f=0;const ok=(c,m)=>{if(!c){f++;console.log('FAIL',m)}else console.log('PASS',m)};const near=(a,b,e)=>Math.abs(a-b)<(e||1e-9);const thr=fn=>{try{fn();return false}catch(e){return true}};
let d=new C.Doc();let id=d.cmd('LINE 2,0 3,0');let o=d.cmd('POLARRAY '+id+' 0,0 4 360');
ok(o.length===3&&d.ents.length===4,'polar 4 items full circle adds 3');
const pts=d.ents.map(e=>[+e.a[0].toFixed(6),+e.a[1].toFixed(6),+e.b[0].toFixed(6),+e.b[1].toFixed(6)]);
ok(JSON.stringify(pts[1])==='[0,2,0,3]'&&JSON.stringify(pts[2])==='[-2,0,-3,0]'&&JSON.stringify(pts[3])==='[0,-2,0,-3]','copies at 90, 180, 270 degrees (hand values)');
d.undo();ok(d.ents.length===1,'one undo removes the whole polar array');
d=new C.Doc();id=d.cmd('CIRCLE 5,0 1');o=d.cmd('POLARRAY '+id+' 0,0 3 180');
ok(d.ents.length===3&&near(d.ents[1].c[0],0,1e-9)&&near(d.ents[1].c[1],5,1e-9)&&near(d.ents[2].c[0],-5,1e-9),'3 items over 180 degrees: 0, 90, 180 (step = angle/(n-1))');
d=new C.Doc();id=d.cmd('LINE 2,0 3,0');d.cmd('POLARRAY '+id+' 0,0 2 90 NOROT');ok(near(d.ents[1].a[0],0,1e-9)&&near(d.ents[1].a[1],2,1e-9)&&near(d.ents[1].b[0],0,1e-9)&&near(d.ents[1].b[1],3,1e-9),'NOROT item moved by rotation of its points about the centre (hand values)');
ok(thr(()=>d.cmd('POLARRAY '+id+' 0,0 1 360'))&&thr(()=>d.cmd('POLARRAY '+id+' 0,0 401 360'))&&thr(()=>d.cmd('POLARRAY '+id+' 0,0 4 0'))&&thr(()=>d.cmd('POLARRAY '+id+' 0,0 4 400')),'bad count and angle refused');
// arc rotation carries angles
d=new C.Doc();id=d.cmd('ARC 5,0 1 0 90');d.cmd('POLARRAY '+id+' 0,0 2 90');ok(near(d.ents[1].a0,90)&&near(d.ents[1].a1,180)&&near(d.ents[1].c[1],5),'ARC copy rotated: angles 90..180, centre (0,5)');
// lengthen
d=new C.Doc();id=d.cmd('LINE 0,0 10,0');d.cmd('LENGTHEN '+id+' 5');ok(near(d.get(id).b[0],15)&&near(d.get(id).a[0],0),'LENGTHEN +5 at end');
d.cmd('LENGTHEN '+id+' -3 S');ok(near(d.get(id).a[0],3)&&near(d.get(id).b[0],15),'LENGTHEN -3 at start shortens from the start');
d.undo();ok(near(d.get(id).a[0],0),'undo');
ok(thr(()=>d.cmd('LENGTHEN '+id+' -20'))&&thr(()=>d.cmd('LENGTHEN '+id+' 0')),'shortening to zero and zero amount refused');
d=new C.Doc();id=d.cmd('LINE 0,0 3,4');d.cmd('LENGTHEN '+id+' 5');ok(near(d.get(id).b[0],6)&&near(d.get(id).b[1],8),'diagonal 3-4-5 lengthened by 5 ends at (6,8)');
d=new C.Doc();id=d.cmd('ARC 0,0 2 0 90');d.cmd('LENGTHEN '+id+' '+Math.PI/2);ok(near(d.get(id).a1,90+45,1e-9),'arc r=2: +pi/2 length = +45 degrees at the end');
ok(thr(()=>d.cmd('LENGTHEN '+id+' 100')),'arc growing past a full circle refused');id=d.cmd('CIRCLE 0,0 1');ok(thr(()=>d.cmd('LENGTHEN '+id+' 1')),'circle refused');
// align
d=new C.Doc();id=d.cmd('LINE 0,0 4,0');d.cmd('ALIGN '+id+' 0,0 10,10 4,0 10,14');ok(near(d.get(id).a[0],10)&&near(d.get(id).a[1],10)&&near(d.get(id).b[0],10)&&near(d.get(id).b[1],14),'ALIGN: line (0,0)-(4,0) to (10,10)-(10,14): rotates 90 and moves');
d=new C.Doc();id=d.cmd('LINE 0,0 4,0');d.cmd('ALIGN '+id+' 0,0 1,1 4,0 1,9 SCALE');ok(near(d.get(id).a[0],1)&&near(d.get(id).b[1],9)&&near(Math.hypot(d.get(id).b[0]-d.get(id).a[0],d.get(id).b[1]-d.get(id).a[1]),8),'ALIGN with scale: length 4 becomes 8');
d.undo();ok(d.ents.length===1&&near(d.get(id).b[0],4)&&near(d.get(id).a[0],0),'ALIGN undo restores in one step');
ok(thr(()=>d.cmd('ALIGN '+id+' 1,1 2,2 1,1 5,5')),'coincident source points refused');
process.exit(f?1:0);
