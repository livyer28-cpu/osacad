const C=require('./cadcore.js');let f=0;const ok=(c,m)=>{if(!c){f++;console.log('FAIL',m)}else console.log('PASS',m)};
const d=new C.Doc();d.cmd('LINE 0,0 1,0');d.cmd('CIRCLE 0,0 0.2');const ids=d.ents.map(e=>e.id).join(',');
const r=d.cmd('ARRAY '+ids+' 2 3 5 4');
ok(d.ents.length===12,'2x3 array of 2 entities = 12: '+d.ents.length);
ok(d.ents.some(e=>e.t==='CIRCLE'&&Math.abs(e.c[0]-10)<1e-9&&Math.abs(e.c[1]-4)<1e-9),'last copy offset (10,4)');
d.undo();ok(d.ents.length===2,'one undo removes the whole array: '+d.ents.length);
let t=0;try{d.cmd('ARRAY '+ids+' 0 3 1 1')}catch(e){t=1}ok(t,'zero rows refused');t=0;try{d.cmd('ARRAY '+ids+' 30 30 1 1')}catch(e){t=1}ok(t,'over 400 refused');
process.exit(f?1:0);
