const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl13",PROF="/tmp/prof13_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21002","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21002/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 await E('setLang("en")');
 const hts=async()=>JSON.parse(await E("JSON.stringify([...document.querySelectorAll('#bar button')].map(b=>Math.round(b.getBoundingClientRect().height)))"));
 await E('setLang("en");APP.view().s=20;APP.view().ox=100;APP.view().oy=600;setTool("AREAPTS");1');
 const W=(x,y)=>[100+x*20,600-y*20];const tp=async p=>{await E("APP.tap("+JSON.stringify(p)+");1");await sleep(40)};
 await tp(W(0,0));await tp(W(10,0));
 ok("two points give no result and say which point",/Point 2/.test(await msg()));
 await tp(W(10,10));await tp(W(0,10));await tp(W(0,0));
 let m=await msg();ok("square 10 x 10 closes on the first point: "+m,/Area 100 \| perimeter 40/.test(m));
 ok("tool stays on for the next shape",(await E("tool"))==="AREAPTS");
 await tp(W(0,0));await tp(W(8,0));await tp(W(0,6));await E("enterAction();1");
 m=await msg();ok("3-4-5 triangle by Enter: "+m,/Area 24 \| perimeter 24/.test(m));
 await tp(W(0,0));await tp(W(10,10));await tp(W(10,0));await tp(W(0,10));await E("enterAction();1");
 m=await msg();ok("self-crossing bow-tie is refused, not measured: "+m,!/Area 0|Area 50/.test(m)&&/invalid|cross|self/i.test(m));
 ok("nothing was drawn into the file",(await E("APP.doc.ents.length"))===0);
 await tp(W(0,0));await tp(W(4,0));await tp(W(4,3));await E("document.getElementById('fab_close').click();1");
 m=await msg();ok("Close button finishes: "+m,/Area 6 \| perimeter 12/.test(m));
 await E('setLang("ar")');/* 0.31.244: the Arabic naming pass (0.31.225) renamed this tool «مساحة بنقاط» to tell it apart from «مساحة» (AREA, the
   tool that measures a closed shape you tap). The test still expected the old word; the label is correct, so the
   expectation follows it and also checks that the two names are no longer the same. */
ok("Arabic label exists",(await E("t('AREAPTS')"))==="مساحة بنقاط" && (await E("t('AREA')"))==="مساحة");

 console.log(log.join("\n"));console.log(process.exitCode?"FAILED":"ALL PASS "+log.length);ch.kill();process.exit(process.exitCode||0);
})();
