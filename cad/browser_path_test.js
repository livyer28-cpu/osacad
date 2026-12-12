const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl35",PROF="/tmp/prof35_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21056","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21056/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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



 const typed=async v=>{await E("document.getElementById('cmd').value="+JSON.stringify(v)+";runCmd();1");await sleep(60)};
 // PAN: typed
 const v0=JSON.parse(await E("JSON.stringify([view.s,view.ox,view.oy])"));
 await typed("PAN 3,2");const v1=JSON.parse(await E("JSON.stringify([view.s,view.ox,view.oy])"));
 ok("PAN 3,2 moves the view so drawing point (3,2) reaches the old origin: ox "+v0[1]+" -> "+v1[1]+", oy "+v0[2]+" -> "+v1[2],v1[0]===v0[0]&&Math.abs(v1[1]-(v0[1]-60))<1e-9&&Math.abs(v1[2]-(v0[2]+40))<1e-9);
 await typed("ZOOM P");const v2=JSON.parse(await E("JSON.stringify([view.s,view.ox,view.oy])"));ok("ZOOM P undoes the PAN",Math.abs(v2[1]-v0[1])<1e-9&&Math.abs(v2[2]-v0[2])<1e-9);
 await typed("PAN abc");ok("bad PAN refused: "+await msg(),/PAN: type PAN dx,dy/.test(await msg()));
 await typed("P 0,0");ok("alias P works",/ZOOM done|done/.test(await msg()));
 // PATHARRAY by touch
 await E("APP.doc.cmd('LINE 0,0 0,1');APP.doc.cmd('LINE 0,0 12,0');APP.draw();1");
 await E("sel.clear();sel.add("+await E("APP.doc.ents[0].id")+");document.getElementById('cmd').value='4';APP.setTool('PATHARRAY');1");
 await tapAt(...W(10,5)); ok("tap on empty space: asks for a path: "+await msg(),/Tap a line, arc, circle or polyline as the path/.test(await msg())&&(await E("APP.doc.ents.length"))===2);
 await tapAt(...W(6,0));
 const xs=JSON.parse(await E("JSON.stringify(APP.doc.ents.filter(e=>e.t==='LINE'&&e.a[0]===e.b[0]).map(e=>e.a[0]).sort((a,b)=>a-b))"));
 ok("touch path array, count 4 along the 12-unit line: ticks at x="+xs,xs.join()==="0,4,8,12"&&/3 copies/.test(await msg()));
 await E("APP.fit();1");await sleep(150);await shot("osacad_patharray.png");
 await E("APP.doc.undo();APP.draw();1");ok("undo removes the 3 copies",(await E("APP.doc.ents.length"))===2);
 // typed alias and Arabic hint
 await E("setLang('ar');1");const hint=await E("t('hint_PATHARRAY')");ok("Arabic hint present",/مصفوفة على مسار/.test(hint));
 await send("Browser.close").catch(()=>{});
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
