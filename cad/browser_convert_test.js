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
 console.log("A");/* 0.31.264 moved «convert» into the premium group, so it is found there and not in the file tray any more */
 ok("Convert is not in the file tray any more",(await E("!!document.querySelector('#tray .tb[data-id=\"convert\"]')"))===false);
 await E("document.querySelector('#dock .dk[data-dk=\"premium\"]').click();1");await sleep(300);
 ok("Convert is in the premium tray",(await E("!!document.querySelector('#tray .tb[data-id=\"convert\"]')"))===true);
 await E("(function(){try{closeTray();}catch(e){} document.querySelector('#dock .dk[data-dk=\"file\"]').click();1; return 1})()");await sleep(250);
 await E("APP.ACT.convert();1");await sleep(60);
 console.log("B");ok("dialog offers one action, names what it really does, and says the original is unchanged",(await E("(document.getElementById('conv_d2x')||{}).textContent"))==="Open a DWG file and save it as DXF"&&!await E("!!document.getElementById('conv_x2d')")&&/does not change/.test(await E("document.getElementById('conv_d2x_n').textContent")));
 // The removed conversion offers DXF immediately, without opening a picker.
 ok("RC179: the DXF to DWG button is gone, so nothing promises a DWG write", (await E("!document.getElementById('conv_x2d')"))===true);
 // wrong type: DWG to DXF requested but a DXF picked
 await E("APP.ACT.convert();document.getElementById('conv_d2x').click();(()=>{const f=new File([new Blob(["+DXF+"])],'plan2.dxf');const cp=convPending;convPending=null;conv={mode:cp.mode,name:f.name,t:Date.now()};doc.ents.length=0;openPicked(f);})()");await sleep(800);
 ok("wrong file type: clear message, nothing saved",/Pick a DWG file/.test(await E("document.body.innerText")));
 // DWG to DXF: the open half is covered by browser_dwg_test (needs DWG fixtures). Here: after a DWG open, a DXF copy is saved.
 await E("doc.raw=[];doc.loss=[];doc.unsupported={};doc.xraw=undefined;window.__dl=[];window.dl=(n,t)=>{__dl.push(n+':'+t.length);return true};conv={mode:'dxf',name:'x.dwg',t:Date.now()};convAfter({name:'x.dwg'},'dwg');1");
 ok("DWG to DXF opens the DXF filename step after the DWG opened",(await E("!!document.getElementById('expname')&&__dl.length===0"))===true);
 await E("window.__dl=[];conv={mode:'dxf',name:'x.dwg',t:Date.now()-200000};convAfter({name:'x.dwg'},'dwg');1");ok("stale request never saves",(await E("__dl.length===0"))===true);
 await E("conv={mode:'dxf',name:'x.dwg',t:Date.now()};convAfter({name:'other.dwg'},'dwg');1");ok("other file never saves",(await E("__dl.length===0"))===true);
 for(const lg of ["ar","fr"]){await E('setLang("'+lg+'")');await E("APP.ACT.convert();1");ok(lg+" dialog text",(await E("document.getElementById('conv_d2x').textContent.length>3&&document.getElementById('wiz').textContent.length>100"))===true);await E("document.getElementById('convclose').click();1");}
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
