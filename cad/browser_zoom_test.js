const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl10",PROF="/tmp/prof10_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21095","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21095/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 await E('setLang("en")');await E("window.confirm=()=>true;1");
 await E("APP.ACT.wizard()");await sleep(150);await E("document.getElementById('w_gen').click()");await sleep(500);
 await send("Emulation.setDeviceMetricsOverride",{width:900,height:900,deviceScaleFactor:1.5,mobile:false});await sleep(300);
 for(const i of [6,7]){
  const r=JSON.parse(await E(`(()=>{APP.showPanel('sheets');[...document.querySelectorAll('#pop button')][${i}].click();const sh=JSON.parse(localStorage.getItem('bldgen_cad')).sh[${i}];
   const T=APP.doc.ents.filter(e=>e.t==='TEXT'&&e.p[0]>=sh.box[0]&&e.p[0]<=sh.box[2]&&e.p[1]>=sh.box[1]&&e.p[1]<=sh.box[3]);
   const mh=Math.min(...T.map(e=>e.h));const t0=T.filter(e=>e.h===mh).sort((a,b)=>a.p[1]-b.p[1]||a.p[0]-b.p[0])[Math.floor(T.filter(e=>e.h===mh).length/2)];
   const need=12/mh; const rc=document.getElementById('cv')?document.getElementById('cv').getBoundingClientRect():{width:900,height:900};
   const v=APP.view();const before=mh*v.s;
   const w=rc.width/need,h=rc.height/need;const b=[t0.p[0]-w/2,t0.p[1]-h/2,t0.p[0]+w/2,t0.p[1]+h/2];
   window.zoomBox(b);const v2=APP.view();return JSON.stringify({n:T.length,mh,before:+before.toFixed(2),after:+(mh*v2.s).toFixed(2),sample:t0.s,sheet:sh.title.slice(0,25)})})()`));
  console.log("sheet",i,JSON.stringify(r));ok("sheet "+i+" smallest text is >=10px after zoom",r.after>=10);
  await sleep(300);await shot("osacad_zoom_"+i+".png");}
 console.log(log.join("\n"));ws.close();ch.kill();
})();
