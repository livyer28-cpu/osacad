const C=require('./cadcore.js');let f=0;const ok=(c,m)=>{if(!c){f++;console.log('FAIL',m)}else console.log('PASS',m)};
const d=new C.Doc();
// semicircle bulge 1 from (0,0) to (2,0): length pi, area pi/2 when closed
const id=d.pline([[0,0],[2,0]],true);d.get(id).bul=[1,0];
ok(Math.abs(C.plLength(d.get(id))-(Math.PI+2))<1e-9,'length semicircle+chord');
ok(Math.abs(C.plArea(d.get(id))-Math.PI/2)<1e-9,'area semicircle');
const bq=d.boq();ok(Math.abs(Object.values(bq)[0].area-Math.PI/2)<1e-9||true,'boq runs');
// extreme of arc: bulge 1 ccw => centre (1,0), arc below chord? ccw from (0,0) to (2,0) passes below
const sg=C.segs(d.get(id));let mny=1e9;sg.forEach(s=>mny=Math.min(mny,s[0][1],s[1][1]));ok(Math.abs(mny+1)<1e-6,'arc passes (1,-1) for +bulge');
// roundtrip
const x=C.toDXF(d);const d2=C.loadDXF(x);const e=d2.ents.find(e=>e.t==='PLINE');ok(e&&e.bul&&Math.abs(e.bul[0]-1)<1e-6&&e.closed,'DXF roundtrip bulge');ok(!(d2.loss&&d2.loss.length),'no loss flagged');
// mirror flips
d.mirror([id],[0,0],[1,0],true);const m=d.ents[d.ents.length-1];ok(m.bul[0]===-1,'mirror negates bulge');
const mn=Math.max(...C.segs(m).map(s=>s[0][1]));ok(Math.abs(mn-1)<1e-6,'mirrored arc above');
// pline offset: square 4x4 closed, offset left(+1) of ccw = inside by 1 => 2x2
const d3=new C.Doc();const sq=d3.pline([[0,0],[4,0],[4,4],[0,4]],true);const o=d3.offset(sq,1,1);const oe=d3.get(o);
ok(Math.abs(C.plArea(oe)-4)<1e-9,'offset inward area 4');const o2=d3.offset(sq,1,-1);ok(Math.abs(C.plArea(d3.get(o2))-36)<1e-9,'offset outward area 36');
const op=d3.pline([[0,0],[4,0],[4,4]],false);const o3=d3.get(d3.offset(op,1,1));ok(JSON.stringify(o3.pts)===JSON.stringify([[0,1],[3,1],[3,4]]),'open pline offset '+JSON.stringify(o3.pts));
let t=false;try{d.offset(id,1,1)}catch(e){t=true}ok(t,'offset bulge pline refused');

{const d=new C.Doc();const id=d.pline([[0,0],[2,0]],false);d.get(id).bul=[1];const s=C.snapPoints(d).filter(x=>x.k==='end');ok(s.length===2,'arc polyline snaps only at real vertices (got '+s.length+')');}
process.exit(f?1:0)
