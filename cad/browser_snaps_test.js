const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl31",PROF="/tmp/prof31_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21076","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21076/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:DL});
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 const E=async x=>ev(x);const msg=()=>E("document.getElementById('msg').textContent");
 await send("Page.navigate",{url:URL});await sleep(800);await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);
 await E('setLang("en")');
 await send("Page.navigate",{url:URL});await sleep(800);await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);await E('setLang("en")');
 const tapAt=async(x,y)=>{await E("APP.tap(["+x+","+y+"]);1");await sleep(60)};
 await E("APP.view().s=20;APP.view().ox=100;APP.view().oy=600;APP.draw();1");
 const W=(x,y)=>[100+x*20,600-y*20];

 const pos=async()=>JSON.parse(await E("JSON.stringify(APP.doc.ents.map(e=>e.t==='LINE'?[e.a,e.b]:e.t))"));
 const lastLine=async()=>JSON.parse(await E("JSON.stringify((()=>{const l=APP.doc.ents.filter(e=>e.t==='LINE');const e=l[l.length-1];return [e.a,e.b]})())"));
 const near=(p,x,y,tol=1e-6)=>Math.abs(p[0]-x)<tol&&Math.abs(p[1]-y)<tol;
 // defaults: only end/mid/cen/int are on; the rest are opt-in
 ok("default running snaps are end,mid,cen,int",(await E("Array.from(snapTypes).sort().join()"))==="cen,end,int,mid");
 await E("APP.doc.cmd('CIRCLE 10,10 4');APP.draw();1");
 await E("snapTypes.add('qua');snapTypes.add('tan');snapTypes.add('per');snapTypes.add('nea');1");
 // quadrant: tap 10 px from (14,10) -> snaps exactly
 await E("APP.setTool('LINE');1");await tapAt(...W(2,10));await tapAt(100+14*20+8,600-10*20+6);
 let l=await lastLine();ok("touch within 14px of quadrant (14,10) snaps exactly: "+JSON.stringify(l[1]),near(l[1],14,10));
 // tangent from (2,10)... tap near true tangent point
 const tx=10+16/8, ty=10+Math.sqrt(16-(16/8)**2*0)*0; // placeholder replaced below
 const D=8,r=4,ba=Math.acos(r/D),px=10+r*Math.cos(Math.PI+ba)*-1;
 const tp=[10+r*Math.cos(Math.PI-ba),10+r*Math.sin(Math.PI-ba)]; // base (2,10): direction to centre is angle 0, from centre to base is PI
 await E("APP.setTool('LINE');1");await tapAt(...W(2,10));
 const cand=[[tp[0],tp[1]],[tp[0],20-tp[1]]];
 await tapAt(100+cand[0][0]*20+5,600-cand[0][1]*20-5);
 l=await lastLine();ok("tangent from (2,10) lands on circle at tangent point "+JSON.stringify(l[1]),Math.abs(Math.hypot(l[1][0]-10,l[1][1]-10)-4)<1e-9&&Math.abs((l[1][0]-10)*(l[1][0]-2)+(l[1][1]-10)*(l[1][1]-10))<1e-6);
 // 15+ px away does not snap
 await E("APP.setTool('LINE');1");await tapAt(...W(2,16));const before=await E("APP.doc.ents.length");await tapAt(100+14*20+20,600-10*20);
 l=await lastLine();ok("touch 20px from quadrant does NOT snap to it (tap point kept): "+JSON.stringify(l[1]),!near(l[1],14,10,1e-3));
 // ortho
 await E("ACT.ortho();1");await E("APP.setTool('LINE');1");await tapAt(...W(20,2));await tapAt(...W(26,2.9));
 l=await lastLine();ok("ORTHO keeps line horizontal: "+JSON.stringify(l),Math.abs(l[0][1]-l[1][1])<1e-9);
 await E("ACT.polar();1");await E("APP.setTool('LINE');1");await tapAt(...W(20,5));await tapAt(...W(26,10.5));
 l=await lastLine();ok("POLAR 45 snaps to 45 deg: "+JSON.stringify(l),Math.abs((l[1][0]-l[0][0])-(l[1][1]-l[0][1]))<1e-9);
 ok("ortho and polar are exclusive",(await E("orthoOn"))===false&&(await E("polarOn"))===true);
 await E("APP.fit();1");await sleep(200);await shot("osacad_touch_snaps.png");
 await send("Browser.close").catch(()=>{});
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
