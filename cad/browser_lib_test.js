const { spawn } = require("child_process"), fs = require("fs");
const PROF="/tmp/prof92_"+process.pid; fs.rmSync(PROF,{recursive:true,force:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21033","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21033/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const E=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result?r.result.value:r.value};
 await send("Page.enable");await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 for(let i=0;i<2;i++){await send("Page.navigate",{url:URL});await sleep(900);await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");}
 await send("Page.navigate",{url:URL});await sleep(900);await E('setLang("en")');
 await E("APP.ACT.furnlib()");await sleep(200);
 ok("library overlay opens with 9 items",(await E("document.querySelectorAll('#lib button[id^=lb_i_]').length"))===9);
 ok("note says every size is ASSUMED",/ASSUMED/.test(await E("document.getElementById('lib').textContent")));
 ok("visible column header says assumed",/Width \(m\) assumed/.test(await E("document.getElementById('lib').textContent")));
 const n0=await E("APP.doc.ents.length");
 await E("document.getElementById('lb_i_bed2').click()");await sleep(200);
 ok("double bed inserts rect + line + label = 3 entities on A-FURN",(await E("APP.doc.ents.length"))===n0+3&&(await E("APP.doc.ents.slice(-3).every(e=>e.layer==='A-FURN')")));
 ok("bed rectangle is 1.6 x 2.0 m (hand values)",(await E("(()=>{const p=APP.doc.ents[APP.doc.ents.length-3];const xs=p.pts.map(q=>q[0]),ys=p.pts.map(q=>q[1]);return [Math.max(...xs)-Math.min(...xs),Math.max(...ys)-Math.min(...ys)].map(v=>v.toFixed(3)).join('x')})()"))==="1.600x2.000");
 await E("(()=>{const e=document.getElementById('lb_w_sofa');e.value='2.5'})()");await E("document.getElementById('lb_i_sofa').click()");await sleep(200);
 ok("edited sofa width 2.5 is used",(await E("(()=>{const p=APP.doc.ents[APP.doc.ents.length-2];const xs=p.pts.map(q=>q[0]);return (Math.max(...xs)-Math.min(...xs)).toFixed(3)})()"))==="2.500");
 await E("document.getElementById('lb_i_door').click()");await sleep(200);
 ok("door = leaf line + 90 degree arc on A-DOOR, radius 0.9",(await E("(()=>{const a=APP.doc.ents[APP.doc.ents.length-1],l=APP.doc.ents[APP.doc.ents.length-2];return a.t==='ARC'&&Math.abs(a.r-0.9)<1e-9&&a.a1-a.a0===90&&l.t==='LINE'&&a.layer==='A-DOOR'})()")));
 const n1=await E("APP.doc.ents.length");
 await E("(()=>{const e=document.getElementById('lb_w_table');e.value='-1'})()");await E("document.getElementById('lb_i_table').click()");await sleep(200);
 ok("negative width: nothing drawn and an error shown",(await E("APP.doc.ents.length"))===n1&&(await E("document.getElementById('lb_err').textContent.length"))>5);
 await E("(()=>{document.getElementById('lb_w_table').value='1.6';const u=document.getElementById('lb_u');u.value='1000'})()");await E("document.getElementById('lb_i_window').click()");await sleep(200);
 ok("units 1000: window 1.2 m is drawn 1200 units wide",(await E("(()=>{const p=APP.doc.ents[APP.doc.ents.length-2];const xs=p.pts.map(q=>q[0]);return (Math.max(...xs)-Math.min(...xs)).toFixed(1)})()"))==="1200.0");
 await E("APP.ACT.undo&&APP.ACT.undo()");
 await E("document.getElementById('lb_close').click()");await sleep(100);
 await E("APP.ACT.furnlib()");await sleep(200);
 ok("sizes and unit persist after reopen",(await E("document.getElementById('lb_w_sofa').value"))==="2.5"&&(await E("document.getElementById('lb_u').value"))==="1000");
 await E('setLang("en")');await E("APP.ACT.furnlib()");await sleep(150);
 await E("delete APP.doc.layers['A-FURN'];APP.doc.cur='0';1");const cur0=await E("APP.doc.cur"),nU=await E("APP.doc.undoS.length"),nE=await E("APP.doc.ents.length");
 await E("document.getElementById('lb_u').value='1';document.getElementById('lb_w_desk').value='1,5';document.getElementById('lb_d_desk').value='0.7';document.getElementById('lb_i_desk').click()");await sleep(200);
 ok("decimal comma 1,5 is read as 1.5 m",(await E("(()=>{const p=APP.doc.ents[APP.doc.ents.length-2];const xs=p.pts.map(q=>q[0]);return (Math.max(...xs)-Math.min(...xs)).toFixed(3)})()"))==="1.500");
 ok("user's current layer is kept after insert (was "+cur0+")",(await E("APP.doc.cur"))===cur0);
 ok("one insert is ONE undo step",(await E("APP.doc.undoS.length"))===nU+1);
 await E("APP.ACT.undo()");ok("one undo removes the whole item",(await E("APP.doc.ents.length"))===nE);
 const n2=await E("APP.doc.ents.length");
 for(const bad of ["1.2abc","abc","1..2","","-1","0","1e3","1 2"]){await E("document.getElementById('lb_w_desk').value="+JSON.stringify(bad)+";document.getElementById('lb_i_desk').click()");await sleep(80);ok("bad width '"+bad+"' draws nothing",(await E("APP.doc.ents.length"))===n2);}
 await E("document.getElementById('lb_w_desk').value='\u0661\u066b\u0665';document.getElementById('lb_i_desk').click()");await sleep(150);
 ok("Arabic-Indic digits with Arabic decimal mark read as 1.5",(await E("(()=>{const p=APP.doc.ents[APP.doc.ents.length-2];const xs=p.pts.map(q=>q[0]);return (Math.max(...xs)-Math.min(...xs)).toFixed(3)})()"))==="1.500");
 for(const l of ["ar","fr"]){await E('setLang("'+l+'")');await E("APP.ACT.furnlib()");await sleep(150);ok(l+": overlay title is translated",(await E("document.querySelector('#lib h2').textContent"))!=="furnlib"&&(await E("document.querySelector('#lib h2').textContent.length"))>8);}
 await send("Page.navigate",{url:URL+"?trial=1"});await sleep(900);await E("APP.ACT.furnlib()");await sleep(200);
 ok("trial edition: the library is locked (does not open), like mats and zones",(await E("!!document.getElementById('lib')"))===false);
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
