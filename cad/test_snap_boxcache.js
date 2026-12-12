// The per-gesture box cache (o.bc) must give exactly the same snap as no cache, over many random drawings and picks, with the cache reused across picks.
const C=require('./cadcore.js');let f=0;const ok=(c,m)=>{if(!c){f++;console.log('FAIL',m)}else console.log('PASS',m)};
let seed=777;const rnd=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;
let n=0,bad=0,hits=0;
for(let sc=0;sc<25;sc++){const d=new C.Doc();const N=20+Math.floor(rnd()*60);
 for(let i=0;i<N;i++){const k=Math.floor(rnd()*4),x=rnd()*50,y=rnd()*50;
  if(k===0)d.cmd(`LINE ${x},${y} ${x+rnd()*10-5},${y+rnd()*10-5}`);
  else if(k===1)d.cmd(`CIRCLE ${x},${y} ${0.5+rnd()*3}`);
  else if(k===2)d.cmd(`ARC ${x},${y} ${1+rnd()*3} ${Math.floor(rnd()*180)} ${180+Math.floor(rnd()*180)}`);
  else {const id=d.cmd(`PLINE ${x},${y} ${x+4},${y} ${x+4},${y+3}`);if(rnd()<0.5)d.get(id).bul=[0.5,0];}}
 if(sc%5===0){d.layers['X']={color:3,off:true};d.ents[0].layer='X'}
 const bc=new Map();
 for(let q=0;q<60;q++){const pt=[rnd()*55,rnd()*55],o={types:["end","mid","cen","int","qua","per","tan","nea","ext"],from:q%3?[rnd()*50,rnd()*50]:null};
  const a=C.snapExt(d,pt,1.2,o),b=C.snapExt(d,pt,1.2,Object.assign({bc:bc},o));n++;if(a)hits++;
  if(JSON.stringify(a)!==JSON.stringify(b))bad++;}}
ok(bad===0,'cached snap equals uncached in '+n+' picks ('+hits+' with a hit), mismatches '+bad);
ok(hits>50,'enough picks actually snapped to make the comparison meaningful');
process.exit(f?1:0);
