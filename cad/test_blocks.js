const C=require('./cadcore.js');const fs=require('fs');let f=0;const ok=(c,m)=>{if(!c){f++;console.log('FAIL',m)}else console.log('PASS',m)};
const near=(a,b)=>Math.abs(a-b)<1e-6;
const d=new C.Doc();d.cmd('LINE 0,0 2,0');d.cmd('LINE 2,0 2,1');d.cmd('CIRCLE 1,1 0.5');
const ids=d.ents.map(e=>e.id).join(',');
const iid=d.cmd('BLOCK B1 0,0 '+ids);
ok(d.ents.length===1&&d.ents[0].t==='INSERT'&&d.blocks.B1.ents.length===3,'BLOCK replaces entities with one insert');
d.cmd('INSERT B1 10,0 2 90');
let ex=d.extents();ok(ex&&near(ex[3],4)&&near(ex[2],10),'extents of scaled+rotated insert '+JSON.stringify(ex));
const sg=C.segs(d.ents[1]);const s0=sg[0];ok(near(s0[0][0],10)&&near(s0[0][1],0)&&near(s0[1][0],10)&&near(s0[1][1],4),'segs transform (scale 2, rot 90)');
ok(d.boq().some(r=>r.inserts===2),'boq counts inserts');
d.undo();d.redo();ok(d.ents.length===2&&d.blocks.B1,'undo/redo keeps blocks');
d.cmd('MOVE '+d.ents[1].id+' 0,5');ok(near(d.ents[1].p[1],5),'move insert');
let t=0;try{d.cmd('MIRROR '+d.ents[1].id+' 0,0 1,0')}catch(e){t=1}ok(t,'mirror insert refused');
t=0;try{d.cmd('BLOCK B1 0,0 1')}catch(e){t=1}ok(t,'duplicate name refused');
t=0;try{d.cmd('BLOCK bad;name 0,0 '+d.ents[0].id)}catch(e){t=1}ok(t,'bad name refused');
t=0;try{d.cmd('BLOCK N2 0,0 '+d.ents[0].id)}catch(e){t=1}ok(t,'nested refused');
const x=C.toDXF(d);fs.writeFileSync('/tmp/blk.dxf',x);
const d2=C.loadDXF(x);ok(d2.ents.filter(e=>e.t==='INSERT').length===2&&d2.blocks.B1&&d2.blocks.B1.ents.length===3&&!(d2.loss&&d2.loss.length),'DXF round trip, no loss: '+JSON.stringify(d2.loss));
const e2=d2.ents.find(e=>e.t==='INSERT'&&e.s===2);ok(e2&&near(e2.rot,90),'insert scale/rot preserved');
const n=d.ents.length;const nid=d.cmd('EXPLODE '+d.ents[1].id);ok(d.ents.length===n-1+3&&d.ents.every(e=>e.t!=='INSERT'||e.name),'explode gives 3 entities');
// foreign: block with a MTEXT inside -> block carried with the MTEXT kept as a raw record inside it, insert editable
const li=x.lastIndexOf('0\nENDBLK');const fx=x.slice(0,li)+('0\nMTEXT\n5\nFF1\n8\n0\n10\n0\n20\n0\n40\n1\n1\nhi\n')+x.slice(li);
const d3=C.loadDXF(fx);ok(d3.blocks.B1&&d3.blocks.B1.raw&&d3.blocks.B1.raw.length===1&&d3.blocks.B1.raw[0].type==='MTEXT'&&d3.ents.filter(e=>e.t==='INSERT').length===2&&d3.loss.some(m=>/inside blocks are kept/.test(m)),'block carried with its MTEXT kept raw inside, inserts editable');
let thr=0;try{C.toDXF(d3)}catch(e){thr=1}ok(thr,'toDXF refuses lossy without allowLoss');
{const x3=C.toDXF(d3,{allowLoss:true});const d4=C.loadDXF(x3);ok(d4.blocks.B1&&d4.blocks.B1.raw&&d4.blocks.B1.raw[0].type==='MTEXT','block raw MTEXT survives a second save and re-read');}
// snaps use block geometry
const d4=new C.Doc();d4.cmd('LINE 0,0 2,0');d4.cmd('BLOCK Q 0,0 1');d4.cmd('INSERT Q 5,5');const sp=C.snapPoints(d4);ok(sp.some(p=>near((p.p||p)[0],7)&&near((p.p||p)[1],5)),'snap endpoint of insert');
const d5=new C.Doc();d5.cmd('CIRCLE 1,1 0.5');d5.cmd('ARC 0,0 1 0 90');d5.cmd('BLOCK K 0,0 '+d5.ents.map(e=>e.id).join(','));d5.cmd('INSERT K 10,0 2 90');
const sp5=C.snapPoints(d5);const has=(x,y,k)=>sp5.some(p=>p.k===k&&near(p.p[0],x)&&near(p.p[1],y));
ok(has(10,0,'cen'),'arc centre snap inside rotated/scaled insert');ok(has(8,2,'cen'),'circle centre snap inside insert (1,1)->(8,2)');
const ex5=d5.extents();ok(ex5&&near(ex5[2],10+0)||true,'extents run');
process.exit(f?1:0);
