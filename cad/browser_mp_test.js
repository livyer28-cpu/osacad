const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl11",PROF="/tmp/prof11_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21050","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21050/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 await E(`(()=>{const d=APP.doc;d.cmd('LAYER W 1');d.cmd('LINE 0,0 6,0');d.cmd('LAYER S 3');d.cmd('LINE 0,2 6,2');d.setProps([1],{lt:'DASHED'});APP.fit();APP.draw()})()`);
 const S=async(x,y)=>E("(()=>{const v=APP.view();return [v.ox+("+x+")*v.s,v.oy-("+y+")*v.s]})()");
 const tap=async(x,y)=>{const p=await S(x,y);await E("APP.tap(["+p+"])")};
 await shot("osacad_mp_1_before.png");
 await E("APP.setTool('MATCHPROP')");await tap(3,0);await tap(3,2);
 ok("MATCHPROP by taps: "+await msg(),(await E("(()=>{const e=APP.doc.get(2);return e.layer==='W'&&e.lt==='DASHED'})()"))===true);
 await shot("osacad_mp_2_after.png");
 await E('setLang("ar")');await E("APP.setTool('MATCHPROP')");await tap(3,0);await tap(3,0);ok("arabic hint",/المس/.test(await msg()));
 console.log(log.join("\n"));ws.close();ch.kill();
})();
