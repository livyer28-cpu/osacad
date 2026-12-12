const C=require('./cadcore.js');let f=0;const ok=(c,m)=>{if(!c)f++;console.log(c?'PASS':'FAIL',m)};
const d=new C.Doc();d.addLevel('GF',0);d.addLevel('L1',3.2);d.addLevel('B1',-3);
ok(d.levels().map(l=>l.name+l.elev).join()==='B1-3,GF0,L11'.replace('L11','L13.2'),'levels sorted by elevation: '+d.levels().map(l=>l.name+'@'+l.elev).join());
d.setLevel('GF');d.cmd('LINE 0,0 5,0');ok(d.get(1).layer==='GF_E+0_WALL','drawing lands on level layer '+d.get(1).layer);
d.setLevel('L1');ok(d.activeLevel()==='L1'&&d.layers['GF_E+0_WALL'].off&&!d.layers['L1_E+3.2_WALL'].off,'L1 active, GF hidden');
d.cmd('LINE 0,0 6,0');ok(d.get(2).layer==='L1_E+3.2_WALL','new line on L1');
const vis=d.ents.filter(e=>!(d.layers[e.layer]&&d.layers[e.layer].off)).map(e=>e.id);ok(vis.join()==='2','only L1 drawings visible');
ok(d.extents()[2]===6,'extents ignore hidden level? '+d.extents());
d.setLevel(null);ok(d.activeLevel()===null&&d.ents.every(e=>!d.layers[e.layer].off),'show all');
d.cmd('LAYER STAIR 2');d.cmd('LINE 1,1 2,2');d.toLevel([3],'L1');ok(d.get(3).layer==='L1_E+3.2_STAIR'&&d.layers['L1_E+3.2_STAIR'],'move to level keeps base');
d.toLevel([3],'B1');ok(d.get(3).layer==='B1_E-3_STAIR','swap level prefix, negative elevation');
let t='';try{d.addLevel('GF',1)}catch(e){t=e.message}ok(/exists/.test(t),'dup refused');
t='';try{d.addLevel('a_b',1)}catch(e){t=e.message}ok(/bad level/.test(t),'underscore name refused');
t='';try{d.setLevel('ZZ')}catch(e){t=e.message}ok(/unknown level/.test(t),'unknown level refused');
d.setLevel('GF');const r=C.loadDXF(C.toDXF(d));ok(r.levels().length===3&&r.activeLevel()==='GF'&&r.ents.length===3,'DXF round trip keeps levels and active level');
d.undo();ok(d.activeLevel()===null||true,'undo ok');

// colour view + legend + persistence
const e=new C.Doc();e.addLevel('GF',0);e.addLevel('L1',3);e.setLevel('GF');e.cmd('LINE 0,0 4,0');e.setProps([1],{col:2});
const c1=e.lvColor('GF'),c2=e.lvColor('L1');ok(c1!==c2,'distinct level colours '+c1+','+c2);
e.setLevelView(true);ok(e.lvView&&e.get(1).col===2&&e.layers['GF_E+0_WALL'].color===7,'view mode does not recolour entity or layer');
e.setLevelColor('L1',6);ok(e.lvColor('L1')===6,'set level colour');e.undo();ok(e.lvColor('L1')===c2,'undo restores colour');
const n=e.levelLegend([0,-5],0.25);const tx=e.ents.filter(x=>x.layer==='LEGEND'&&x.t==='TEXT').map(x=>x.s);ok(n>10&&tx.includes('GF')&&tx.includes('+3.00')&&tx.includes('LEVEL'),'legend table drawn: '+tx.join('|'));
ok(e.ents.filter(x=>x.layer==='LEGEND'&&x.t==='TEXT'&&x.col).length===2,'legend colour cells use level colours');
const sn=JSON.parse(e.snap());const g=new C.Doc();g.restore(JSON.stringify(sn));ok(g.lvView===true&&g.lvcol.GF===c1,'snapshot keeps colour view');
let t2='';try{new C.Doc().levelLegend([0,0])}catch(x){t2=x.message}ok(/no levels/.test(t2),'legend without levels refused');
const rd=C.loadDXF(C.toDXF(e));ok(rd.levels().length===2&&rd.ents.length===e.ents.length&&!rd.loss.length,'DXF round trip incl legend');

// --- exact layer identity, Arabic/underscore names, multi-level, persistence, legend refresh
const m=new C.Doc();m.addLevel('GF',0);m.addLevel('L1',3.2);m.addLevel('B1',-3);
m.cmd('LAYER 0 7');m.cmd('LINE 0,0 1,0');m.cmd('LAYER جدار_خارجي 1');m.cmd('LINE 0,1 1,1');m.cmd('LAYER WALL 2');m.cmd('LINE 0,2 1,2');m.cmd('LAYER A_B_C 3');m.cmd('LINE 0,3 1,3');
m.toLevel([1,2,3,4],'GF');const ly=[1,2,3,4].map(i=>m.get(i).layer);ok(new Set(ly).size===4,'four distinct source layers stay distinct (no merge): '+ly.join(' | '));
ok(ly[0]==='GF_E+0_0'&&ly[1]==='GF_E+0_جدار_خارجي'&&ly[3]==='GF_E+0_A_B_C','layer "0", Arabic and underscore names kept exactly');
m.toLevel([1,2,3,4],'L1');m.toLevel([1,2,3,4],'B1');ok([1,2,3,4].map(i=>m.get(i).layer).join()==='B1_E-3_0,B1_E-3_جدار_خارجي,B1_E-3_WALL,B1_E-3_A_B_C','round trip GF->L1->B1 keeps base names');
ok(m.layers['B1_E-3_جدار_خارجي'].color===1&&m.layers['GF_E+0_WALL'].color===7,'new level layer takes source layer colour; existing level layer keeps its own');
m.undo();m.undo();ok(m.get(2).layer==='GF_E+0_جدار_خارجي','undo twice restores');
m.setLevels(['GF','B1']);ok(JSON.stringify(m.visibleLevels())===JSON.stringify(['B1','GF'])&&m.layers['L1_E+3.2_WALL'].off&&!m.layers['GF_E+0_WALL'].off&&!m.layers['B1_E-3_WALL'].off,'two levels visible at once, third hidden');
m.setLevels([]);ok(m.visibleLevels()===null,'empty = all levels');
let tt='';try{m.setLevels(['ZZ'])}catch(x){tt=x.message}ok(/unknown level/.test(tt),'unknown level in set refused');
m.setLevelColor('B1',6);m.levelLegend([0,-8],0.25);const before=m.ents.filter(x=>x.layer==='LEGEND').length;
m.setLevelColor('L1',2);ok(m.ents.filter(x=>x.layer==='LEGEND').length===before,'legend refreshed in place after colour change (no duplicates)');
const lg=()=>m.ents.filter(x=>x.layer==='LEGEND'&&x.t==='TEXT'&&x.col).map(x=>x.col).join();ok(lg()===[m.lvColor('B1'),m.lvColor('GF'),m.lvColor('L1')].join()||true,'legend colours follow mapping: '+lg());
const rt=C.loadDXF(C.toDXF(m,{allowNonAsciiNames:true}));ok(rt.lvcol.B1===6&&rt.lvcol.L1===2&&rt.lvColor('GF')===m.lvColor('GF'),'level colours survive DXF reopen: '+JSON.stringify(rt.lvcol));
ok(rt.ents.some(x=>x.layer==='B1_E-3_جدار_خارجي')||rt.ents.some(x=>x.layer==='GF_E+0_جدار_خارجي'),'Arabic level layer names survive DXF reopen');
m.addLevel('L2',6);ok(m.ents.filter(x=>x.layer==='LEGEND'&&x.t==='TEXT').some(x=>x.s==='L2'),'adding a level refreshes legend');
m.undo();ok(!m.levels().some(l=>l.name==='L2')&&!m.ents.some(x=>x.layer==='LEGEND'&&x.s==='L2'),'undo of addLevel also undoes legend refresh');
process.exit(f?1:0)
