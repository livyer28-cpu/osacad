const { spawn } = require("child_process"), fs = require("fs");
const DL="/tmp/dl_xss",PROF="/tmp/prof_xss_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+(process.env.CADHTML||(__dirname+"/cad.html")),sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21099","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21099/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:DL});
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.navigate",{url:URL});await sleep(1000);
 const E=async x=>ev(x);const msg=()=>E("document.getElementById('msg').textContent");
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));1");await send("Page.navigate",{url:URL});await sleep(800);await E('setLang("en")');
 await E("window.__pwn=0;window.confirm=()=>true;1");
 const L1="<img src=x onerror=window.__pwn=1>", T1="\"><svg onload=window.__pwn=2>", B1="<script>window.__pwn=3</script>";
 // hand-crafted hostile DXF: hostile layer name in the LAYER table, hostile TEXT value, hostile BLOCK name (must be refused by the import filter)
 const dxf=[
  "0","SECTION","2","TABLES","0","TABLE","2","LAYER","5","2","100","AcDbSymbolTable","70","2",
  "0","LAYER","5","10","100","AcDbSymbolTableRecord","100","AcDbLayerTableRecord","2",L1,"70","0","62","1","6","CONTINUOUS",
  "0","ENDTAB","0","ENDSEC",
  "0","SECTION","2","BLOCKS",
  "0","BLOCK","5","20","100","AcDbEntity","8","0","100","AcDbBlockBegin","2",B1,"70","0","10","0","20","0","30","0","3",B1,"1","",
  "0","LINE","5","21","100","AcDbEntity","8","0","100","AcDbLine","10","0","20","0","30","0","11","1","21","1","31","0",
  "0","ENDBLK","5","22","100","AcDbEntity","8","0","100","AcDbBlockEnd",
  "0","ENDSEC",
  "0","SECTION","2","ENTITIES",
  "0","LINE","5","30","100","AcDbEntity","8",L1,"100","AcDbLine","10","0","20","0","30","0","11","5","21","0","31","0",
  "0","CIRCLE","5","31","100","AcDbEntity","8",L1,"100","AcDbCircle","10","2","20","2","30","0","40","1",
  "0","TEXT","5","32","100","AcDbEntity","8",L1,"100","AcDbText","10","1","20","4","30","0","40","0.3","1",T1,"100","AcDbText",
  "0","TEXT","5","33","100","AcDbEntity","8","0","100","AcDbText","10","1","20","6","30","0","40","0.3","1","'+(window.__pwn=4)+'","100","AcDbText",
  "0","INSERT","5","34","100","AcDbEntity","8","0","100","AcDbBlockReference","2",B1,"10","0","20","8","30","0","41","1","42","1","43","1",
  "0","ENDSEC","0","EOF",""].join("\n");
 ok("hostile DXF carries the payloads",dxf.indexOf("window.__pwn=1")>0&&dxf.indexOf("window.__pwn=2")>0&&dxf.indexOf("window.__pwn=3")>0);
 await E("(()=>{const f=new File(["+JSON.stringify(dxf)+"],'evil.dxf');document.getElementById('file').onchange({target:{files:[f],value:''}})})()");await sleep(900);
 const ne=await E("APP.doc.ents.length");
 ok("hostile drawing opened (entities loaded: "+ne+")",ne>=4);
 ok("hostile layer name kept as data",(await E("Object.keys(APP.doc.layers).some(n=>n.indexOf('window.__pwn=1')>0)"))===true);
 ok("hostile block name refused by the import filter",(await E("Object.keys(APP.doc.blocks||{}).length"))===0&&(await E("APP.doc.loss.some(x=>x.indexOf('BLOCKS not editable')>=0)"))===true);
 // detector: only genuinely injected things count - the app's own inline scripts never run __pwn, so any script whose source mentions __pwn, any img[src=x], any svg[onload], any [onerror]/[onload] attribute, or window.__pwn!=0 means injection
 const clean=async what=>{await sleep(250);const bad=await E("(()=>{let s=0;document.querySelectorAll('script').forEach(e=>{if(e.textContent.indexOf('__pwn')>=0)s++});return s+'|'+document.querySelectorAll('img[src=\"x\"]').length+'|'+document.querySelectorAll('svg[onload]').length+'|'+document.querySelectorAll('[onerror],[onload]').length+'|'+window.__pwn})()");ok(what+": no injected element, no script ran ("+bad+")",/^0\|0\|0\|0\|0$/.test(bad))};
 await clean("after opening");
 ok("import-notes popup shows the hostile block name as plain text",(await E("(()=>{const w=document.getElementById('wiz');return w?w.textContent.indexOf('window.__pwn=3')>=0:false})()"))===true);
 await clean("import-notes popup open");
 await E("(()=>{const w=document.getElementById('wiz');const b=w&&[...w.querySelectorAll('button')].pop();if(b)b.onclick();return 1})()");
 for(const k of ["layers","levels","props","sheets"]){await E("APP.showPanel&&APP.showPanel('"+k+"');1");await clean("panel "+k)}
 await E("APP.showPanel&&APP.showPanel('layers');1");await sleep(250);
 ok("layers panel lists the hostile name as text",(await E("(()=>{const w=document.body.textContent;return w.indexOf('<img src=x onerror=window.__pwn=1>')>=0})()"))===true);
 await E("(()=>{APP.sel&&APP.sel.clear&&APP.sel.clear();const t=APP.doc.ents.find(e=>e.t==='TEXT'&&e.s.indexOf('__pwn=2')>0);if(t&&APP.sel)APP.sel.add(t.id);return 1})()");
 await E("APP.showPanel&&APP.showPanel('props');1");await clean("props with the hostile text selected");
 await E("APP.draw();1");await clean("after redraw");
 await E("(()=>{const c=document.getElementById('cmd');if(c){c.value='<img src=x onerror=window.__pwn=5>';c.dispatchEvent(new Event('input'));}return 1})()");await clean("command bar with hostile text typed");
 // save-as path: hostile layer names go back out through toDXF as plain DXF text (never HTML)
 // save-as path: a doc with import losses is blocked from saving until acknowledged (correct behaviour); with allowLoss the hostile names go back out as plain DXF text (never HTML)
 const blk=await E("(()=>{try{CAD.toDXF(APP.doc);return 'notblocked'}catch(e){return e.message}})()");
 ok("save is blocked while import losses are unacknowledged",/would lose data/.test(String(blk)));
 const out=await E("CAD.toDXF(APP.doc,{allowLoss:true})");
 ok("saved DXF carries the hostile name as plain text",(typeof out==="string")&&out.indexOf("<img src=x onerror=window.__pwn=1>")>0);
 // handover and report builders escape user fields
 const ho=await E("typeof hoHtml==='function'?hoHtml({project:"+JSON.stringify(L1)+",area:"+JSON.stringify(T1)+",work:"+JSON.stringify(B1)+",date:'d',result:'ok',notes:\"'+(window.__pwn=4)+'\",inspector:"+JSON.stringify(L1)+",contractor:"+JSON.stringify(T1)+",sigA:[],sigB:[]}):'nofn'");
 ok("handover HTML escapes hostile fields",typeof ho==="string"&&ho!=="nofn"?(ho.indexOf("<img src=x")<0&&ho.indexOf("<script>window")<0&&ho.indexOf("&lt;img")>0):false);
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
