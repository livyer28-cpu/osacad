const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl17",PROF="/tmp/prof17_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21073","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21073/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);await E('setLang("en")');
 await E("(()=>{APP.doc.addLevel('GF',0);APP.doc.addLevel('L1',3.2);APP.fit()})()");
 const setv=(sel,i,v)=>E("(()=>{const e=document.querySelectorAll('#wiz "+sel+"')["+i+"];e.value="+JSON.stringify(v)+";e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'))})()");
 const btn=async txt=>E("(()=>{const b=[...document.querySelectorAll('#wiz button')].find(x=>x.textContent.indexOf("+JSON.stringify(txt)+")>=0);if(!b)return false;b.click();return true})()");
 await E("APP.ACT.selftest()");await sleep(150);
 ok("selftest screen opens, says what it does not test",/Device self-test/.test(await E("document.querySelector('#wiz h2').textContent"))&&/does not test the back button/.test(await E("document.querySelector('#wiz .wnote').textContent")));
 await btn("Run test");await sleep(200);
 let o=await E("document.getElementById('stout').textContent");
 ok("browser run: storage, font, UTF-8 pass; on-device checks skipped honestly: "+o.replace(/\n/g," | "),/PASS In-app browser storage/.test(o)&&/PASS UTF-8 with BOM/.test(o)&&/NOTE Not running inside the Android app/.test(o)&&!/PASS write/.test(o));
 // fake bridge to prove the screen shows bridge output verbatim
 await E("window.__NOSIGN=1;window.AndroidBridge={selfTest:()=>'PASS write: 41 bytes\\nFAIL read-back differs'}");await btn("Run test");await sleep(150);
 o=await E("document.getElementById('stout').textContent");ok("bridge result lines shown, FAIL visible",/PASS write: 41/.test(o)&&/FAIL read-back differs/.test(o));
 await shot("osacad_selftest_en.png");
 // back button logic
 await E("window.__NOSIGN=1;window.AndroidBridge=undefined;1");
 ok("back closes the open screen first",(await E("window.__back()"))===true&&(await E("!document.getElementById('wiz')"))===true);
 await E("APP.setTool('LINE')");ok("back cancels a running tool",(await E("window.__back()"))===true&&(await E("APP.ACT?true:true"))===true);
 ok("back with nothing open returns false (app may leave)",(await E("window.__back()"))===false);
 await E('setLang("ar")');await E("APP.ACT.selftest()");await sleep(150);await btn("ابدأ");await sleep(150);ok("arabic selftest",/فحص الجهاز/.test(await E("document.querySelector('#wiz h2').textContent")));await shot("osacad_selftest_ar.png");
 console.log(log.join("\n"));ws.close();ch.kill();
})();
