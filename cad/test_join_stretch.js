const C=require('./cadcore.js');let f=0;const ok=(c,m)=>{if(!c){f++;console.log('FAIL',m)}else console.log('PASS',m)};const near=(a,b,t=1e-6)=>Math.abs(a-b)<t;
let d=new C.Doc();let id=d.pline([[0,0],[4,0],[4,2],[0,2]],true);d.get(id).bul=[0,1,0,1];const A0=C.plArea(d.get(id)),L0=C.plLength(d.get(id));
const ex=d.explode(id);ok(ex.length===4&&d.ents.filter(e=>e.t==='LINE').length===2&&d.ents.filter(e=>e.t==='ARC').length===2,'explode stadium polyline: 2 lines + 2 arcs');
const arcs=d.ents.filter(e=>e.t==='ARC');ok(arcs.every(a=>near(a.r,1))&&arcs.some(a=>near(a.c[0],4)&&near(a.c[1],1))&&arcs.some(a=>near(a.c[0],0)&&near(a.c[1],1)),'arc centres (4,1) and (0,1), r=1');
const right=arcs.find(a=>near(a.c[0],4));ok(near(right.a0,270)&&near(right.a1,90),'right arc runs 270 to 90 ccw: '+right.a0+','+right.a1);
const bq=d.boq();const tot=bq.reduce((s,r)=>s+(r.length||0)+(r.arcLength||0),0);ok(near(tot,L0,1e-6),'exploded length equals polyline length '+tot+' vs '+L0);
d.undo();ok(d.ents.length===1&&d.ents[0].t==='PLINE','undo restores polyline');
// join
d=new C.Doc();d.cmd('LINE 0,0 2,0');d.cmd('LINE 4,0 2,0');d.cmd('LINE 4,0 4,3');const j=d.join([1,2,3]);const p=d.get(j);ok(d.ents.length===1&&p.t==='PLINE'&&p.pts.length===4&&!p.closed&&near(C.plLength(p),7),'join 3 lines (mixed direction) into one open polyline len 7');
d.cmd('LINE 4,3 0,0');const j2=d.join([j,d.ents[d.ents.length-1].id]);ok(d.get(j2).closed===true&&d.get(j2).pts.length===4,'closing line makes it closed: '+d.get(j2).pts.length);
let t='';try{const z=new C.Doc();z.cmd('LINE 0,0 1,0');z.cmd('LINE 5,5 6,5');z.join([1,2])}catch(e){t=e.message}ok(/connected/.test(t),'disconnected refused: '+t);
t='';try{const z=new C.Doc();z.cmd('LINE 0,0 1,0');z.cmd('CIRCLE 0,0 1');z.join([1,2])}catch(e){t=e.message}ok(/LINEs and straight/.test(t),'non-line refused');
t='';try{const z=new C.Doc();z.cmd('LINE 0,0 1,0');z.cmd('LAYER B 1');z.cmd('LINE 1,0 2,0');z.join([1,2])}catch(e){t=e.message}ok(/same layer/.test(t),'different layers refused');
// stretch
d=new C.Doc();d.cmd('LINE 0,0 4,0');d.cmd('LINE 4,0 4,3');d.cmd('LINE 4,3 0,3');d.cmd('LINE 0,3 0,0');d.cmd('CIRCLE 2,1.5 0.5');
const n=d.stretch([3,-1],[5,4],2,0);ok(n===3&&near(d.get(1).b[0],6)&&near(d.get(1).a[0],0)&&near(d.get(2).a[0],6)&&near(d.get(2).b[0],6)&&near(d.get(3).a[0],6)&&near(d.get(3).b[0],0)&&d.get(5).c[0]===2,'stretch right edge by +2: 3 lines changed, circle untouched: '+n);
t='';try{d.stretch([50,50],[60,60],1,1)}catch(e){t=e.message}ok(/nothing/.test(t),'empty window refused');
d.undo();ok(near(d.get(1).b[0],4),'undo restores');
const q=new C.Doc();q.pline([[0,0],[4,0],[4,3]],false);q.stretch([3,-1],[5,4],1,1);ok(near(q.ents[0].pts[1][0],5)&&near(q.ents[0].pts[2][1],4)&&near(q.ents[0].pts[0][0],0),'polyline vertices inside window move');
const dd=C.loadDXF(C.toDXF(d));ok(dd.ents.length===5&&!dd.loss.length,'DXF round trip');
process.exit(f?1:0);
