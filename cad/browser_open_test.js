const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl15",PROF="/tmp/prof15_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21053","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21053/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 await E("APP.doc.cmd('LINE 0,0 5,0');APP.doc.cmd('LINE 5,0 5,5');APP.draw();window.__conf=true;window.confirm=()=>window.__conf;1");
 const open=async(name,text)=>{await E("(()=>{const f=new File(["+JSON.stringify(text)+"],"+JSON.stringify(name)+");document.getElementById('file').onchange({target:{files:[f],value:''}})})()");await sleep(300);return msg();};
 const n0=await E("APP.doc.ents.length");
 let m=await open("bad.dxf","hello world");ok("garbage refused, drawing kept: "+m,/Not a valid DXF/.test(m)&&(await E("APP.doc.ents.length"))===n0);
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});await E("APP.fit()");await sleep(150);await shot("osacad_open_err_en.png");
 m=await open("x.dwg","AC1009\u0000\u0000binary");ok("old DWG version refused with a clear message: "+m,/This DWG version is not supported/.test(m)&&(await E("APP.doc.ents.length"))===n0);
 m=await open("e.dxf","");ok("empty file refused: "+m,/Not a valid DXF/.test(m)&&(await E("APP.doc.ents.length"))===n0);
 const good=await E("CAD.toDXF((()=>{const d=new CAD.Doc();d.cmd('LINE 0,0 9,0');d.cmd('CIRCLE 3,3 1');return d})())");
 const cut=good.slice(0,Math.floor(good.length*0.6));m=await open("cut.dxf",cut);ok("truncated refused: "+m,/damaged or cut short/.test(m)&&(await E("APP.doc.ents.length"))===n0);
 await E("window.__conf=false");m=await open("good.dxf",good);ok("replace declined keeps drawing: "+m,/Open cancelled/.test(m)&&(await E("APP.doc.ents.length"))===n0);
 await E("window.__conf=true");m=await open("we:ird/na*me?.dxf",good);ok("accepted: replaced, name made safe: "+m,(await E("APP.doc.ents.length"))===2&&!/[:\/*?]/.test(await E("fname")));
 ok("safe file name rules",(await E("[safeName('a/b:c.dxf'),safeName(''),safeName('plan.txt'),safeName('..hidden.dxf'),safeName('x'.repeat(300)).length].join('|')"))==="a_b_c.dxf|drawing.dxf|plan.dxf|hidden.dxf|100");
 await E('setLang("ar")');m=await open("bad.dxf","zzz");await shot("osacad_open_err_ar.png");ok("Arabic refusal message: "+m,/الرسمة الحالية لم تتغير/.test(m));await E('setLang("en")');
 // autosave failure warning
 await E("(()=>{window.__orig=Storage.prototype.setItem;window.__origPut=IDBObjectStore.prototype.put;Storage.prototype.setItem=function(){throw new Error('quota')};IDBObjectStore.prototype.put=function(){throw new Error('idb down')};APP.doc.cmd('LINE 0,0 1,1');APP.draw();})()");
 await E("(()=>{const f=new File([CAD.toDXF(APP.doc)],'q.dxf');document.getElementById('file').onchange({target:{files:[f],value:''}})})()");await sleep(300);
 m=await msg();ok("autosave failure is shown when every copy fails: "+m,/autosave failed|too big for the normal autosave/.test(m));await E("Storage.prototype.setItem=window.__orig;IDBObjectStore.prototype.put=window.__origPut;1");
 // corrupt autosave recovery
 await E("localStorage.removeItem('bldgen_cad');localStorage.removeItem('bldgen_cad_gz');localStorage.removeItem('bldgen_cad_idb');(async function(v){ var db=await new Promise(function(ok,no){var r=indexedDB.open('osacad',1); r.onupgradeneeded=function(){r.result.createObjectStore('auto')}; r.onsuccess=function(){ok(r.result)}; r.onerror=function(){no(r.error)}}); await new Promise(function(ok,no){var tx=db.transaction('auto','readwrite'); tx.objectStore('auto').put(v,'bldgen_cad'); tx.oncomplete=function(){db.close();ok()}; tx.onerror=function(){no(tx.error)}}); return 1; })('{\"e\":[{\"t\":\"LINE\"}],\"l\":{}}')");await send("Page.navigate",{url:URL});await sleep(900);
 m=await msg();ok("corrupt autosave: message, empty start, copy kept: "+m,/autosave was damaged/.test(m)&&(await E("APP.doc.ents.length"))===0&&(await E("!!localStorage.getItem('bldgen_cad_corrupt')"))===true);
 await E("localStorage.removeItem('bldgen_cad');localStorage.removeItem('bldgen_cad_gz');localStorage.removeItem('bldgen_cad_idb');(async function(v){ var db=await new Promise(function(ok,no){var r=indexedDB.open('osacad',1); r.onupgradeneeded=function(){r.result.createObjectStore('auto')}; r.onsuccess=function(){ok(r.result)}; r.onerror=function(){no(r.error)}}); await new Promise(function(ok,no){var tx=db.transaction('auto','readwrite'); tx.objectStore('auto').put(v,'bldgen_cad'); tx.oncomplete=function(){db.close();ok()}; tx.onerror=function(){no(tx.error)}}); return 1; })('not json')");await send("Page.navigate",{url:URL});await sleep(900);ok("non-JSON autosave handled",/autosave was damaged/.test(await msg()));
 console.log(log.join("\n"));ws.close();ch.kill();
})();
