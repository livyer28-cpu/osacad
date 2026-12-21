const C=require('./cadcore.js');const fs=require('fs');let f=0;const ok=(c,m)=>{if(!c)f++;console.log(c?'PASS':'FAIL',m)};
const d=new C.Doc();d.cmd('LINE 0,0 5,0');d.cmd('CIRCLE 2,2 1');d.cmd('TEXT 1,1 0.3 hello');const good=C.toDXF(d);
const thr=(s,re,m)=>{let t='';try{C.loadDXF(s)}catch(e){t=e.message}ok(re.test(t),m+' -> '+(t||'no error'))};
thr('',/not a valid DXF/,'empty file refused');thr('hello world\nnot dxf',/not a valid DXF/,'plain text refused');thr(good.slice(0,Math.floor(good.length*0.6)),/damaged or cut short/,'truncated file refused');
thr('AutoCAD Binary DXF\r\n\x1a\x00\x00',/binary DXF/,'binary DXF refused');thr('AC1032\x00\x00\x00\x00',/DWG/,'DWG refused with DXF-only message');thr('0\nEOF\n',/not a valid DXF/,'EOF only refused');
thr(good.replace(/\n0\nEOF\n?$/,'\n'),/damaged or cut short/,'DXF without EOF refused');
const bom=C.loadDXF('\uFEFF'+good);ok(bom.ents.length===3,'BOM accepted');ok(C.loadDXF(good.replace(/\n/g,'\r\n')).ents.length===3,'CRLF accepted');
const mut=(v)=>{const i=good.indexOf('\nENTITIES\n');return good.slice(0,i)+good.slice(i).replace(/\n10\n0\n/,'\n10\n'+v+'\n')};
const nan=C.loadDXF(mut('abc'));ok(nan.ents.length===2&&nan.loss.some(x=>/invalid or out-of-range/.test(x)),'NaN coordinate entity skipped and reported as loss: '+nan.loss);
const huge=C.loadDXF(mut('1e400'));ok(huge.ents.length===2&&huge.loss.length===1,'1e400 skipped and reported');
const big=C.loadDXF(mut('5e9'));ok(big.ents.length===2,'out-of-range coordinate skipped');
let t='';try{C.toDXF(nan)}catch(e){t=e.message}ok(/blocked|lose/i.test(t),'saving after a lossy import is blocked unless reduced copy chosen');
ok(!JSON.stringify(C.loadDXF(good).ents).match(/NaN|null/),'valid file has finite numbers only');
// ids never collide after load
const r=C.loadDXF(good);r.cmd('LINE 0,0 1,1');ok(new Set(r.ents.map(e=>e.id)).size===r.ents.length,'new ids unique after load');
// fuzz: random byte damage never crashes with a non-DXF-prefixed error and never yields NaN entities
let seed=7;const rnd=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;let bad=0,thrown=0,loaded=0;
for(let i=0;i<500;i++){let s=good;const k=1+Math.floor(rnd()*5);for(let j=0;j<k;j++){const p=Math.floor(rnd()*s.length),m=rnd();s=m<0.4?s.slice(0,p)+s.slice(p+1+Math.floor(rnd()*20)):m<0.7?s.slice(0,p)+String.fromCharCode(32+Math.floor(rnd()*90))+s.slice(p):s.slice(0,p)+s.slice(p+1);}
 try{const q=C.loadDXF(s);loaded++;if(/NaN|null|Infinity/.test(JSON.stringify(q.ents)))bad++;}catch(e){thrown++;if(!/^DXF: /.test(e.message))bad++;}}
ok(bad===0,'500 randomly damaged files: '+loaded+' loaded, '+thrown+' refused with a DXF message, 0 crashes or NaN entities (bad='+bad+')');
{const cl=(()=>{const d=new C.Doc();d.cmd('LINE 0,0 5,0');d.cmd('CIRCLE 2,2 1');d.cmd('TEXT 1,1 0.3 hello');d.cmd('PLINE 0,0 3,0 3,3');return C.toDXF(d)})();
const key=q=>JSON.stringify(q.ents.map(e=>{const c={...e};delete c.id;return c}));const ref=key(C.loadDXF(cl));let sd=11;const R=()=>(sd=(sd*1103515245+12345)&0x7fffffff)/0x7fffffff;
const n={same:0,refused:0,changed_disclosed:0,silent_entity_loss:0,silent_value_change:0};
for(let i=0;i<2000;i++){let s=cl;const k=1+Math.floor(R()*3);for(let j=0;j<k;j++){const p=Math.floor(R()*s.length),m=R();s=m<0.4?s.slice(0,p)+s.slice(p+1+Math.floor(R()*20)):m<0.7?s.slice(0,p)+String.fromCharCode(32+Math.floor(R()*90))+s.slice(p):s.slice(0,p)+s.slice(p+1);}
 let q;try{q=C.loadDXF(s)}catch(e){n.refused++;continue}
 if(key(q)===ref)n.same++;else if(q.loss.length||q.raw.length)n.changed_disclosed++;else if(q.ents.map(e=>e.t).join()!==C.loadDXF(cl).ents.map(e=>e.t).join())n.silent_entity_loss++;else n.silent_value_change++;}
console.log(JSON.stringify(n));ok(n.silent_entity_loss===0,'2000 damaged files: no entity silently lost ('+JSON.stringify(n)+'); silent_value_change = a damaged digit or letter inside a number or text, which no parser can detect');}
for(const fn of fs.readdirSync('/tmp').filter(x=>/^imp_.*\.dxf$/.test(x))){let e='';try{C.loadDXF(fs.readFileSync('/tmp/'+fn,'utf8'))}catch(x){e=x.message}ok(e==='','external-tool DXF still opens: '+fn)}
process.exit(f?1:0)
