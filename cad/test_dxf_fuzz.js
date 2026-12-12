// Fuzz the DXF reader: truncation and byte corruption of real DXF text. Expect: no hang over 2 s, only clean Errors (never a TypeError/RangeError crash), valid result otherwise.
const C=require('./cadcore.js'),fs=require('fs');let f=0;const ok=(c,m)=>{if(!c){f++;console.log('FAIL',m)}else console.log('PASS',m)};
const base=[];try{base.push(fs.readFileSync(__dirname+'/../sample_project.dxf','utf8'))}catch(e){}
const d=new C.Doc();d.cmd('LINE 0,0 10,0');d.cmd('CIRCLE 5,5 2');d.cmd('ARC 0,0 3 0 90');d.cmd('PLINE 0,0 4,0 4,3 C');d.cmd('TEXT 1,1 0.25 hello');
base.push(C.toDXF(d));
ok(base.length>=1&&base.every(s=>s.length>100),'have '+base.length+' base DXF texts');
let seed=987654321;const rnd=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;
let n=0,good=0,clean=0,crash=0,slow=0,maxt=0;const kinds={};
for(const src of base)for(let k=0;k<500;k++){let s=src;const m=k%4;
 if(m===0)s=s.slice(0,Math.floor(rnd()*s.length));
 else if(m===1){const a=s.split('');for(let i=0;i<10;i++)a[Math.floor(rnd()*a.length)]=String.fromCharCode(32+Math.floor(rnd()*95));s=a.join('')}
 else if(m===2){const L=s.split('\n');for(let i=0;i<5;i++)L.splice(Math.floor(rnd()*L.length),1);s=L.join('\n')}
 else{const L=s.split('\n');for(let i=0;i<5;i++){const j=Math.floor(rnd()*L.length);L[j]=['NaN','-1e999','','0','999999999999'][Math.floor(rnd()*5)]}s=L.join('\n')}
 const t0=Date.now();n++;
 try{const r=C.loadDXF(s);if(r&&Array.isArray(r.ents)&&r.ents.every(e=>typeof e.t==='string'))good++;else{crash++;kinds['badshape']=1}}
 catch(e){if(e instanceof TypeError||e instanceof RangeError||e instanceof ReferenceError){crash++;kinds[e.name+': '+String(e.message).slice(0,60)]=(kinds[e.name+': '+String(e.message).slice(0,60)]||0)+1}else clean++}
 const dt=Date.now()-t0;maxt=Math.max(maxt,dt);if(dt>2000)slow++}
console.log('cases',n,'loaded',good,'clean refusals',clean,'crashes',crash,'slow',slow,'maxms',maxt,JSON.stringify(kinds));
ok(crash===0,'no TypeError/RangeError/ReferenceError escapes from loadDXF');ok(slow===0,'no case over 2 s (max '+maxt+' ms)');
process.exit(f?1:0);
