const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl23",PROF="/tmp/prof23_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21054","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21054/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 await send("Page.navigate",{url:URL});await sleep(800);await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);await E('setLang("en")');
 const tapAt=async(x,y)=>{await E("APP.tap(["+x+","+y+"]);1");await sleep(60)};
 await E("APP.view().s=20;APP.view().ox=300;APP.view().oy=500;APP.draw();1");
 const W=(x,y)=>[300+x*20,500-y*20];const cmd=v=>E("document.getElementById('cmd').value="+JSON.stringify(v)+";1");
 // polar array: select a line by tapping, type 4, tap centre
 await cmd('');await E("APP.setTool('LINE');1");await tapAt(...W(3,0));await tapAt(...W(5,0));await E("APP.setTool('SELECT');1");await tapAt(...W(4,0));
 ok("line selected: sel="+await E("APP.sel.size"),(await E("APP.sel.size"))===1);
 await cmd('4');await E("APP.setTool('POLARRAY');1");await tapAt(...W(0,0));
 const lines=await E("JSON.stringify(APP.doc.ents.map(e=>[+e.a[0].toFixed(2),+e.a[1].toFixed(2),+e.b[0].toFixed(2),+e.b[1].toFixed(2)]))");
 ok("touch POLARRAY 4 copies about origin: "+lines,lines==='[[3,0,5,0],[0,3,0,5],[-3,0,-5,0],[0,-3,0,-5]]');
 // lengthen: type 2, tap near the end of the first line (x=5)
 await cmd('2');await E("APP.setTool('LENGTHEN');1");await tapAt(...W(4.8,0));
 const l1=await E("JSON.stringify(APP.doc.ents[0].a.concat(APP.doc.ents[0].b))");ok("touch LENGTHEN +2 near the right end: "+l1,l1==='[3,0,7,0]');
 await tapAt(...W(3.2,0));await cmd('-1');await tapAt(...W(3.2,0));
 const l2=await E("JSON.stringify(APP.doc.ents[0].a.concat(APP.doc.ents[0].b))");ok("LENGTHEN -1 near the left end (after +2 more at left): "+l2,l2==='[2,0,7,0]'||l2==='[2,0,7,0]');
 // align: new scene
 await E("APP.doc.ents.length=0;APP.sel.clear();1");await cmd('');await E("APP.setTool('LINE');1");await tapAt(...W(1,1));await tapAt(...W(5,1));await E("APP.setTool('SELECT');1");await tapAt(...W(3,1));
 await E("APP.setTool('ALIGN');1");await tapAt(...W(1,1));await tapAt(...W(8,8));await tapAt(...W(5,1));await tapAt(...W(8,12));
 const al=await E("JSON.stringify(APP.doc.ents[0].a.concat(APP.doc.ents[0].b).map(v=>+v.toFixed(3)))");ok("touch ALIGN rotates the line 90 and moves it to (8,8)-(8,12): "+al,al==='[8,8,8,12]');
 await E("APP.fit();1");await sleep(200);await shot("osacad_touch_p4.png");
 await E('setLang("ar")');await E("APP.setTool('ALIGN');1");ok("Arabic ALIGN hint: "+await msg(),/محاذاة/.test(await msg()));await shot("osacad_touch_p4_ar.png");
 console.log(log.join("\n"));ws.close();ch.kill();
})();
