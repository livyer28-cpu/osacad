const { spawn } = require("child_process"), fs = require("fs");
const DL="/tmp/dl30",PROF="/tmp/prof30_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21010","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21010/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.method==="Page.javascriptDialogOpening"){console.log("DIALOG",d.params.message.slice(0,80));ws.send(JSON.stringify({id:99999,method:"Page.handleJavaScriptDialog",params:{accept:false}}));return}if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const E=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.navigate",{url:URL});await sleep(1000);
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);
 await E('setLang("en")');
 const out=()=>E("document.getElementById('vn_out').textContent");
 await E("document.querySelector('#dock .dk[data-dk=\"file\"]').click();1");await sleep(250);
 console.log("start");const DXF=JSON.stringify(fs.readFileSync(__dirname+"/plot_fixture.dxf","utf8"));
 await E('setLang("en")');await E("document.querySelector('#dock .dk[data-dk=\"file\"]').click();1");await sleep(250);
 console.log("A");ok("File ribbon has Convert",(await E("!!document.querySelector('#tray .tb[data-id=\"convert\"]')"))===true);
 await E("APP.ACT.convert();1");await sleep(60);
 console.log("B");ok("dialog shows both directions and the no-AutoCAD note",(await E("document.getElementById('conv_d2x').textContent+'|'+document.getElementById('conv_x2d').textContent"))==="DWG to DXF|DXF to DWG"&&/not been tested in AutoCAD/.test(await E("document.getElementById('convp').textContent")));
 // DXF to DWG: pick a DXF, then the Save DWG dialog (unit choice) must open
 await E("window.__NOSIGN=1;window.AndroidBridge={dwgNative(){return '1'}};doc.ents.length=0;document.getElementById('conv_x2d').click();1");await sleep(60);
 console.log("C");ok("dialog closes when a direction is chosen",(await E("!document.getElementById('convp')"))===true);
 await E("(()=>{const f=new File([new Blob(["+DXF+"])],'plan.dxf');const cp=convPending;convPending=null;conv={mode:cp.mode,name:f.name,t:Date.now()};openPicked(f);})()");await sleep(800);
 console.log("D");ok("DXF to DWG: file opened and the Save DWG dialog (explicit unit choice) is shown",(await E("doc.ents.length>0"))===true&&(await E("!!document.getElementById('wiz')&&/DWG/.test(document.getElementById('wiz').textContent)"))===true);
 await E("document.getElementById('wiz').remove();1");
 // wrong type: DWG to DXF requested but a DXF picked
 await E("APP.ACT.convert();document.getElementById('conv_d2x').click();(()=>{const f=new File([new Blob(["+DXF+"])],'plan2.dxf');const cp=convPending;convPending=null;conv={mode:cp.mode,name:f.name,t:Date.now()};doc.ents.length=0;openPicked(f);})()");await sleep(800);
 ok("wrong file type: clear message, nothing saved",/Pick a DWG file/.test(await E("document.body.innerText")));
 // DWG to DXF: the open half is covered by browser_dwg_test (needs DWG fixtures). Here: after a DWG open, a DXF copy is saved.
 await E("doc.raw=[];doc.loss=[];doc.unsupported={};doc.xraw=undefined;window.__dl=[];window.dl=(n,t)=>{__dl.push(n+':'+t.length);return true};conv={mode:'dxf',name:'x.dwg',t:Date.now()};convAfter({name:'x.dwg'},'dwg');1");
 ok("DWG to DXF: DXF copy saved after the DWG opened",(await E("__dl.length===1&&/\\.dxf:\\d+/.test(__dl[0])"))===true);
 await E("window.__dl=[];conv={mode:'dxf',name:'x.dwg',t:Date.now()-200000};convAfter({name:'x.dwg'},'dwg');1");ok("stale request never saves",(await E("__dl.length===0"))===true);
 await E("conv={mode:'dxf',name:'x.dwg',t:Date.now()};convAfter({name:'other.dwg'},'dwg');1");ok("other file never saves",(await E("__dl.length===0"))===true);
 for(const lg of ["ar","fr"]){await E('setLang("'+lg+'")');await E("APP.ACT.convert();1");ok(lg+" dialog text",(await E("document.getElementById('conv_d2x').textContent.length>3&&document.getElementById('convp').textContent.length>100"))===true);await E("document.getElementById('convclose').click();1");}
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
