const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl8",PROF="/tmp/prof8_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21008","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21008/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:DL});
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.navigate",{url:URL});await sleep(1000);
 const E=async x=>ev(x);const msg=()=>E("document.getElementById('msg').textContent");
 await send("Page.navigate",{url:URL});await sleep(800);await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);
 await E('setLang("en")');await E("window.confirm=()=>true;1");await E("__lz('engine');__lz('trades');1");
 await E("APP.ACT.wizard()");await sleep(150);await E("document.getElementById('w_gen').click()");await sleep(500);
 await send("Emulation.setDeviceMetricsOverride",{width:900,height:900,deviceScaleFactor:1.5,mobile:false});await sleep(300);
 for(const i of [1,6,7]){await E("(()=>{window.__s=null;APP.showPanel('sheets');[...document.querySelectorAll('#pop button')]["+i+"].click()})()");await sleep(200);await shot("osacad_clip_"+i+".png");}
 const res=await E(`(()=>{const c=document.createElement('canvas').getContext('2d');c.font='100px sans-serif';const out=[];const S=window.__S||null;return JSON.stringify({n:APP.doc.ents.filter(e=>e.t==='TEXT').length})})()`);console.log(res);
 const bad=JSON.parse(await E(`(()=>{const c=document.createElement('canvas').getContext('2d');c.font='100px sans-serif';const sh=JSON.parse(localStorage.getItem('bldgen_cad')).sh;const bad=[];
  APP.doc.ents.filter(e=>e.t==='TEXT').forEach(e=>{const w=c.measureText(e.s).width/100*e.h,a=(e.rot||0)*Math.PI/180;const pts=[[0,0],[w,0],[w,e.h],[0,e.h]].map(([x,y])=>[e.p[0]+x*Math.cos(a)-y*Math.sin(a),e.p[1]+x*Math.sin(a)+y*Math.cos(a)]);
   const xs=pts.map(p=>p[0]),ys=pts.map(p=>p[1]);const b=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
   const home=sh.find(s=>e.p[0]>=s.box[0]&&e.p[0]<=s.box[2]&&e.p[1]>=s.box[1]&&e.p[1]<=s.box[3]);
   if(!home||b[0]<home.box[0]-1e-6||b[2]>home.box[2]+1e-6||b[1]<home.box[1]-1e-6||b[3]>home.box[3]+1e-6)bad.push({s:e.s.slice(0,40),sheet:home&&home.title.slice(0,20),over:home?+(Math.max(b[2]-home.box[2],home.box[0]-b[0],0)).toFixed(2):null});});return JSON.stringify(bad)})()`));
 console.log("measured-text overflow count",bad.length,JSON.stringify(bad.slice(0,12)));
 const sweep=JSON.parse(await E(`(()=>{const c=document.createElement('canvas').getContext('2d');c.font='100px sans-serif';const res=[];
  const types=["Residential villa","Apartment block","Office","Clinic","Shop / commercial"];
  for(const type of types)for(const floors of [1,2,4,6])for(const area of [60,150,400,900]){for(const rooms of [3,6,12]){const p=Object.assign({},BLDGEN.DEFAULT,{type,floors,area,rooms,heights:floors>1?[3.6,3.2,3.0]:[3.2]});
   let r;try{r=CAD.projectDoc(BLDGEN,p)}catch(e){res.push({p:[type,floors,area,rooms],err:String(e.message).slice(0,60)});continue}
   if(r.errors){res.push({p:[type,floors,area,rooms],skip:1});continue}
   let over=0;r.doc.ents.filter(e=>e.t==='TEXT').forEach(e=>{const w=c.measureText(e.s).width/100*e.h,a=(e.rot||0)*Math.PI/180;const pts=[[0,0],[w,0],[w,e.h],[0,e.h]].map(([x,y])=>[e.p[0]+x*Math.cos(a)-y*Math.sin(a),e.p[1]+x*Math.sin(a)+y*Math.cos(a)]);const xs=pts.map(q=>q[0]),ys=pts.map(q=>q[1]);const b=[Math.min(...xs),Math.min(...ys),Math.max(...xs),Math.max(...ys)];
    const home=r.sheets.find(s=>e.p[0]>=s.box[0]&&e.p[0]<=s.box[2]&&e.p[1]>=s.box[1]&&e.p[1]<=s.box[3]);if(!home||b[0]<home.box[0]-1e-6||b[2]>home.box[2]+1e-6||b[1]<home.box[1]-1e-6||b[3]>home.box[3]+1e-6)over++;});
   res.push({p:[type,floors,area,rooms],over,n:r.doc.ents.length});}}
  return JSON.stringify(res)})()`));
 const tot=sweep.length,skipped=sweep.filter(x=>x.skip).length,errs=sweep.filter(x=>x.err),ov=sweep.filter(x=>x.over>0);
 console.log("sweep",tot,"skipped(invalid)",skipped,"errors",errs.length,"with measured overflow",ov.length,JSON.stringify(ov.slice(0,8)),JSON.stringify(errs.slice(0,3)));
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});await sleep(300);await E("window.dispatchEvent(new Event('resize'));APP.fit()");await sleep(300);await shot("osacad_clip_all_412.png");
 for(const i of [1,6,7]){await E("(()=>{APP.showPanel('sheets');[...document.querySelectorAll('#pop button')]["+i+"].click()})()");await sleep(200);await shot("osacad_clip412_"+i+".png");}
 if(bad.length||ov.length||errs.length)process.exitCode=1;console.log("done");ws.close();ch.kill();
})();
