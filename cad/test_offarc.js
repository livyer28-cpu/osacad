const C=require('./cadcore.js');let f=0;const ok=(c,m)=>{if(!c){f++;console.log('FAIL',m)}else console.log('PASS',m)};const near=(a,b,t=1e-6)=>Math.abs(a-b)<t;
// stadium ccw: bottom line, right semicircle, top line, left semicircle. length 4, radius 1
const mk=()=>{const d=new C.Doc();const id=d.pline([[0,0],[4,0],[4,2],[0,2]],true);d.get(id).bul=[0,1,0,1];return [d,id]};
let [d,id]=mk();ok(near(C.plArea(d.get(id)),8+Math.PI),'base stadium area');
let o=d.offset(id,0.5,-1);let e=d.get(o);ok(near(C.plArea(e),12+2.25*Math.PI)&&near(C.plLength(e),8+3*Math.PI),'outward 0.5: area '+C.plArea(e)+' len '+C.plLength(e));
[d,id]=mk();o=d.offset(id,0.5,1);e=d.get(o);ok(near(C.plArea(e),4+0.25*Math.PI)&&near(C.plLength(e),8+Math.PI),'inward 0.5: area '+C.plArea(e));
[d,id]=mk();let t=0;try{d.offset(id,1.5,1)}catch(er){t=er.message}ok(t&&d.ents.length===1,'inward past radius refused, nothing added: '+t);
// open polyline: line + quarter arc + line (smooth joints)
d=new C.Doc();id=d.pline([[0,0],[3,0],[4,1],[4,4]],false);d.get(id).bul=[0,Math.tan(Math.PI/8),0];
o=d.offset(id,0.25,1);e=d.get(o);ok(e.pts.length===4&&near(C.plLength(e),3+ (Math.PI/2)*0.75+3,1e-6),'open smooth joints, left offset (r 1->0.75): len '+C.plLength(e));
ok(near(e.pts[0][1],0.25)&&near(e.pts[3][0],3.75),'open endpoints offset perpendicular');
// sharp join line->arc (non tangent)
d=new C.Doc();id=d.pline([[0,0],[2,1],[4,0]],false);d.get(id).bul=[0,-0.5];o=d.offset(id,0.1,1);ok(!!d.get(o)&&d.get(o).pts.length===3,'non-tangent line/arc join solved');
// DXF round trip of result
[d,id]=mk();d.offset(id,0.5,-1);const d2=C.loadDXF(C.toDXF(d));ok(d2.ents.length===2&&!d2.loss.length&&near(C.plArea(d2.ents[1]),12+2.25*Math.PI,1e-5),'offset polyline survives DXF round trip');
d.undo();ok(d.ents.length===1,'undo removes offset');
process.exit(f?1:0);
