const B=require('./engine.js');let f=0;const ok=(c,m)=>{if(!c){f++;console.log('FAIL',m)}else console.log('PASS',m)};
const P=Object.assign({},B.DEFAULT,{area:100,aspect:1,floors:1,free:{floors:[{rooms:[
 {name:'Hall',x:0,y:0,w:10,h:4,kind:'room'},{name:'Bed',x:0,y:4,w:5,h:6},{name:'Kitchen',x:5,y:4,w:5,h:6}]}]}});
const l=B.layout(P,0);
ok(l.free&&l.rooms.length==3,'free layout used');
ok(l.errs.length==0,'no errs '+l.errs.join('|'));
ok(l.doors.length==2,'two doors (Bed, Kitchen to Hall) got '+l.doors.length);
ok(l.doors.every(d=>d.to=='Hall'||d.name=='Hall'),'doors go to Hall');
ok(l.entrance&&l.entrance.name=='Hall','entrance on Hall');
ok(l.windows.length>=2,'windows on Bed/Kitchen');
const bed=l.rooms[1];ok(Math.abs(bed.net-((5-P.int_wall/2-P.ext_wall)*(6-P.int_wall/2-P.ext_wall)))<1e-6,'bed net area');
const P2=JSON.parse(JSON.stringify(P));P2.free.floors[0].rooms[2].x=4;
ok(B.layout(P2,0).errs.some(e=>/تداخل/.test(e)),'overlap error');
const P3=JSON.parse(JSON.stringify(P));P3.free.floors[0].rooms=[{name:'A',x:0,y:0,w:5,h:5},{name:'B',x:5.5,y:5.5,w:4,h:4}];
ok(B.layout(P3,0).errs.some(e=>/باب/.test(e)),'no-door error');
const P4=JSON.parse(JSON.stringify(P));P4.free.floors[0].rooms[1].x=8;P4.free.floors[0].rooms[1].w=5;
ok(B.layout(P4,0).errs.some(e=>/خارج/.test(e)),'outside error');
try{const g=B.generate(P);ok(g&&g.dxf!==undefined||g,'generate runs');}catch(e){ok(false,'generate threw '+e.message)}
{const q=B.quantities(P);const d=q.find(r=>/^Doors/.test(r[0]));ok(d&&d[1]==3,'door count 2+entrance = '+(d&&d[1]));
 const n=q.find(r=>/^Net room area/.test(r[0]));ok(n&&n[1]>0,'net area '+(n&&n[1]));}
ok(Math.abs(l.gap)<1e-6,'full coverage: gap 0');
{const rowOf=(pp,k)=>B.quantities(pp).find(r=>r[0].indexOf(k)===0);
 const d0=rowOf(P,'Slab steel');ok(d0&&/NOT COMPUTED/.test(d0[0])&&d0[1]==='-'&&/no default/.test(d0[0]),'steel: no ratio typed, not computed, no default value (default row: '+(d0&&d0[0].slice(0,60))+')');
 ok(B.DEFAULT.steel_ratio===0,'steel ratio default is 0 (not set), not an engineering value');
 // hand calc: 100 m2 footprint, 1 floor, slab thickness from the inputs: slab concrete = 100 x slab x (1 + 1) floors+1 slabs; ratio 100 kg/m3
 const sl=B.DEFAULT.slab, hand=Math.ceil(100*100*sl*2-1e-9);
 const s1=rowOf(Object.assign({},P,{steel_ratio:100}),'Slab steel');ok(s1&&s1[1]===hand&&/ASSUMED 100 kg\/m3, typed by you/.test(s1[0])&&/slabs only/.test(s1[0]),'steel: ratio 100 gives '+hand+' kg by hand (got '+(s1&&s1[1])+'), labelled ASSUMED, slabs only');
 const s2=rowOf(Object.assign({},P,{steel_ratio:200}),'Slab steel');ok(s2&&s2[1]===2*hand,'steel: doubling the ratio doubles the kg (got '+(s2&&s2[1])+')');
 for(const bad of [-5,501,NaN]){const sb=rowOf(Object.assign({},P,{steel_ratio:bad}),'Slab steel');ok(sb&&sb[1]==='-'&&/NOT COMPUTED/.test(sb[0]),'steel: out-of-range ratio '+bad+' is not computed');}}
{const P5=JSON.parse(JSON.stringify(P));P5.free.floors[0].rooms.pop();const g=B.layout(P5,0).gap;ok(Math.abs(g-30)<1e-6,'gap reported when the 30 m2 Kitchen is missing: '+g);
 const d=B.generate(P5);const txt=JSON.stringify(d).includes('UNASSIGNED AREA');ok(txt,'plan note names the unassigned area');}
{const q=B.quantities(P),row=k=>q.find(r=>r[0].indexOf(k)===0);
 // hand calc: partitions 8.2 + 6 = 14.2 m of wall plus 2 door widths of 0.9 = 16.0 m, both faces, x 3.2 m = 102.4 m2, minus 2 doors x 2 faces x 0.9 x 2.1 = 7.56 -> 94.84
 const iw=row('Internal wall area');ok(iw&&Math.abs(iw[1]-94.8)<0.06,'internal wall area both faces, door openings deducted once (got '+(iw&&iw[1])+', hand 94.8)');
 // external: 40 m x 3.2 = 128 minus 3 windows 1.2 x 1.2 (4.32) minus the entrance 0.9 x 2.1 (1.89) = 121.79
 const ew=row('External wall area');ok(ew&&Math.abs(ew[1]-121.8)<0.06,'external wall area minus windows and entrance (got '+(ew&&ew[1])+', hand 121.8)');}
{const q=B.quantities(P),row=k=>q.find(r=>r[0].indexOf(k)===0);
 // hand calc: external 121.79 + internal 94.84 / 2 = 169.21 m2 of one wall face; block face 0.40 x 0.20 = 0.08 m2; x 1.05 waste = 2220.8 -> 2221 pcs
 const wb=row('Wall blocks');ok(wb&&wb[1]===2221,'wall blocks count, one face per wall, hand 2221 (got '+(wb&&wb[1])+')');ok(wb&&/ASSUMED/.test(wb[0].slice(0,60)),'block row: ASSUMED is within the first 60 chars (sheet text may cut labels)');
 const ff=row('Floor finish area')[1],tl=row('Floor tiles');ok(tl&&tl[1]===Math.ceil(ff/0.36*1.10-1e-9),'floor tiles = area/0.36 x 1.10 (area '+ff+', got '+(tl&&tl[1])+')');
 const P6=Object.assign({},P,{blk_l:0.2,blk_h:0.1,blk_waste:0,til_a:0.3,til_b:0.6,til_waste:0}),q6=B.quantities(P6),b6=q6.find(r=>/^Wall blocks/.test(r[0])),t6=q6.find(r=>/^Floor tiles/.test(r[0]));
 ok(b6&&b6[1]===Math.ceil(169.21/0.02-1e-9)||b6&&Math.abs(b6[1]-8461)<=1,'user block size changes the count (got '+(b6&&b6[1])+', hand ~8461)');
 ok(t6&&t6[1]===Math.ceil(ff/0.18-1e-9),'user tile size changes the count (got '+(t6&&t6[1])+')');
 const P7=Object.assign({},P,{blk_l:0,til_a:-1}),q7=B.quantities(P7);ok(/NOT COMPUTED/.test(q7.find(r=>/^Wall blocks/.test(r[0]))[0])&&/NOT COMPUTED/.test(q7.find(r=>/^Floor tiles/.test(r[0]))[0]),'bad sizes: not computed, no number');
 const P8=Object.assign({},P,{finish_floor:'Vinyl'}),t8=B.quantities(P8).find(r=>/^Floor tiles/.test(r[0]));ok(t8&&t8[1]==='-'&&/not a tile/.test(t8[0]),'vinyl floor: tiles not counted');}
process.exit(f?1:0)
