const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl34",PROF="/tmp/prof34_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21038","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21038/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 await E("APP.doc.layer('WALLS',1);APP.doc.cmd('LINE 0,0 10,0');APP.doc.cmd('LINE 0,4 10,4');APP.doc.layer('FREE',2);APP.doc.cmd('CIRCLE 5,2 1');APP.fit();1");
 await E("APP.showPanel('layers');1");await sleep(150);
 const rows=async()=>JSON.parse(await E("JSON.stringify(Array.from(document.querySelectorAll('#pop .frow')).map(r=>Array.from(r.querySelectorAll('button')).map(b=>b.textContent)))"));
 let R=await rows();ok("layer panel rows have lock and freeze buttons: "+JSON.stringify(R[1]),R[1].includes("Unlocked")&&R[1].includes("Thawed"));
 // WALLS is row index 1 (layer 0 first)
 const clickBtn=async(row,txt)=>E("(()=>{const r=document.querySelectorAll('#pop .frow')["+row+"];const b=Array.from(r.querySelectorAll('button')).find(b=>b.textContent==="+JSON.stringify(txt)+");b.click();return !!b})()");
 await clickBtn(1,"Unlocked");await sleep(100);
 ok("lock button locks WALLS",(await E("APP.doc.layers.WALLS.lock"))===true);
 R=await rows();ok("button now says Locked",R[1].includes("Locked"));
 const wid=await E("APP.doc.ents.find(e=>e.layer==='WALLS').id");
 await E("sel.clear();sel.add("+wid+");1");await E("ACT.erase();1");await sleep(80);
 ok("ERASE on a locked entity is refused with a message: "+await msg(),/Layer WALLS is locked/.test(await msg())&&(await E("APP.doc.ents.some(e=>e.id==="+wid+")")));
 await E("APP.closePop();APP.draw();1");await sleep(100);await shot("osacad_layer_lock.png");
 await E("setLang('ar');1");await E("sel.clear();sel.add("+wid+");1");await E("ACT.erase();1");await sleep(80);
 ok("Arabic refusal: "+await msg(),/مقفلة/.test(await msg()));
 await E("setLang('en');1");await E("APP.showPanel('layers');1");await clickBtn(1,"Locked");await sleep(80);
 ok("unlock works",(await E("!APP.doc.layers.WALLS.lock"))===true);
 await clickBtn(1,"Thawed");await sleep(80);ok("freeze hides WALLS",(await E("APP.doc.layers.WALLS.frz&&APP.doc.layers.WALLS.off"))===true);
 await E("sel.clear();sel.add("+wid+");1");
 await send("Browser.close").catch(()=>{});
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
