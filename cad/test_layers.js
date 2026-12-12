const C=require('./cadcore.js');let f=0;const ok=(c,m)=>{if(!c){f++;console.log('FAIL',m)}else console.log('PASS',m)};
const thr=fn=>{try{fn();return 0}catch(e){return 1}};
const d=new C.Doc();d.cmd('LAYER WALLS 1');d.cmd('LINE 0,0 4,0');d.cmd('LAYER DOORS 3');d.cmd('LINE 1,1 3,1');
d.cmd('LAYOFF WALLS');ok(d.layers.WALLS.off===true,'layer off');
ok(!C.snapPoints(d).some(p=>p.id===d.ents[0].id),'off layer has no snaps');
ok(thr(()=>d.layerSet('DOORS',{off:true})),'cannot turn off current layer');
ok(thr(()=>d.layerSet('NOPE',{off:true})),'unknown layer refused');ok(thr(()=>d.layerSet('DOORS',{color:300})),'bad colour refused');
d.cmd('CHLAYER '+d.ents[1].id+' WALLS');ok(d.ents[1].layer==='WALLS','change entity layer');
d.setProps([d.ents[1].id],{col:5,lt:'DASHED'});ok(d.ents[1].col===5&&d.ents[1].lt==='DASHED','entity colour + linetype');
d.setProps([d.ents[1].id],{col:null,lt:''});ok(d.ents[1].col==null&&!d.ents[1].lt,'back to ByLayer/continuous');
ok(thr(()=>d.setProps([],{col:1})),'empty selection refused');ok(thr(()=>d.setProps([d.ents[0].id],{layer:'X'})),'unknown target layer refused');
d.undo();d.undo();d.undo();
const x=C.toDXF(d);const d2=C.loadDXF(x);ok(d2.layers.WALLS&&d2.layers.WALLS.off===true&&d2.layers.WALLS.color===1&&!d2.layers.DOORS.off,'layer off/colour DXF round trip: '+JSON.stringify(d2.layers));ok(!(d2.loss&&d2.loss.length),'no loss');
{const q=new C.Doc();q.cmd('LAYER WALLS 1');q.layerSet('WALLS',{lock:true,lt:'DASHED'});q.cmd('LAYER 0');q.cmd('LAYER WALLS');
ok(q.cur==='WALLS'&&q.layers.WALLS.color===1&&q.layers.WALLS.lock===true&&q.layers.WALLS.lt==='DASHED','LAYER NAME on an existing layer only makes it current (keeps colour, lock, linetype)');
q.cmd('LAYER WALLS 3');ok(q.layers.WALLS.color===3&&q.layers.WALLS.lock===true,'LAYER NAME COLOR changes only the colour');}
require('fs').writeFileSync('/tmp/lay.dxf',x);
process.exit(f?1:0);
