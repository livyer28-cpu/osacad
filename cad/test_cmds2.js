const C=require('./cadcore.js');let f=0;const ok=(c,m)=>{if(!c){f++;console.log('FAIL',m)}else console.log('PASS',m)};const near=(a,b,e)=>Math.abs(a-b)<(e||1e-9);
const thr=(fn)=>{try{fn();return false}catch(e){return true}};
let d=new C.Doc();
let id=d.cmd('RECTANG 1,1 5,4');let r=d.get(id);
ok(r.t==='PLINE'&&r.closed&&r.pts.length===4&&near(d.areaOf(id)[0],12)&&near(d.areaOf(id)[1],14),'RECTANG 4x3: area 12, perimeter 14');
ok(thr(()=>d.cmd('RECTANG 1,1 1,4')),'zero-width rectangle refused');
d.undo();ok(d.ents.length===0,'RECTANG undo');
// polygon: hexagon inscribed R=2 area = 3*sqrt3/2*R^2 = 10.3923; circumscribed apothem 2: area = n*a^2*tan(pi/n)
id=d.cmd('POLYGON 0,0 6 2 I');ok(near(d.areaOf(id)[0],3*Math.sqrt(3)/2*4,1e-9)&&near(d.areaOf(id)[1],12,1e-9),'hexagon inscribed R=2: area 10.3923, perimeter 12');
id=d.cmd('POLYGON 0,0 4 2 C');ok(near(d.areaOf(id)[0],16,1e-9),'square circumscribed about r=2 (apothem 2): area 16');
d.get(id).pts.forEach(p=>{});ok(near(Math.hypot(...d.get(id).pts[0]),2*Math.SQRT2,1e-9),'circumscribed vertex radius 2*sqrt2');
id=d.cmd('POLYGON 5,5 3 1 I 90');ok(near(d.get(id).pts[0][0],5,1e-9)&&near(d.get(id).pts[0][1],6,1e-9),'rotation 90: first vertex at top');
ok(thr(()=>d.cmd('POLYGON 0,0 2 1 I'))&&thr(()=>d.cmd('POLYGON 0,0 5 1 X'))&&thr(()=>d.cmd('POLYGON 0,0 5 0 I')),'bad sides, mode, radius refused');
// break
d=new C.Doc();id=d.cmd('LINE 0,0 10,0');let o=d.cmd('BREAK '+id+' 3,1 6,-2');
ok(o.length===2&&near(d.get(o[0]).b[0],3)&&near(d.get(o[1]).a[0],6)&&near(d.get(o[1]).b[0],10),'BREAK line: 0-3 and 6-10 remain (points projected)');
d.undo();ok(d.ents.length===1&&near(d.ents[0].b[0],10),'BREAK undo restores line');
o=d.cmd('BREAK '+id+' 6,0 3,0');ok(o.length===2&&near(d.get(o[0]).b[0],3),'points in reverse order give same result');
d=new C.Doc();id=d.cmd('LINE 0,0 10,0');o=d.cmd('BREAK '+id+' -5,0 4,0');ok(o.length===1&&near(d.get(o[0]).a[0],4)&&near(d.get(o[0]).b[0],10),'break from beyond the start trims the start');
ok(thr(()=>d.cmd('BREAK '+d.ents[0].id+' -5,0 -2,0')),'break points wholly outside refused');
d=new C.Doc();id=d.cmd('CIRCLE 0,0 5');o=d.cmd('BREAK '+id+' 5,0 0,5');const ar=d.get(o[0]);
ok(ar.t==='ARC'&&near(ar.a0,90)&&near(ar.a1,0)&&d.ents.length===1,'circle break (0deg to 90deg removed ccw) leaves ARC 90 -> 0 ccw (270 deg)');
d=new C.Doc();id=d.cmd('ARC 0,0 3 0 90');ok(thr(()=>d.cmd('BREAK '+id+' 3,0 0,3')),'arc break refused explicitly');
// dist / area / list
d=new C.Doc();const q=d.cmd('DIST 0,0 3,4');ok(near(q[0],5)&&near(q[1],3)&&near(q[2],4)&&near(q[3],Math.atan2(4,3)*180/Math.PI,1e-9),'DIST 3-4-5, angle 53.13');
ok(near(d.cmd('DIST 0,0 -1,0')[3],180),'DIST angle 180');
ok(d.undoS.length===0,'DIST/AREA/LIST are queries, no undo entry');
id=d.cmd('CIRCLE 0,0 2');const ca=d.cmd('AREA '+id);ok(near(ca[0],4*Math.PI)&&near(ca[1],4*Math.PI),'circle area 4pi, circumference 4pi');
// closed pline with one semicircle bulge: rectangle (0,0)-(4,0)-(4,2)-(0,2) with bulge 1 on bottom edge
d=new C.Doc();id=d.cmd('RECTANG 0,0 4,2');d.get(id).bul=[1,0,0,0];
let a=d.areaOf(id)[0];ok(near(a,8+Math.PI*4/2,1e-9),'bulge semicircle (outward) adds pi*r^2/2 = 6.283: area '+a.toFixed(4));
d.get(id).bul=[-1,0,0,0];a=d.areaOf(id)[0];ok(near(a,8-Math.PI*2,1e-9),'bulge inward subtracts: area '+a.toFixed(4));
const op=d.cmd('PLINE 0,0 1,0 1,1');ok(thr(()=>d.areaOf(op)),'AREA of open polyline refused');
const L=d.cmd('LINE 0,0 3,4');const ls=d.listOf(L);ok(/length 5/.test(ls.join('|'))&&/angle 53/.test(ls.join('|')),'LIST line: '+ls.join(' / '));
ok(thr(()=>d.cmd('LIST 9999')),'LIST unknown id refused');
process.exit(f?1:0);
