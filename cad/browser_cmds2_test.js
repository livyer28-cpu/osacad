const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl20",PROF="/tmp/prof20_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21009","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21009/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 const run=async c=>{await E("document.getElementById('cmd').value="+JSON.stringify(c)+";document.getElementById('run').click();1");await sleep(120);return msg()};
 let m=await run("REC 0,0 8,5");ok("REC alias runs: "+m,/RECTANG/.test(m)&&(await E("APP.doc.ents.length"))===1);
 m=await run("AREA 1");ok("AREA shows 40 and 26: "+m,/40,26/.test(m));
 m=await run("DI 0,0 3,4");ok("DIST shows 5: "+m,/ 5,3,4,53\.1301/.test(m));
 m=await run("POL 20,20 6 2 I");ok("POLYGON hexagon added: "+m,(await E("APP.doc.ents.length"))===2);
 m=await run("LINE 0,0 10,0");const lid=await E("APP.doc.ents[APP.doc.ents.length-1].id");m=await run("BR "+lid+" 3,0 6,0");ok("BREAK splits line: "+m,(await E("APP.doc.ents.length"))===4);
 m=await run("LI "+lid);ok("LIST text shown: "+m,/LINE/.test(m)&&/length/.test(m));
 m=await run("AREA 9999");ok("bad id gives an error, drawing unchanged: "+m,(await E("APP.doc.ents.length"))===4);
 await shot("osacad_cmds2.png");
 console.log(log.join("\n"));ws.close();ch.kill();
})();
