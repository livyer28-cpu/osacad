const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl_ht",PROF="/tmp/prof_ht_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21027","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21027/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:DL});
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 const E=async x=>ev(x);
 const nav=async()=>{await send("Page.navigate",{url:URL});await sleep(900)};
 const setv=async(id,v)=>E(`(()=>{const i=document.getElementById(${JSON.stringify(id)});i.value=${JSON.stringify(v)};i.dispatchEvent(new Event("input"));return 1})()`);
 const click=async(sel,txt)=>E(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>${JSON.stringify(txt)}===""||x.textContent.includes(${JSON.stringify(txt)}));if(!b)return 0;b.click();return 1})()`);

 const log2=log; await nav();await E("localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await nav();
 const R=async s=>E("(()=>{try{return JSON.stringify(APP.doc.cmd("+JSON.stringify(s)+"))}catch(e){return 'ERR:'+e.message}})()");
 await E("(()=>{const d=APP.doc;window.__a=d.pline([[0,0],[12,0],[12,9],[8,9],[8,3],[4,3],[4,9],[0,9]],true);window.__b=d.pline([[1,1],[3,1],[3,2.5],[1,2.5]],true);return 1})()");
 const A=await E("window.__a"),B=await E("window.__b");
 const n0=await E("APP.doc.ents.length");
 let o=await R("HATCHLINES "+A+","+B+" 37 0.4 0 0 5");ok("too-small maxSegs refused in the app, drawing unchanged",/^ERR:/.test(o)&&(await E("APP.doc.ents.length"))===n0,o.slice(0,90));
 o=await R("HATCHLINES "+A+","+B+" 37 0.4 0 0 100000");ok("fill with concave notch and hole drawn on layer HATCHLINES",!/^ERR/.test(o)&&(await E("APP.doc.ents.filter(e=>e.layer==='HATCHLINES').length"))>50,o.slice(0,100));
 ok("no hatch line midpoint inside the hole",(await E("APP.doc.ents.filter(e=>e.layer==='HATCHLINES').every(e=>{const x=(e.a[0]+e.b[0])/2,y=(e.a[1]+e.b[1])/2;return !(x>1&&x<3&&y>1&&y<2.5)})"))===true);
 await E("APP.fit();APP.draw();1");await sleep(250);await shot("osacad_hatchlines.png");
 o=await R("HATCHLINES "+A+" 37 0.4 0 0");ok("missing maxSegs refused (no defaults)",/^ERR:.*required/.test(o));
 await E("APP.doc.undo();APP.draw();1");ok("one undo removes the whole fill",(await E("APP.doc.ents.filter(e=>e.layer==='HATCHLINES').length"))===0);
 await send("Browser.close").catch(()=>{});console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0)})();