const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl11",PROF="/tmp/prof11_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21082","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21082/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 const h0=await hts();ok("top bar buttons are at least 44 px tall ("+Math.min(...h0)+")",h0.length>5&&Math.min(...h0)>=44);
 const dk=JSON.parse(await E("JSON.stringify([...document.querySelectorAll('#dock .dk:not(.flip)')].map(b=>Math.round(b.getBoundingClientRect().height)))"));ok("side rail (RC56) keeps its labels and every category icon is at least 48 px tall (was 56 in the bottom bar)",dk.length>=5&&Math.min(...dk)>=48&&(await E("[...document.querySelectorAll('#dock .dk span')].every(s=>s.textContent.trim().length>0)"))===true);
 for(const th of ["ocean","paper","mint"]){await E(`setTheme("${th}")`);await sleep(100);
  const bg=await E("getComputedStyle(document.body).backgroundColor");const at=await E("document.documentElement.getAttribute('data-theme')");
  ok("theme "+th+" applies ("+bg+")",th==="mint"?at===null:at===th);ok("theme "+th+" keeps the canvas dark",await E("getComputedStyle(document.getElementById('cv')).backgroundColor")==="rgb(17, 17, 17)");}
 await E('setTheme("paper")');await send("Page.navigate",{url:URL});await sleep(800);ok("chosen theme survives a reload",(await E("document.documentElement.getAttribute('data-theme')"))==="paper");
 await E('setTheme("mint")');await E('setLang("ar")');await E("document.querySelector('#bar .menu').click()");await sleep(300);
 ok("menu has a look row with 3 buttons in Arabic",(await E("[...document.querySelectorAll('#pop .frow')].some(r=>/الشكل/.test(r.textContent)&&r.querySelectorAll('button').length===3)"))===true);
 ok("page direction is rtl in Arabic",(await E("document.documentElement.dir"))==="rtl");
 console.log(log.join("\n"));console.log(process.exitCode?"FAILED":"ALL PASS "+log.length);ch.kill();process.exit(process.exitCode||0);
})();
