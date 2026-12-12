const R=require('./rebar.js');let f=0;const ok=(c,m)=>{if(!c)f++;console.log(c?'PASS':'FAIL',m)};const near=(a,b,t=1e-6)=>Math.abs(a-b)<t;
// 1. unit weight vs BS 4449:2005 Table 7 (primary source, cl 7.3.1 note 6: 0.00785 kg/mm2/m). Table values are rounded to 3 sig. figs.
const T={6:0.222,8:0.395,10:0.617,12:0.888,16:1.58,20:2.47,25:3.85,32:6.31,40:9.86,50:15.4};
for(const d in T){const w=R.unitW(+d),ref=0.00785*Math.PI/4*d*d;ok(near(w,ref,1e-9)&&Math.abs(w-T[d])/T[d]<0.006,'d='+d+' unit weight '+w.toFixed(4)+' vs BS 4449 Table 7 '+T[d])}
// 2. schedule: developed cut length only
let s=R.schedule([{mark:'B1',level:'GF',dia:12,count:10,cut:'3.0'},{mark:'S1',level:'L1',dia:8,count:20,cut:'1.52'}]);
ok(!s.errors.length&&near(s.rows[0].weight,30*R.unitW(12))&&near(s.totalWeight,30*R.unitW(12)+30.4*R.unitW(8)),'schedule weights = length x unit weight');
ok(s.byDia.length===2&&s.byLevel.length===2&&/BS 4449/.test(s.note)&&/4\.5%/.test(s.note),'by dia, by level, tolerance note present');
const bad=[[{mark:'A',dia:12,count:1,cutMode:'seg',segs:'1+1',bends:2,deduct:0.02},'leg-sum'],[{mark:'A',dia:12,count:1,cut:'1',bends:2},'leg-sum'],[{mark:'A',dia:12,count:1,segs:'0.3+0.5'},'leg-sum'],
 [{mark:'A',dia:12,count:1.5,cut:'1'},'whole number'],[{mark:'A',dia:12,count:0,cut:'1'},'whole number'],[{mark:'A',dia:12,count:-2,cut:'1'},'whole number'],[{mark:'A',dia:12,count:'abc',cut:'1'},'whole number'],
 [{mark:'A',dia:12,count:1,cut:0},'developed cut'],[{mark:'A',dia:12,count:1,cut:-1},'developed cut'],[{mark:'A',dia:12,count:1,cut:'NaN'},'developed cut'],[{mark:'A',dia:12,count:1,cut:'1e2'},'developed cut'],[{mark:'A',dia:12,count:1,cut:''},'developed cut'],[{mark:'A',dia:12,count:1,cut:101},'developed cut'],[{mark:'A',dia:12,count:1,cut:Infinity},'developed cut'],
 [{mark:'A',dia:0,count:1,cut:'1'},'diameter'],[{mark:'A',dia:'x',count:1,cut:'1'},'diameter'],[{mark:'A',dia:99,count:1,cut:'1'},'diameter'],[{mark:'',dia:12,count:1,cut:'1'},'mark is empty']];
bad.forEach(([r,w],i)=>{const x=R.schedule([r]);ok(x.errors.length>=1&&x.rows.length===0&&x.errors.some(e=>e.includes(w)),'invalid input refused #'+i+' ('+w+'): '+(x.errors[0]||'none').slice(0,70))});
s=R.schedule([{mark:'A1',dia:12,count:1,cut:'1'},{mark:' a1 ',dia:12,count:1,cut:'1'}]);ok(s.errors.some(e=>/duplicate/.test(e)),'duplicate mark (case/space-insensitive) identified');
s=R.schedule([{mark:'A',level:'GF',dia:'١٢',count:'٣',cut:'٢٫٥'}]);ok(!s.errors.length&&s.rows[0].dia===12&&s.rows[0].count===3&&s.rows[0].cut===2.5,'Arabic-Indic digits and decimal mark accepted');
s=R.schedule([{mark:'A',dia:13,count:1,cut:'1'}]);ok(s.warnings.some(w=>/not in the common list/.test(w))&&s.warnings.some(w=>/no level/.test(w)),'nonstandard dia and no level warned');
// 3. cutting: stock/kerf validation
s=R.schedule([{mark:'A',level:'GF',dia:12,count:5,cut:'5'},{mark:'B',level:'GF',dia:12,count:4,cut:'4'},{mark:'C',level:'GF',dia:12,count:3,cut:'3'}]);
let c=R.cutting(s.rows,12);ok(!c.errors.length&&c.byDia[0].bars===5&&near(c.byDia[0].waste,5*12-50),'12 m stock: 5 bars, offcut '+c.byDia[0].waste);
['',0,-1,'x','NaN',101,'1e1',12.0004].forEach(v=>ok(R.cutting(s.rows,v).errors.length===1&&R.cutting(s.rows,v).bins.length===0,'stock '+JSON.stringify(v)+' refused'));
[-0.01,'x',0.1,5,0.0005].forEach(v=>ok(R.cutting(s.rows,12,v).errors.length===1,'kerf '+JSON.stringify(v)+' refused'));
ok(R.cutting(s.rows,12,0,13).errors.length===1&&R.cutting(s.rows,12,0,-1).errors.length===1,'min offcut outside 0..stock refused');
c=R.cutting(s.rows,4.5);ok(c.errors.some(e=>/mark A/.test(e))&&c.errors.some(e=>/lap/.test(e))&&!c.bins.some(b=>b.pieces.some(p=>p.mark==='A')),'oversized pieces reported, never placed, no lap invented');
// 4. conservation fuzz with an INDEPENDENT recomputation (does not call module helpers)
let seed=12345;const rnd=()=>(seed=(seed*1103515245+12345)&0x7fffffff)/0x7fffffff;let cases=0,viol=0,pieces=0;
for(let t=0;t<400;t++){const n=1+Math.floor(rnd()*8),rows=[];for(let i=0;i<n;i++)rows.push({mark:'M'+i,level:'GF',dia:[8,10,12,16][Math.floor(rnd()*4)],count:1+Math.floor(rnd()*30),cut:(0.2+Math.floor(rnd()*1100)/100).toFixed(2)});
 const S=[6,9,12][Math.floor(rnd()*3)],K=[0,0.003,0.005][Math.floor(rnd()*3)],MO=rnd()<0.5?0.5:'';const sc=R.schedule(rows);if(sc.errors.length)continue;const cl=R.cutting(sc.rows,S,K,MO);cases++;
 // expected per dia from the raw input
 const exp={},big={};rows.forEach(r=>{const L=Number(r.cut);if(L+K>S+1e-9){big[r.mark]=1;return}(exp[r.dia]=exp[r.dia]||{n:0,len:0}).n+=r.count;exp[r.dia].len+=L*r.count});
 const got={};cl.bins.forEach(b=>{let used=0;b.pieces.forEach(p=>{used+=Number(p.len)+K;(got[b.dia]=got[b.dia]||{n:0,len:0}).n++;got[b.dia].len+=Number(p.len);pieces++});if(used>S+1e-9||b.left<-1e-9||Math.abs(S-used-b.left)>1e-9)viol++;});
 Object.keys(exp).forEach(d=>{if(!got[d]||got[d].n!==exp[d].n||Math.abs(got[d].len-exp[d].len)>1e-6)viol++});
 cl.byDia.forEach(a=>{const bs=cl.bins.filter(b=>b.dia===a.dia);const left=bs.reduce((x,b)=>x+b.left,0),pl=bs.reduce((x,b)=>x+b.pieces.reduce((y,p)=>y+Number(p.len),0),0),kk=bs.reduce((x,b)=>x+b.pieces.length*K,0);
  if(Math.abs(bs.length*S-(pl+kk+left))>1e-9||Math.abs(a.waste-(left+kk))>1e-9||Math.abs(a.pieces-bs.reduce((x,b)=>x+b.pieces.length,0))>0||isNaN(a.waste)||a.bars!==bs.length)viol++;if(a.reusable!=null&&Math.abs(a.reusable+a.scrap-a.waste)>1e-9)viol++});
 if(Object.keys(big).length!==cl.errors.length)viol++;}
ok(cases>300&&viol===0,'conservation fuzz: '+cases+' cases, '+pieces+' pieces placed, '+viol+' violations (counts, lengths, kerf per piece, stock = pieces+kerf+offcut, no overfill, no NaN)');
c=R.cutting(s.rows,12,0.003);ok(c.bins.every(b=>b.pieces.reduce((a,p)=>a+p.len+0.003,0)<=12+1e-9),'kerf counted for every piece incl. last');
c=R.cutting(s.rows,12);ok(c.byDia[0].reusable===null,'no offcut policy means no reusable claim');
c=R.cutting(s.rows,12,0,1);ok(c.byDia[0].reusable!==null&&/not a guaranteed minimum/.test(c.note),'heuristic note present');
// 5. CSV
const sc2=R.schedule([{mark:'=1+1',level:'GF',dia:12,count:1,cut:'1'}]);const csv=R.csvSchedule(sc2);ok(/'=1\+1/.test(csv)&&/Dia mm/.test(csv)&&/Developed cut length m/.test(csv)&&/Weight kg/.test(csv)&&/BS 4449/.test(csv),'CSV: injection guarded, units in headers, source note');
ok(/Reusable offcut m/.test(R.csvCutting(R.cutting(s.rows,12,0,1)))&&/not a guaranteed minimum/.test(R.csvCutting(c)),'cutting CSV units and heuristic note');
process.exit(f?1:0)
