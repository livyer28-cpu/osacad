// The fast local nearestSnap must return exactly what scanning every snap point returns (kind, point, entity id).
const C=require('./cadcore.js');let f=0;const ok=(c,m)=>{if(!c){f++;console.log('FAIL',m)}else console.log('PASS',m)};
let seed=4242;const rnd=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;
let n=0,bad=0,hits=0;
for(let sc=0;sc<25;sc++){const d=new C.Doc();const N=20+Math.floor(rnd()*60);
 for(let i=0;i<N;i++){const k=Math.floor(rnd()*5),x=rnd()*50,y=rnd()*50;
  if(k===0)d.cmd(`LINE ${x},${y} ${x+rnd()*10-5},${y+rnd()*10-5}`);
  else if(k===1)d.cmd(`CIRCLE ${x},${y} ${0.5+rnd()*3}`);
  else if(k===2)d.cmd(`ARC ${x},${y} ${1+rnd()*3} ${Math.floor(rnd()*180)} ${180+Math.floor(rnd()*180)}`);
  else if(k===3){const id=d.cmd(`PLINE ${x},${y} ${x+4},${y} ${x+4},${y+3}`);if(rnd()<0.5)d.get(id).bul=[0.5,0];}
  else d.cmd(`TEXT ${x},${y} 0.5 t`)}
 if(sc%5===0){d.layers['X']={color:3,off:true};d.ents[0].layer='X'}
 for(let q=0;q<80;q++){const p=[rnd()*55,rnd()*55],tol=0.2+rnd()*2;n++;
  const a=C.nearestSnap(d,p,tol),b=C.nearestSnapSlow(d,p,tol);if(a)hits++;
  const same=(!a&&!b)||(a&&b&&a.k===b.k&&a.id===b.id&&Math.hypot(a.p[0]-b.p[0],a.p[1]-b.p[1])<1e-12);if(!same){bad++;if(bad<4)console.log('diff',JSON.stringify(a),JSON.stringify(b))}}}
ok(bad===0,n+' random queries ('+hits+' with a snap): fast == slow, mismatches '+bad);
// extended snaps: fast snapExt == snapExtSlow for every type set, with and without a 'from' point
let nb=0,hb=0,badx=0;seed=777;
const TS=[undefined,['end','mid','cen','int'],['per','tan'],['ext'],['nea'],['qua','ext','nea','per','tan']];
for(let sc=0;sc<20;sc++){const d=new C.Doc();const N=15+Math.floor(rnd()*50);
 for(let i=0;i<N;i++){const k=Math.floor(rnd()*4),x=rnd()*50,y=rnd()*50;
  if(k===0)d.cmd(`LINE ${x},${y} ${x+rnd()*12-6},${y+rnd()*12-6}`);else if(k===1)d.cmd(`CIRCLE ${x},${y} ${0.5+rnd()*3}`);
  else if(k===2)d.cmd(`ARC ${x},${y} ${1+rnd()*3} ${Math.floor(rnd()*180)} ${180+Math.floor(rnd()*180)}`);else{const id=d.cmd(`PLINE ${x},${y} ${x+4},${y} ${x+4},${y+3}`);if(rnd()<0.4)d.get(id).bul=[0.5,0]}}
 for(let q=0;q<100;q++){const p=[rnd()*55,rnd()*55],tol=0.2+rnd()*2,o={types:TS[q%TS.length],from:q%2?[rnd()*55,rnd()*55]:null};nb++;
  const a=C.snapExt(d,p,tol,o),b=C.snapExtSlow(d,p,tol,o);if(a)hb++;
  const same=(!a&&!b)||(a&&b&&a.k===b.k&&a.id===b.id&&Math.hypot(a.p[0]-b.p[0],a.p[1]-b.p[1])<1e-9);if(!same){badx++;if(badx<4)console.log('diffx',JSON.stringify(a),JSON.stringify(b))}}}
ok(badx===0,nb+' random snapExt queries ('+hb+' with a snap): fast == slow, mismatches '+badx);
/* the near-geometry pass below runs before the exit */


// A second pass on purpose-built points: real endpoints, real midpoints and real intersections, with a small jitter.
// Random points in the void never land near a crossing, and a crossing is exactly where the candidate list is largest.
let nq=0,hq=0,badq=0;seed=2024;
for(let sc=0;sc<30;sc++){const d=new C.Doc();const N=10+Math.floor(rnd()*30);
 for(let i=0;i<N;i++){const k=Math.floor(rnd()*3),x=rnd()*40,y=rnd()*40;
  if(k===0)d.cmd(`LINE ${x},${y} ${x+rnd()*20-10},${y+rnd()*20-10}`);
  else if(k===1)d.cmd(`CIRCLE ${x},${y} ${0.5+rnd()*4}`);else d.cmd(`ARC ${x},${y} ${1+rnd()*4} ${Math.floor(rnd()*180)} ${180+Math.floor(rnd()*180)}`)}
 const L=d.ents.filter(e=>e.t==='LINE');
 const pts=[];
 L.forEach(e=>{pts.push(e.a,e.b,[(e.a[0]+e.b[0])/2,(e.a[1]+e.b[1])/2]);});
 for(let i=0;i<L.length;i++)for(let j=i+1;j<L.length;j++){const p=C.segInt([L[i].a,L[i].b],[L[j].a,L[j].b]);if(p)pts.push(p)}
 d.ents.filter(e=>e.t==='CIRCLE').forEach(e=>{pts.push(e.c,[e.c[0]+e.r,e.c[1]])});
 if(!pts.length)continue;
 for(let q=0;q<25;q++){const b=pts[Math.floor(rnd()*pts.length)],tol=0.2+rnd()*2;
  const p=[b[0]+(rnd()-0.5)*tol,b[1]+(rnd()-0.5)*tol],o={types:TS[q%TS.length],from:q%2?[rnd()*45,rnd()*45]:null};nq++;
  const a=C.snapExt(d,p,tol,o),s=C.snapExtSlow(d,p,tol,o);if(a)hq++;
  const same=(!a&&!s)||(a&&s&&a.k===s.k&&a.id===s.id&&Math.hypot(a.p[0]-s.p[0],a.p[1]-s.p[1])<1e-9);
  if(!same){badq++;if(badq<4)console.log('diffnear',JSON.stringify(a),JSON.stringify(s))}}}
ok(badq===0,nq+' queries on real endpoints, midpoints and intersections ('+hq+' with a snap): fast == slow, mismatches '+badq);
process.exit(f?1:0);
