const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl_dt",PROF="/tmp/prof_dt_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21015","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21015/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 await run("CIRCLE 10,10 7.5");await run("ARC 30,10 5 0 90");
 await E("APP.view().s=14;APP.view().ox=30;APP.view().oy=520;APP.draw();1");
 const S=(x,y)=>[30+14*x,520-14*y];const tap=async(x,y)=>{const p=S(x,y);await E("APP.tap(["+p[0]+","+p[1]+"]);1");await sleep(120)};
 const texts=()=>E("JSON.stringify(APP.doc.ents.filter(e=>e.t==='TEXT').map(e=>e.s))");
 // radius by touch: tap the circle edge at 0 deg (17.5,10), then a direction point up-right
 await E("APP.setTool('DIMRAD');1");await tap(10+7.5*Math.cos(Math.PI*0.25),10+7.5*Math.sin(Math.PI*0.25));await tap(20,20);
 ok("touch DIMRAD on the circle gives R7.5: "+await texts(),(await texts())==='["R7.5"]');
 await E("APP.setTool('DIMDIA');1");await tap(10-7.5,10);await tap(0,10);
 ok("touch DIMDIA gives DIA 15",(await texts())==='["R7.5","DIA 15"]');
 await E("APP.setTool('DIMRAD');1");await tap(30+5*Math.cos(Math.PI/4),10+5*Math.sin(Math.PI/4));await tap(36,16);
 ok("touch DIMRAD on the arc gives R5",(await texts())==='["R7.5","DIA 15","R5"]');
 const n0=await E("APP.doc.ents.length");await E("APP.setTool('DIMRAD');1");await tap(25,24);
 ok("tapping empty space with DIMRAD adds nothing and asks for a circle: "+await msg(),(await E("APP.doc.ents.length"))===n0&&/\u062f\u0627\u064a\u0631\u0629|circle|cercle/i.test(await msg()));
 await E("APP.setTool('SELECT');1");
 // linear by touch: horizontal (offset below) and vertical (offset to the right)
 await E("APP.setTool('DIMLIN');1");await tap(0,0);await tap(12,5);await tap(6,-3);
 ok("touch DIMLIN with the line placed below measures horizontal 12 (not 13): "+await texts(),JSON.parse(await texts()).includes("12"));
 await E("APP.setTool('DIMLIN');1");await tap(34,2);await tap(36,10);await tap(40,6);
 ok("touch DIMLIN with the line placed to the right measures vertical 8",JSON.parse(await texts()).includes("8"));
 await E("APP.setTool('SELECT');APP.fit();1");await sleep(150);await shot("osacad_dimtouch_en.png");
 await E('setLang("ar")');await sleep(100);
 const tools=JSON.parse(await E("JSON.stringify([...document.querySelectorAll('#bar button')].map(b=>b.textContent))"));
 await E("APP.showGroup('annotate');1");await sleep(150);
 const lab=await E("pop.innerText");/* 0.31.249: the labels read «بُعد نصف القطر» and «بُعد القطر» and «بُعد أفقي/رأسي» (the 0.31.225 Arabic naming pass), so the
   check looks for those words as they are written now, not for the older short forms. */
  ok("Annotate panel lists the new tools in Arabic: "+lab.replace(/\n/g,' | '),/\u0646\u0635\u0641 \u0627\u0644\u0642\u0637\u0631/.test(lab)&&/\u0627\u0644\u0642\u0637\u0631/.test(lab)&&/\u0623\u0641\u0642\u064a/.test(lab));
 await shot("osacad_dimtouch_panel_ar.png");
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
