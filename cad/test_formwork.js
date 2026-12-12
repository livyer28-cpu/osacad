const F=require('./formwork.js');let f=0;const ok=(c,m)=>{if(!c)f++;console.log(c?'PASS':'FAIL',m)};const near=(a,b)=>Math.abs(a-b)<1e-9;
let s=F.schedule([{mark:'S1',level:'L1',type:'slab',area:'50'},{mark:'B1',level:'L1',type:'beam',count:4,length:5,width:0.3,side:0.4},{mark:'C1',level:'L1',type:'column',count:6,b:0.3,h:0.5,height:3},{mark:'W1',level:'GF',type:'wall',length:10,height:3,sides:2}]);
ok(!s.errors.length,'valid rows accepted');
ok(near(s.rows[1].area,4*5*(0.3+0.8)),'beam = n*L*(b+2*side) = 22');ok(near(s.rows[2].area,6*2*0.8*3),'column = n*2(b+h)*H = 28.8');ok(near(s.rows[3].area,60),'wall both faces = 60');
ok(near(s.total,50+22+28.8+60),'total 160.8');ok(near(s.byLevel.find(l=>l.level==='L1').area+s.byLevel.find(l=>l.level==='GF').area,s.total),'per-level sums equal total (conservation)');
const p=F.panels(s,1200,2400);ok(!p.errors.length&&p.rows.find(r=>r.level==='GF').panels===Math.ceil(60/2.88),'panels per level = ceil(area/panel area)');
ok(p.rows.reduce((a,r)=>a+r.panels*p.panelArea,0)>=s.total-1e-9,'panels cover at least the total area');
const bad=(rows,re,m)=>{const q=F.schedule(rows);ok(q.errors.some(e=>re.test(e)),m+': '+q.errors.join(';'))};
bad([{mark:'',type:'slab',area:1}],/mark is empty/,'empty mark');bad([{mark:'a',type:'slab',area:1},{mark:'A',type:'slab',area:1}],/duplicate/,'duplicate mark');
bad([{mark:'a',type:'slab',area:'-5'}],/area/,'negative area');bad([{mark:'a',type:'slab',area:'1e3'}],/area/,'exponent refused');bad([{mark:'a',type:'beam',count:1.5,length:1,width:1,side:0}],/whole number/,'decimal count');
bad([{mark:'a',type:'wall',length:1,height:1,sides:3}],/sides/,'sides 3');bad([{mark:'a',type:'roof'}],/member type/,'unknown type');bad([{mark:'a',type:'column',count:1,b:0,h:1,height:1}],/b \(m\)/,'zero dimension');
bad([{mark:'a',type:'slab',area:''}],/area/,'empty area');
ok(near(F.schedule([{mark:'a',type:'slab',area:'٥٠٫٥'}]).rows[0].area,50.5),'Arabic-Indic digits accepted');
ok(F.panels(s,0,2400).errors.length===1&&F.panels(s,'',2400).errors.length===1&&F.panels(s,1200,99999).errors.length===1,'bad panel sizes refused');
ok(!/prop|jack|load|capacity/i.test(JSON.stringify(s.rows))&&/not implemented/.test(s.note),'no prop/load values in output; note says structural checks not implemented');
const c=F.csv(F.schedule([{mark:'=1+1',type:'slab',area:2,level:'L1'}]),null);ok(/'=1\+1/.test(c),'CSV formula guard');
// independent fuzz: random valid rows, total equals sum of independently computed areas
let sd=5;const R=()=>(sd=(sd*1103515245+12345)&0x7fffffff)/0x7fffffff;let bad2=0;
for(let i=0;i<300;i++){const rows=[];let exp=0;for(let j=0;j<5;j++){const t=['slab','beam','column','wall'][Math.floor(R()*4)],q=()=>+(R()*9+0.1).toFixed(2),n=1+Math.floor(R()*9);
 if(t==='slab'){const a=q();rows.push({mark:'m'+j,level:'L'+(j%2),type:t,area:a});exp+=a}
 else if(t==='beam'){const L=q(),w=q(),sd2=q();rows.push({mark:'m'+j,level:'L'+(j%2),type:t,count:n,length:L,width:w,side:sd2});exp+=n*L*w+2*n*L*sd2}
 else if(t==='column'){const b=q(),h=q(),H=q();rows.push({mark:'m'+j,level:'L'+(j%2),type:t,count:n,b,h,height:H});exp+=n*(b*H*2+h*H*2)}
 else{const L=q(),H=q(),sdd=1+(j%2);rows.push({mark:'m'+j,level:'L'+(j%2),type:t,length:L,height:H,sides:sdd});exp+=L*H*sdd}}
 const x=F.schedule(rows);if(x.errors.length||Math.abs(x.total-exp)>1e-6)bad2++}
ok(bad2===0,'300 random schedules match independent sums');
ok(near(F.areaToM2(50,'m'),50)&&near(F.areaToM2(5e7,'mm'),50)&&near(F.areaToM2(5e5,'cm'),50),'m, cm and mm drawings of the same slab give the same m2');
ok(F.unitFactor('')===null&&F.unitFactor('ft')===null&&F.unitFactor(undefined)===null&&F.unitFactor('__proto__')===null&&F.unitFactor('toString')===null&&isNaN(F.areaToM2(5,'')),'unresolved or unknown units are refused, no default');
ok(/LOWER BOUND/.test(F.panels(s,1200,2400).note)&&/Not an order quantity/.test(F.panels(s,1200,2400).note),'panel note says lower bound, not an order quantity');
process.exit(f?1:0)
