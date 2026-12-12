const T=require("./trades.js");let fail=0;const ok=(n,c)=>{console.log((c?"PASS ":"FAIL ")+n);if(!c)fail++};const cat={timber:[],board:[]};
const g=(R,k)=>(R.derived.find(d=>d.k===k)||{}).v,near=(a,b,e=1e-9)=>Math.abs(a-b)<e;
// Footing: 2 x 1500 x 1200 x 400
const F={mark:"F1",count:"2",L:"1500",B:"1200",D:"400"};
const f=T.derive("footing",F,cat);
ok("footing concrete 2 x 1.5 x 1.2 x 0.4 = 1.44",g(f,"concrete")===1.44);
ok("footing side form 2 x 2(1.5+1.2) x 0.4 = 4.32",g(f,"formArea")===4.32&&near(f.formArea,4.32));
const fb=T.derive("footing",Object.assign({},F,{blindT:"50",blindP:"100"}),cat);
ok("blinding 2 x 1.7 x 1.4 x 0.05 = 0.238",g(fb,"blinding")===0.238);
ok("blinding thickness without projection blocked",T.derive("footing",Object.assign({},F,{blindT:"50"}),cat).concrete===null);
ok("excavation and steel listed as not computed",f.blocked.some(b=>/excavation/.test(b.out)));
ok("missing D, zero, negative, decimal count refused",["D","L","B"].every(k=>{const x=Object.assign({},F);x[k]="";return T.derive("footing",x,cat).concrete===null})&&T.derive("footing",Object.assign({},F,{D:"-1"}),cat).concrete===null&&T.derive("footing",Object.assign({},F,{count:"1.5"}),cat).concrete===null);
// Stair: 1 flight, b 1000, 10 risers, rise 150, going 250, 9 goings, waist 150
const S={mark:"ST1",count:"1",b:"1000",n:"10",r:"150",g:"250",m:"9",t:"150"};
const s=T.derive("stair",S,cat),sl=9*Math.sqrt(150*150+250*250);
const prof=9*0.5*150*250+150*sl; // mm2 per metre-width
ok("stair concrete = b x (goings r g/2 + t x slope length)",near(s.concrete,1000*prof/1e9)&&g(s,"concrete")===r3(1000*prof/1e9));
ok("stair concrete 0.562 hand value (9 goings, not 10 risers)",g(s,"concrete")===0.562);
ok("slope length shown "+(sl/1000).toFixed(3)+" m",near(g(s,"slopeLength"),Math.round(sl)/1000,1e-3));
const form=(1000*sl+2*prof+10*150*1000)/1e6;
ok("form area soffit + 2 sides + risers",near(s.formArea,form));
ok("landing 1000x1200x150 adds 0.18",near(T.derive("stair",Object.assign({},S,{lL:"1000",lW:"1200",lT:"150"}),cat).concrete-s.concrete,0.18));
ok("partial landing blocked",T.derive("stair",Object.assign({},S,{lL:"1000"}),cat).concrete===null);
ok("flights multiply: count 3",near(T.derive("stair",Object.assign({},S,{count:"3"}),cat).concrete,3*s.concrete));
ok("goings missing is NOT assumed",T.derive("stair",Object.assign({},S,{m:""}),cat).concrete===null);
ok("zero rise refused",T.derive("stair",Object.assign({},S,{r:"0"}),cat).concrete===null);
ok("boards, props, steel not computed",s.boardPieces===null&&s.blocked.some(b=>/boards/.test(b.out)));
const sm=T.summary([s,f]);ok("summary adds both",near(sm.totalConcrete,s.concrete+1.44));
function r3(x){return Math.round(x*1000)/1000}
process.exit(fail?1:0);
// RC10 polish
const fx=T.derive("footing",Object.assign({},F,{exW:"300",exD:"1500"}),cat);
ok("footing excavation 2 x 2.1 x 1.8 x 1.5 = 11.34 m3",g(fx,"excavation")===11.34&&g(fx,"concrete")===1.44);
ok("excavation computed: only steel and boards remain blocked",fx.blocked.some(b=>b.out==="steel, boards")&&!fx.blocked.some(b=>/excavation/.test(b.out)));
ok("working space 0 typed is allowed",g(T.derive("footing",Object.assign({},F,{exW:"0",exD:"1500"}),cat),"excavation")===r3(2*1.5*1.2*1.5));
ok("only depth typed: excavation blocked, concrete kept",(()=>{const x=T.derive("footing",Object.assign({},F,{exD:"1500"}),cat);return g(x,"excavation")===undefined&&g(x,"concrete")===1.44&&x.blocked.some(b=>b.out==="excavation")})());
ok("only working space typed: excavation blocked",g(T.derive("footing",Object.assign({},F,{exW:"300"}),cat),"excavation")===undefined);
ok("negative working space refused",g(T.derive("footing",Object.assign({},F,{exW:"-300",exD:"1500"}),cat),"excavation")===undefined);
ok("no excavation inputs: still not computed",f.blocked.some(b=>/excavation/.test(b.out))&&g(f,"excavation")===undefined);
ok("stair total rise 1.5 m and run 2.25 m",g(s,"totalRise")===1.5&&g(s,"totalRun")===2.25);
ok("goings = risers - 1: no mismatch warning",s.warnings.length===0);
const sm2=T.derive("stair",Object.assign({},S,{m:"10"}),cat);
ok("goings 10 with 10 risers: warning, numbers used as typed",sm2.warnings.some(w=>/^goings-mismatch 10 10$/.test(w))&&sm2.concrete!==null);
const bi=T.derive("footing",Object.assign({},F,{exW:"300",exD:"1500",blindT:"50",blindP:"400"}),cat);
ok("blinding projection 400 > working space 300: warning token",bi.warnings.some(w=>w==="blinding-over-space 400 300"));
ok("projection 100 <= working space 300: no warning",fx.warnings.length===0&&T.derive("footing",Object.assign({},F,{exW:"300",exD:"1500",blindT:"50",blindP:"100"}),cat).warnings.length===0);
const sum=T.summary([fx,s]);
ok("summary: total excavation 11.34 and concrete 1.44 + 0.562",sum.totalExcavation===11.34&&Math.abs(sum.totalConcrete-(1.44+0.562340))<1e-3);
ok("summary csv lists excavation only when present",/Excavation m3,11.34/.test(T.summaryCsv(sum,[]))&&!/Excavation m3/.test(T.summaryCsv(T.summary([s]),[])));
