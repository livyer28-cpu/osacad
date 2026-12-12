const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl33",PROF="/tmp/prof33_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21055","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21055/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 const V=async()=>JSON.parse(await E("JSON.stringify([view.s,view.ox,view.oy])"));
 await E("APP.doc.cmd('LINE 0,0 10,0');APP.doc.cmd('LINE 0,5 10,5');APP.doc.cmd('CIRCLE 5,2 1');APP.fit();1");
 const v0=await V();
 await typed("ZOOM W 0,0 5,5");const v1=await V();
 const rect=JSON.parse(await E("JSON.stringify((()=>{const r=cv.getBoundingClientRect();return [r.width,r.height]})())"));
 ok("ZOOM W scale fits the window: "+v1[0].toFixed(3),Math.abs(v1[0]-Math.min(rect[0]/5,rect[1]/5))<1e-6);
 const cw=JSON.parse(await E("JSON.stringify(S2W([cv.getBoundingClientRect().width/2,cv.getBoundingClientRect().height/2]))"));
 ok("ZOOM W centres on (2.5,2.5): "+cw.map(x=>x.toFixed(4)),Math.abs(cw[0]-2.5)<1e-6&&Math.abs(cw[1]-2.5)<1e-6);
 await typed("ZOOM 2");const v2=await V();ok("ZOOM 2 doubles the scale",Math.abs(v2[0]-2*v1[0])<1e-9);
 const cw2=JSON.parse(await E("JSON.stringify(S2W([cv.getBoundingClientRect().width/2,cv.getBoundingClientRect().height/2]))"));ok("ZOOM 2 keeps the centre",Math.abs(cw2[0]-2.5)<1e-6&&Math.abs(cw2[1]-2.5)<1e-6);
 await typed("ZOOM P");const v3=await V();ok("ZOOM P returns to the previous view",Math.abs(v3[0]-v1[0])<1e-9&&Math.abs(v3[1]-v1[1])<1e-6);
 await typed("ZOOM P");const v4=await V();ok("second ZOOM P returns to the first view",Math.abs(v4[0]-v0[0])<1e-9&&Math.abs(v4[1]-v0[1])<1e-6);
 await typed("ZOOM P");ok("ZOOM P with empty history says so: "+await msg(),/No previous view/.test(await msg()));
 await typed("ZOOM W 1,1 1,1");ok("degenerate window refused",/ZOOM: type/.test(await msg())&&Math.abs((await V())[0]-v0[0])<1e-9);
 await typed("Z E");ok("alias Z E fits",/ZOOM done/.test(await msg()));
 // SELECTSIMILAR with a selected entity and by id
 await E("APP.doc.layer('B',2);APP.doc.cmd('LINE 0,8 10,8');1");
 const firstLine=await E("APP.doc.ents.find(e=>e.t==='LINE').id");
 await typed("SELECTSIMILAR "+firstLine);ok("SELECTSIMILAR by id selects the 2 lines on its layer: "+await msg(),(await E("sel.size"))===2&&/2 selected/.test(await msg()));
 await E("sel.clear();sel.add("+firstLine+");1");await typed("SS");ok("alias SS uses the single selected entity",(await E("sel.size"))===2);
 await E("sel.clear();1");await typed("SS");ok("SS with nothing selected explains: "+await msg(),/select one entity/.test(await msg()));
 // PURGE
 await E("APP.doc.layer('GHOST',5);APP.doc.cur='0';1");
 await typed("PURGE");ok("PURGE reports removed layer: "+await msg(),/layers 1 \(GHOST\)/.test(await msg())&&(await E("!APP.doc.layers.GHOST")));
 await typed("PU");ok("alias PU second time: nothing unused: "+await msg(),/nothing unused/.test(await msg()));
 await E("setLang('ar');viewHist.length=0;1");await typed("ZOOM P");ok("Arabic message for empty history: "+await msg(),/مفيش عرض سابق/.test(await msg()));
 await send("Browser.close").catch(()=>{});
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
