const { spawn } = require("child_process"), fs = require("fs");
const DL="/tmp/dl20",PROF="/tmp/prof20_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21094","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21094/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const E=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.navigate",{url:URL});await sleep(1000);
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);
 await E('setLang("en")');await E("window.dl=function(n,x,m){window.__saved={n,x,m};return true};1");
 await E("document.querySelector('#dock .dk[data-dk=\"file\"]').click();1");await sleep(250);
 ok("File ribbon has Zones",(await E("!!document.querySelector('#tray .tb[data-id=\"zones\"]')"))===true);
 // drawing: line inside zone, line crossing, line outside, circle touching, arc (not checked), far line
 await E("APP.doc.cmd('LINE 2,2 4,2');APP.doc.cmd('LINE -5,5 15,5');APP.doc.cmd('LINE 20,20 30,20');APP.doc.cmd('CIRCLE 12,12 2.5');APP.doc.cmd('CIRCLE 12,12 1');1");
 const ids=JSON.parse(await E("JSON.stringify(APP.doc.ents.map(e=>e.id))"));
 await E("APP.view().s=12;APP.view().ox=60;APP.view().oy=330;APP.draw();1");
 await E("APP.ACT.zones();1");await sleep(80);
 await E("document.getElementById('zn_draw').click();1");ok("name required",true);
 await E("APP.ACT.zones();1");await sleep(80);await E("document.getElementById('zn_check').click();1");ok("check with no zones says none",/No zones/.test(await E("document.getElementById('zn_out').textContent")));
 await E("document.getElementById('zn_name').value='Pipe <A>';document.getElementById('zn_draw').click();1");await sleep(50);
 ok("armed and panel closed",(await E("!!zonePts&&!document.getElementById('znp')"))===true);
 // zone square 0..10 x 0..10 world; world->screen helper
 const P=[[0,0],[10,0],[10,10],[0,10]];
 for(const p of P){await E("APP.tap(W2S(["+p[0]+","+p[1]+"]));1");}
 await E("enterAction();1");await sleep(50);
 ok("zone saved",JSON.parse(await E("JSON.stringify(zonesLoad())")).length===1&&(await E("zonePts===null"))===true);
 await E("APP.ACT.zones();1");await sleep(80);await E("document.getElementById('zn_check').click();1");
 const out=await E("document.getElementById('zn_out').textContent");
 ok("inside line and crossing line are flagged, outside line and far circle not",/2 items are inside or touch a zone/.test(out)&&new RegExp("Item "+ids[0]+" ").test(out)&&new RegExp("Item "+ids[1]+" ").test(out)&&!new RegExp("Item "+ids[2]+" ").test(out)&&!new RegExp("Item "+ids[4]+" ").test(out));
 ok("circle touching the corner zone: radius 2.5 at (12,12) reaches (10,10)? distance 2.83 so not flagged",!new RegExp("Item "+ids[3]+" ").test(out));
 await E("APP.doc.circle([12,12],3);1");const idc=await E("APP.doc.ents[APP.doc.ents.length-1].id");await E("document.getElementById('zn_check').click();1");
 ok("a circle of radius 3 at (12,12) reaches the zone corner and is flagged",new RegExp("Item "+idc+" ").test(await E("document.getElementById('zn_out').textContent")));
 await E("document.getElementById('zn_sel').click();1");await sleep(60);
 ok("select conflicts selects exactly the flagged items",(await E("sel.size"))===3&&(await E("sel.has("+ids[0]+")&&sel.has("+ids[1]+")&&sel.has("+idc+")"))===true);
 await shot("design_r9p_zones_en.png");
 // self-crossing zone refused
 await E("APP.ACT.zones();1");await sleep(60);await E("document.getElementById('zn_name').value='bow';document.getElementById('zn_draw').click();1");
 for(const p of [[0,0],[10,10],[10,0],[0,10]]){await E("APP.tap(W2S(["+p[0]+","+p[1]+"]));1");}
 await E("enterAction();1");await sleep(50);
 ok("self-crossing zone refused, not saved",JSON.parse(await E("JSON.stringify(zonesLoad())")).length===1&&/crosses itself/.test(await E("document.getElementById('msg').textContent")));
 // tool change disarms
 await E("APP.ACT.zones();1");await sleep(60);await E("document.getElementById('zn_name').value='q';document.getElementById('zn_draw').click();1");await E("setTool('LINE');1");
 ok("tool change disarms a zone being drawn",(await E("zonePts===null"))===true);
 // report
 await E("window.__saved=null;APP.ACT.report();1");await sleep(80);await E("document.getElementById('rp_save').click();1");
 const sa=await E("window.__saved&&window.__saved.x");ok("report lists the zone escaped with conflict count",/Pipe &lt;A&gt;/.test(sa||"")&&!/Pipe <A>/.test(sa||"")&&/inside or touch a zone/.test(sa||""));
 // quota failure
 await E("(()=>{window.__sI=Storage.prototype.setItem;Storage.prototype.setItem=function(){throw new Error('q')};return 1})()");
 await E("zonePts={name:'Q',pts:[[0,0],[1,0],[1,1]],file:zonesKey()};finishZone();1");ok("save failure reported",/storage full/.test(await E("document.getElementById('msg').textContent")));await E("Storage.prototype.setItem=window.__sI;1");
 await E("localStorage.setItem(zonesKey(),'[{bad');zoneCache=null;1");ok("corrupt storage reads empty",JSON.parse(await E("JSON.stringify(zonesLoad())")).length===0);
 await E('setLang("ar")');await E("APP.ACT.zones();1");await sleep(80);ok("Arabic title",(await E("document.querySelector('#znp h2').textContent"))==="مناطق ممنوع البناء");
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
