const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl4",PROF="/tmp/prof4_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21025","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21025/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:DL});
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.navigate",{url:URL});await sleep(1000);
 const mouse=async(t,x,y,extra={})=>send("Input.dispatchMouseEvent",Object.assign({type:t,x,y,button:"left",clickCount:1,pointerType:"mouse"},extra));
 const click=async(x,y)=>{await mouse("mousePressed",x,y);await mouse("mouseReleased",x,y)};


 const E=async x=>ev(x);const msg=()=>E("document.getElementById('msg').textContent");
 // RC99: saving asks for a name and then shows the pre-save check sheet; nothing is written until he
 // confirms both. Walk that flow so the bridge/download checks look at the real save path.
 const finishSave=async()=>{await sleep(200);
  if(await E("!!document.getElementById('expname')")){await E("document.querySelectorAll('#wiz button')[0].click();1");await sleep(1500);}
  if(await E("!!document.getElementById('chk_save')")){await E("document.getElementById('chk_save').click();1");await sleep(400);}};
 const cmd=async c=>E(`(()=>{document.getElementById("cmd").value=${JSON.stringify(c)};document.getElementById("run").click()})()`);
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(700);
 ok("default language is ar/rtl",(await E("document.documentElement.dir"))==="rtl");
 // translated errors + status + Enter label per language
 for(const [l,needle,enter] of [["ar","مفيش عنصر","تنفيذ"],["en","No entity","Enter"],["fr","Aucun objet","Entrée"]]){
   await E(`setLang("${l}")`);{const st0=await E("document.getElementById('stat').textContent");ok(l+" status line re-rendered immediately on switch (no draw call): "+st0,l==="en"?/ents:/.test(st0):(l==="ar"?/عناصر/.test(st0):/objets/.test(st0)));}await cmd("OFFSET 999 1");const m=await msg();ok(l+" engine error translated: "+m,m.includes(needle)&&!/no entity/.test(m));
   await cmd("FOO 1");const m2=await msg();ok(l+" unknown command translated: "+m2,!/unknown command/.test(m2)&&m2.includes("FOO"));
   ok(l+" Enter button = "+enter,(await E("document.getElementById('run').textContent"))===enter);
   await E("APP.draw()");const st=await E("document.getElementById('stat').textContent");ok(l+" status line localized: "+st,(l==="en"||!/ents:|sel:|tool:/.test(st)));
   await cmd("LINE 0,0 10,0");const o=await msg();ok(l+" OK prefix localized",!o.startsWith("OK:")||l==="en");await E("APP.doc.undo()");}
 // persistence
 await E('setLang("fr")');await send("Page.navigate",{url:URL});await sleep(700);
 {const st1=await E("document.getElementById('stat').textContent");ok("status line French right after reload: "+st1,/objets/.test(st1)&&!/ents:/.test(st1));}
 ok("language persists after reload (fr)",(await E("LANG"))==="fr"&&(await E("document.documentElement.dir"))==="ltr"&&(await E("document.getElementById('menubtn').click();document.getElementById('more_alltools').click();;document.getElementById('more_alltools').click();document.querySelector('#pop .ptitle').textContent"))==="Essentiel (chantier)");
 // alias dispatch + undo/redo
 await E("APP.doc.ents.length=0");const n0=await E("APP.doc.ents.length");
 await cmd("L 0,0 10,0");await cmd("PL 0,0 5,0 5,5");await cmd("C 5,3 2");ok("L, PL, C by alias create 3 entities",(await E("APP.doc.ents.length"))===n0+3);
 await cmd("U");ok("U undoes the circle",(await E("APP.doc.ents.length"))===n0+2);
 await E("APP.ACT.redo()");ok("redo restores it",(await E("APP.doc.ents.length"))===n0+3);
 await E("APP.ACT.undo();APP.ACT.undo()");ok("undo x2",(await E("APP.doc.ents.length"))===n0+1);await E("APP.ACT.redo();APP.ACT.redo()");
 // save/reload: autosave
 await E("autosaveNow();1");{let _st=0;for(let _i=0;_i<24&&_st!==3;_i++){await sleep(150);_st=await E("idbGet().then(s=>{try{return JSON.parse(s).e.length}catch(e){return 0}})");}ok("autosave wrote 3 entities to IndexedDB before the reload ("+_st+")",_st===3);}await send("Page.navigate",{url:URL});let _ne=0;for(let _i=0;_i<24&&_ne!==3;_i++){await sleep(250);_ne=await E("APP.doc.ents.length")}ok("autosave reload keeps 3 entities ("+_ne+")",_ne===3);
 // Android bridge mock: save + translated result, then reload DXF text
 await E(`window.__rec=[];window.__NOSIGN=1;window.AndroidBridge={save:(n,t)=>{__rec.push([n,t]);return "saved to Downloads/"+n}};setLang("ar");APP.saveDXF(false)`);await finishSave();
 const rec=JSON.parse(await E("JSON.stringify(__rec.map(r=>[r[0],r[1].length,r[1].slice(0,20)]))"));
 ok("bridge got drawing.dxf with DXF text "+JSON.stringify(rec),rec.length===1&&rec[0][0]==="drawing.dxf"&&rec[0][1]>500&&/SECTION/.test(rec[0][2]));
 const m3=await msg();ok("bridge result translated (ar): "+m3,m3.includes("تم الحفظ في")&&!m3.includes("saved to"));
 ok("saved DXF reloads with 3 entities, no loss",(await E("(()=>{const d=CAD.loadDXF(__rec[0][1]);return d.ents.length===3&&d.loss.length===0})()"))===true);
 await E(`window.__NOSIGN=1;window.AndroidBridge={save:()=>"SAVE FAILED: java.io.IOException"};setLang("fr");APP.saveDXF(false)`);await finishSave();const m4=await msg();ok("bridge failure translated (fr): "+m4,m4.startsWith("Échec"));
 await E(`window.__NOSIGN=1;window.AndroidBridge={save:()=>"REJECTED"};setLang("en");APP.saveDXF(false)`);await finishSave();ok("bridge REJECTED translated (en)",(await msg()).startsWith("Save rejected"));
 // lossy import -> confirm text translated
 await E(`window.__c=null;window.confirm=m=>{__c=m;return false};setLang("fr");
  const dx="0\\nSECTION\\n2\\nENTITIES\\n0\\nINSERT\\n8\\n0\\n2\\nBLK\\n10\\n0\\n20\\n0\\n0\\nENDSEC\\n0\\nEOF\\n";const d=CAD.loadDXF(dx);Object.assign(APP.doc,{ents:d.ents,layers:d.layers,raw:d.raw,loss:d.loss,unsupported:d.unsupported,nid:d.nid});APP.saveDXF(false)`);await finishSave();
 const cm=await E("__c");ok("loss confirm translated (fr): "+JSON.stringify(cm),cm&&!/kept verbatim|cannot be edited/.test(cm)&&/conservé/.test(cm));
 // small viewport (soft keyboard open): 412x400
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(600);
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:400,deviceScaleFactor:2,mobile:true});await sleep(600);await E("dispatchEvent(new Event('resize'))");await sleep(300);
 const g=JSON.parse(await E("(()=>{const r=id=>document.getElementById(id).getBoundingClientRect();return JSON.stringify({cv:r('cv').height,cmdBottom:r('cmdrow').bottom,bar:r('bar').height,vh:innerHeight})})()"));
 ok("small viewport: canvas >=150px and command row inside viewport "+JSON.stringify(g),g.cv>=150&&g.cmdBottom<=g.vh+1);
 await E("document.getElementById('menubtn').click();document.getElementById('more_alltools').click();");const ph=await E("document.getElementById('pop').getBoundingClientRect().height");ok("small viewport: modify popover "+ph+"px is a bounded sheet",ph<=0.9*(await E("innerHeight")));
 await shot("osacad_ui_small_keyboard.png");

 // blocks via the UI
 await E('setLang("en")');await E("APP.doc.ents.length=0;APP.doc.blocks={};APP.sel.clear();APP.draw()");
 await E("APP.ACT; (()=>{const d=APP.doc;d.line([0,0],[2,0]);d.line([2,0],[2,1]);d.circle([1,1],0.5)})()");
 await E("APP.sel.clear();APP.doc.ents.forEach(e=>APP.sel.add(e.id))");
 await E("APP.setTool('BLOCK')");await E("document.getElementById('cmd').value=''");await E("APP.tap(APP.view?[0,0]:[0,0])");
 ok("BLOCK without a name asks for the name: "+await msg(),/block name/i.test(await msg()));
 await E("document.getElementById('cmd').value='WALLB'");
 const sp=await E("(()=>{const v=APP.view();return [v.ox+0*v.s,v.oy-0*v.s]})()");await E("APP.tap(["+sp+"])");
 ok("BLOCK tool defines block WALLB and one insert",(await E("JSON.stringify([Object.keys(APP.doc.blocks),APP.doc.ents.map(e=>e.t)])"))==='[["WALLB"],["INSERT"]]');
 await E("APP.setTool('INSERT')");await E("document.getElementById('cmd').value='WALLB 2 90'");const sp2=await E("(()=>{const v=APP.view();return [v.ox+6*v.s,v.oy-0*v.s]})()");await E("APP.tap(["+sp2+"])");
 ok("INSERT tool places scaled+rotated insert",(await E("(()=>{const e=APP.doc.ents[1];return e&&e.t==='INSERT'&&e.s===2&&e.rot===90&&Math.abs(e.p[0]-6)<0.5})()"))===true);
 await E("APP.sel.clear();APP.setTool('SELECT')");
 await E("APP.sel.add(APP.doc.ents[1].id);APP.ACT.explode()");
 ok("EXPLODE turns the selected insert into 3 entities: "+await msg(),(await E("APP.doc.ents.length"))===4&&/Exploded/.test(await msg()));
 await E("document.getElementById('cmd').value='MIRROR 1 0,0 1,0';document.getElementById('run').click()");
 await E('setLang("fr")');await E("APP.sel.clear();APP.ACT.explode()");
 ok("french explode-without-insert message: "+await msg(),/Sélectionnez/.test(await msg()));
 await E('setLang("en")');await E("APP.doc.ents.length=0;APP.doc.blocks={};APP.doc.line([0,0],[1,1]);APP.doc.cmd('BLOCK Q 0,0 '+APP.doc.ents[0].id);APP.doc.cmd('INSERT Q 3,3')");
 await E("APP.saveDXF(false)");await sleep(300);
 await shot("osacad_ui_blocks.png");
 console.log(log.join("\n"));ws.close();ch.kill();
})();
