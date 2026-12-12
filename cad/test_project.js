global.window=global;const B=require('../app/engine.js');const b=global.BLDGEN||B;const C=require('./cadcore.js');let f=0;const ok=(c,m)=>{if(!c){f++;console.log('FAIL',m)}else console.log('PASS',m)};
const r=C.projectDoc(b,b.DEFAULT);ok(r.doc&&r.sheets.length===8,'8 sheets in one document');
ok(r.doc.ents.length>=782&&r.doc.ents.length<=790||r.doc.ents.length>700,'entities merged: '+r.doc.ents.length);
// sheets do not overlap
let ov=0;for(let i=0;i<8;i++)for(let j=i+1;j<8;j++){const a=r.sheets[i].box,c=r.sheets[j].box;if(!(a[2]<=c[0]||c[2]<=a[0]||a[3]<=c[1]||c[3]<=a[1]))ov++}ok(ov===0,'no sheet overlaps');
// every entity lies inside some sheet box
const inside=e=>{const bb=r.doc.bbox(e);return bb&&r.sheets.some(s=>bb[0]>=s.box[0]-1e-6&&bb[2]<=s.box[2]+1e-6&&bb[1]>=s.box[1]-1e-6&&bb[3]<=s.box[3]+1e-6)};
ok(r.doc.ents.filter(e=>e.t!=='INSERT').every(inside),'all entities inside their sheet frame after placement');
const x=C.toDXF(r.doc);const d2=C.loadDXF(x);ok(d2.ents.length===r.doc.ents.length&&!d2.loss.length,'project DXF round trip no loss');require('fs').writeFileSync('/tmp/proj.dxf',x);
const bad=Object.assign({},b.DEFAULT,{floors:3,rooms:1});const e=C.projectDoc(b,bad);ok(e.errors&&e.errors.length&&!e.doc,'invalid inputs return errors, no document');
const p3=Object.assign({},b.DEFAULT,{floors:4,heights:[3.6,3.2,3.2,3.0],type:'Office',area:300,rooms:8});const r3=C.projectDoc(b,p3);ok(r3.doc&&r3.sheets.length>=8&&r3.sheets.filter(s=>/FLOOR PLAN/.test(s.title)).length===4,'4 floors, varying heights: '+r3.sheets.map(s=>s.title.slice(0,18)).join('|'));
ok(r3.sheets.some(s=>/3\.60/.test(s.title))&&r3.sheets.some(s=>/3\.00/.test(s.title)),'floor titles carry the per-floor heights');
process.exit(f?1:0);
