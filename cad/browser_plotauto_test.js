const { spawn } = require("child_process"), fs = require("fs");
const PROF="/tmp/prof_pa_"+process.pid; fs.rmSync(PROF,{recursive:true,force:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21060","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21060/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const E=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 await send("Page.navigate",{url:URL});await sleep(1000);
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await E('setLang("en")');
 await E("doc.line([0,0],[94360,0]);doc.line([0,0],[0,87000]);doc.text([100,100],100,'\u0645\u0631\u062d\u0628\u0627');doc.text([300,100],20,'\u0645\u0631\u062d\u0628\u0627');doc.insunits=4;1");
 await E("window.__r=null;window.dl=function(n,x,m){window.__r={n,x};return true};1");
 await E("openPlot();1");await sleep(150);
 await E("document.getElementById('plpaper').value='A3';document.getElementById('plgo').click();1");await sleep(800);
 const msg=await E("document.getElementById('plres').textContent");
 ok("auto scale picked and shown: '(auto)' in result line", /PLOT 1:500 \(auto\)/.test(msg));
 ok("file name carries the chosen scale", /_plot_1-500_A3_/.test(await E("window.__r&&window.__r.n")));
 ok("tiny Arabic text (0.2 mm and 0.04 mm at 1:500) is no longer dropped: no 'could not be drawn'", !/could not be drawn/.test(msg));
 ok("PDF carries the images of both Arabic texts", ((await E("window.__r.x")).match(/\/Subtype \/Image/g)||[]).length===2);
 await E("openPlot();document.getElementById('plscale').value='1:200';document.getElementById('plgo').click();1");await sleep(500);
 ok("typed scale overrides auto (no fit => refusal text, not auto)", !/\(auto\)/.test(await E("document.getElementById('plres').textContent")));
 await E("openPlot();document.getElementById('plunit').value='0';document.getElementById('plgo').click();1");await sleep(200);
 ok("bad unit refused in auto mode", (await E("document.getElementById('plres').textContent")).length>3&&!/\(auto\)/.test(await E("document.getElementById('plres').textContent")));
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
