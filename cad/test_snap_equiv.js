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
process.exit(f?1:0);
