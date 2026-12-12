const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl15",PROF="/tmp/prof15_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21091","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21091/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 const setv=async(id,v)=>{await E("(()=>{const i=document.getElementById('"+id+"');i.value="+JSON.stringify(v)+";i.dispatchEvent(new Event('input'));return 1})()")};
 const out=()=>E("document.getElementById('wq_out').textContent");
 await E("document.querySelector('#dock .dk[data-dk=\"measure\"]').click();1");await sleep(250);
 ok("Measure ribbon has Wall quantities",(await E("!!document.querySelector('#tray .tb[data-id=\"wallqty\"]')"))===true);
 await E("APP.ACT.wallqty();1");await sleep(150);ok("empty drawing says there are no lines",/No lines/.test(await out()));
 await E("document.getElementById('wq_close').click();1");
 await E("doc.cmd('LAYER WALLS');doc.cmd('LINE 0,0 10,0');doc.cmd('LINE 10,0 10,5');doc.cmd('LAYER OTHER');doc.cmd('LINE 0,0 0,100');1");
 await E("APP.ACT.wallqty();1");await sleep(150);
 const cbs=JSON.parse(await E("JSON.stringify([...document.querySelectorAll('#wqp input[type=checkbox]')].map(c=>c.dataset.layer))"));ok("layers with lines are listed: "+cbs,cbs.includes("WALLS")&&cbs.includes("OTHER"));
 ok("nothing is computed before the user picks layers, unit and height",/Tick the layers/.test(await out()));
 await E("document.querySelector('#wqp input[data-layer=WALLS]').click();1");await setv("wq_u","1");await setv("wq_h","3");
 let o=await out();ok("length 15, area 45 (no thickness): "+o,/Length 15 \| Area 45/.test(o)&&!/OTHER/.test(o)&&!/Volume/.test(o));
 await setv("wq_t","0.2");o=await out();ok("volume 9 with thickness 0.2: "+o,/Volume 9/.test(o)&&/Total: Length 15 \| Area 45 \| Volume 9/.test(o));
 await setv("wq_u","0.001");o=await out();ok("mm unit scales length to 0.015: "+o,/Length 0\.015/.test(o));
 await setv("wq_h","0");o=await out();ok("zero height is refused: "+o,/above zero/.test(o));
 await setv("wq_h","3");await setv("wq_u","");o=await out();ok("missing unit shows the hint, no guess",/Tick the layers/.test(o));
 await E("document.querySelector('#wqp input[data-layer=OTHER]').click();1");await setv("wq_u","1");o=await out();ok("ticking a second layer adds it: "+o,/Length 115/.test(o));
 await E('setLang("ar")');ok("Arabic label",(await E("t('wallqty')"))==="كميات الحوائط");


 console.log(log.join("\n"));console.log(process.exitCode?"FAILED":"ALL PASS "+log.length);ch.kill();process.exit(process.exitCode||0);
})();
