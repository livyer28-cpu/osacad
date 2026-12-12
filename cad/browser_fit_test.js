const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl18",PROF="/tmp/prof18_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21023","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21023/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 const view=()=>E("JSON.stringify(APP.view)");const tap=()=>E("(()=>{const b=[...document.querySelectorAll('#bar button')].find(x=>x.getAttribute('aria-label')&&x.id==='b_fit');b.click();return true})()");
 const bbox=()=>E("(()=>{const e=APP.doc.extents(true);const v=APP.view();const r=document.getElementById('cv').getBoundingClientRect();if(!e)return null;const x0=e[0]*v.s+v.ox,x1=e[2]*v.s+v.ox,y0=v.oy-e[3]*v.s,y1=v.oy-e[1]*v.s;return JSON.stringify({l:x0,r:r.width-x1,t:y0,b:r.height-y1,cx:(x0+x1)/2-r.width/2,cy:(y0+y1)/2-r.height/2})})()");
 ok("fit button is in the top bar",(await E("[...document.querySelectorAll('#bar button')].some(x=>x.id==='b_fit')"))===true);
 // empty drawing
 await E("(()=>{APP.doc.ents=[];APP.draw()})()");await tap();await sleep(100);let m=await E("document.getElementById('msg').textContent");ok("empty drawing: clear message, no crash: "+m,/empty/.test(m));
 // lost far-off drawing
 await E("(()=>{APP.doc.cmd('LINE 0,0 10,0');APP.doc.cmd('CIRCLE 5,5 2');APP.view().s=0.0001;APP.view().ox=-9e6;APP.view().oy=7e6;APP.draw()})()");
 const lost=await E("(()=>{const v=APP.view();return v.ox<-1e6})()");ok("view really lost before the tap",lost===true);
 await shot("osacad_fit_before.png");const before=await E("JSON.stringify(APP.doc.ents)");await tap();await sleep(100);let b=JSON.parse(await bbox());
 ok("lost drawing recentred and fully visible: "+JSON.stringify(b),b.l>=19&&b.r>=19&&b.t>=19&&b.b>=19&&Math.abs(b.cx)<1&&Math.abs(b.cy)<1);
 {const ms=await E("document.getElementById('msg').textContent");ok("success clears stale empty status: "+ms,!/empty/.test(ms)&&/fitted/.test(ms));}
 ok("geometry untouched by fit",(await E("JSON.stringify(APP.doc.ents)"))===before);
 await shot("osacad_fit_after.png");
 // far-off entity: everything stays visible, drawing becomes small (semantics)
 await E("(()=>{APP.doc.cmd('LINE 100000,100000 100001,100000');APP.draw()})()");await tap();await sleep(100);b=JSON.parse(await bbox());
 ok("with a far outlier fit shows ALL entities (small drawing, none cut off): "+JSON.stringify(b),b.l>=19&&b.r>=19&&b.t>=19&&b.b>=19);
 {const mo=await E("document.getElementById('msg').textContent");ok("outlier: actionable notice, not claiming all fine: "+mo,/far-off/i.test(mo)&&!/empty/.test(mo));}
 await shot("osacad_fit_outlier.png");
 // hidden layer entity far away is ignored; hidden-only gives message
 await E("(()=>{const d=APP.doc;d.layers['FAR']={color:7,off:true};d.cur='FAR';d.cmd('LINE -500000,-500000 -500001,-500000');d.cur='0';APP.draw()})()");await tap();await sleep(100);b=JSON.parse(await bbox());
 ok("entities on hidden layers do not pull the view: "+JSON.stringify(b),b.l>=19&&b.r>=19&&b.t>=19&&b.b>=19);
 await E("(()=>{const d=APP.doc;d.ents=d.ents.filter(e=>e.layer==='FAR');APP.draw()})()");await tap();await sleep(100);m=await E("document.getElementById('msg').textContent");ok("everything hidden: message says so: "+m,/hidden/.test(m));
 // levels hidden
 await E("(()=>{const d=APP.doc;d.ents=[];d.layers={'0':{color:7}};d.addLevel('GF',0);d.addLevel('L1',3);d.cur='GF_E0_WALL';d.cmd('LINE 0,0 5,0');d.cur='L1_E3_WALL';d.cmd('LINE 1000,1000 1005,1000');d.cur='0';d.setLevel('GF');APP.draw()})()");await tap();await sleep(100);b=JSON.parse(await bbox());
 ok("level view: fit uses only the visible level: "+JSON.stringify(b),b&&b.l>=19&&b.r>=19&&Math.abs(b.cx)<1);
 await E('setLang("ar")');await E("(()=>{APP.doc.ents=[];APP.draw()})()");await tap();await sleep(100);m=await E("document.getElementById('msg').textContent");ok("arabic empty message: "+m,/فاضية/.test(m));
 await E("(()=>{APP.doc.ents=[];APP.doc.layers={'0':{color:7}};APP.doc.cmd('LINE 0,0 10,0');APP.doc.cmd('CIRCLE 5,5 2');APP.view().ox=-9e6;APP.view().oy=7e6;APP.view().s=0.0001;APP.draw()})()");await shot("osacad_fit_ar_before.png");await tap();await sleep(150);{const ma=await E("document.getElementById('msg').textContent");ok("arabic fit success message: "+ma,/تم ضبط/.test(ma));}await shot("osacad_fit_ar_after.png");
 await E('setLang("en")');
 await E("(()=>{APP.doc.ents=[];APP.doc.layers={'0':{color:7}};APP.doc.cmd('TEXT 0,0 1 x');APP.draw()})()");await tap();await sleep(100);b=JSON.parse(await bbox());ok("single tiny text: finite, visible: "+JSON.stringify(b),Number.isFinite(b.cx)&&b.l>=0);
 console.log(log.join("\n"));ws.close();ch.kill();
})();
