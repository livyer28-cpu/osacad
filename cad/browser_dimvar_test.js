const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl_dv",PROF="/tmp/prof_dv_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21016","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21016/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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

 const T=p=>p.map(([a,b])=>a+"\n"+b).join("\n")+"\n";
 const run=async c=>{await E("(()=>{const i=document.getElementById('cmd');i.value="+JSON.stringify(c)+";document.getElementById('run').click()})()");await sleep(120);return msg()};
 await run("CIRCLE 10,10 7.5");const cid=await E("APP.doc.ents[0].id");
 await run("DIMRAD "+cid+" 30");await run("DIMDIA "+cid+" 200");await run("DIMLIN 0,0 12,5 3 H");await run("DIMLIN 30,2 33,10 3 V");
 const TT=await E("JSON.stringify(APP.doc.ents.filter(e=>e.t==='TEXT').map(e=>e.s))");
 ok("typed through the command bar: texts "+TT,TT===JSON.stringify(["R7.5","DIA 15","12","8"]));
 await E("APP.fit();1");await sleep(100);await shot("osacad_dimvar_en.png");
 const bad=await run("DIMRAD 9999 0");ok("unknown id gives an error message: "+bad,/no entity|9999/i.test(bad));
 const nc=await run("DIMRAD "+(await E("(()=>{APP.doc.cmd('LINE 0,0 1,1');return APP.doc.ents[APP.doc.ents.length-1].id})()"))+" 0");ok("a line is refused in English: "+nc,/not a circle or arc/.test(nc));
 await E('setLang("ar")');await sleep(100);const nca=await run("DIMRAD "+(await E("APP.doc.ents[APP.doc.ents.length-1].id"))+" 0");ok("refusal is in Arabic: "+nca,/\u0645\u0634 \u062f\u0627\u064a\u0631\u0629/.test(nca));
 const ax=await run("DIMLIN 0,0 0,5 3 H");ok("zero-measure refusal in Arabic: "+ax,/\u0646\u0641\u0633 \u0627\u0644\u0625\u062d\u062f\u0627\u062b\u064a/.test(ax));
 await E("APP.fit();1");await sleep(100);await shot("osacad_dimvar_ar.png");
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
