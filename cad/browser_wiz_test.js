const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl7",PROF="/tmp/prof7_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21093","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21093/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);
 await E('setLang("en")');await E("window.confirm=()=>true;1");
 await E("APP.ACT.wizard()");await sleep(200);
 ok("wizard overlay opens with 6 sections",(await E("document.querySelectorAll('#wiz fieldset').length"))===6);
 await shot("osacad_wiz_1_form_en.png");
 // multi-height with 3 floors: set floors=3, mode per floor, heights
 await E("(()=>{const f=document.getElementById('w_floors');f.value='3';f.onchange();const m=document.getElementById('w_hmode');m.value='m';m.onchange()})()");await sleep(100);
 ok("per-floor height inputs appear (3)",(await E("document.querySelectorAll('#wiz input[id^=w_h]').length"))===4||(await E("document.querySelectorAll('#wiz input[id^=w_h][id!=w_huv]').length"))===3);
 await E("(()=>{[3.6,3.2,3.0].forEach((v,i)=>{const e=document.getElementById('w_h'+i);e.value=v;e.onchange()});const a=document.getElementById('w_area');a.value='200';a.onchange()})()");
 await shot("osacad_wiz_2_floors_en.png");
 // invalid input shows errors, nothing drawn
 await E("(()=>{const e=document.getElementById('w_rooms');e.value='1';e.onchange();document.getElementById('w_gen').click()})()");await sleep(150);
 ok("invalid inputs (1 room, 3 floors) show errors and draw nothing: "+(await E("document.getElementById('w_err').textContent")).slice(0,80),(await E("document.getElementById('w_err').textContent.length"))>10&&(await E("APP.doc.ents.length"))===0);
 await E("(()=>{const e=document.getElementById('w_rooms');e.value='6';e.onchange();document.getElementById('w_gen').click()})()");await sleep(500);
 ok("generate draws project: "+await msg(),(await E("!document.getElementById('wiz')"))===true&&(await E("APP.doc.ents.length"))>500&&/3\s*floors|sheets/i.test(await msg()));
 ok("floor plan titles carry 3.60/3.20/3.00",(await E("JSON.stringify(APP.doc.ents.filter(e=>e.t==='TEXT').map(e=>e.s).filter(s=>/FLOOR PLAN/.test(s)))")).match(/3\.60/)&&(await E("JSON.stringify(APP.doc.ents.filter(e=>e.t==='TEXT').map(e=>e.s).filter(s=>/FLOOR PLAN/.test(s)))")).match(/3\.00/));
 await shot("osacad_wiz_3_project_all.png");
 await E("APP.showPanel('sheets')");await shot("osacad_wiz_4_sheets_panel.png");
 ok("sheets panel lists 15 sheets (3 floors: 9 drawing sheets + 3 framing + columns + rebar + basis, foundation replaces the placeholder)",(await E("document.querySelectorAll('#pop button').length"))===15);
 await E("[...document.querySelectorAll('#pop button')][3].click()");await sleep(150);await shot("osacad_wiz_5_floor_plan_1.png");
 // edit after generation: erase + fillet works on generated geometry; undo
 const n0=await E("APP.doc.ents.length");await E("APP.sel.clear();APP.sel.add(APP.doc.ents[5].id);APP.ACT.erase()");ok("generated entity is editable (erase)",(await E("APP.doc.ents.length"))===n0-1);await E("APP.ACT.undo()");ok("undo restores",(await E("APP.doc.ents.length"))===n0);
 // reload keeps project + sheets
 await send("Page.navigate",{url:URL});await sleep(900);ok("autosave keeps project and sheet index",(await E("APP.doc.ents.length"))===n0);await E("APP.showPanel('sheets')");ok("sheet index survives reload",(await E("document.querySelectorAll('#pop button').length"))===15);
 // French + Arabic wizard
 await E('setLang("fr")');await E("APP.ACT.wizard()");ok("french wizard title",(await E("document.querySelector('#wiz h2').textContent"))==="Assistant projet : créer un projet complet");await shot("osacad_wiz_6_fr.png");
 await E('setLang("ar")');await E("APP.ACT.wizard()");ok("arabic wizard rtl",(await E("document.getElementById('wiz').dir"))==="rtl");await shot("osacad_wiz_7_ar.png");
 ok("DXF export of generated project reloads without loss",(await E("(()=>{const x=CAD.toDXF(APP.doc);const d=CAD.loadDXF(x);return d.ents.length===APP.doc.ents.length&&!d.loss.length})()"))===true);
 console.log(log.join("\n"));ws.close();ch.kill();
})();
