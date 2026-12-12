const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl5",PROF="/tmp/prof5_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21072","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21072/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 await E('setLang("en")');await E("APP.snapOff&&0");
 // scene: room on layer WALLS, door block
 await E("(()=>{const d=APP.doc;d.cmd('LAYER WALLS 1');d.cmd('PLINE 0,0 8,0 8,6 0,6 c'.replace(' c',''));d.cmd('LINE 0,6 0,0');d.cmd('LAYER DOORS 3');d.cmd('LINE 0,0 1,0');d.cmd('ARC 0,0 1 0 90');const ids=d.ents.slice(-2).map(e=>e.id).join(',');d.cmd('BLOCK DOOR 0,0 '+ids);d.cmd('INSERT DOOR 1,0 1 0');d.cmd('INSERT DOOR 8,3 1.5 90');APP.fit();APP.draw()})()");
 await sleep(200);
 ok("scene has 2 door inserts + room",(await E("APP.doc.ents.filter(e=>e.t==='INSERT').length"))===3||(await E("APP.doc.ents.filter(e=>e.t==='INSERT').length"))===2);
 const n0=await E("APP.doc.ents.length");
 await shot("osacad_scene_1_inserts.png");
 // tap-select the rotated insert via a point on its geometry, then explode via button action
 const pt=await E("(()=>{const v=APP.view();const w=[8,3.75];return [v.ox+w[0]*v.s,v.oy-w[1]*v.s]})()");
 await E("APP.setTool('SELECT')");await E("APP.tap(["+pt+"])");
 const sel1=await E("APP.sel.size");
 await shot("osacad_scene_2_selected.png");
 await E("APP.ACT.explode()");await sleep(150);
 ok("explode: selection of an insert by tap ("+sel1+") then explode adds entities",sel1>=1&&(await E("APP.doc.ents.length"))>n0-1+1);
 ok("explode message: "+await msg(),/Exploded/.test(await msg()));
 // arc angles survive explode + rotation: exploded arc must be a real ARC with centre at insert point
 ok("exploded arc centre at insertion point (8,3) a0=90 a1=180",(await E("(()=>{const a=APP.doc.ents.find(e=>e.t==='ARC'&&Math.abs(e.c[0]-8)<1e-6&&Math.abs(e.c[1]-3)<1e-6);return !!a&&Math.abs(a.r-1.5)<1e-6&&Math.abs(a.a0-90)<1e-6&&Math.abs(a.a1-180)<1e-6})()"))===true);
 await shot("osacad_scene_3_exploded.png");
 // layers panel: hide WALLS
 await E("APP.showPanel('layers')");await shot("osacad_scene_4_layers_panel.png");
 await E("(()=>{const b=[...document.querySelectorAll('#pop .frow')].find(r=>r.textContent.indexOf('WALLS')>=0);b.children[2].click()})()");await sleep(150);
 ok("layer WALLS hidden via panel",(await E("APP.doc.layers.WALLS.off"))===true);
 await E("APP.closePop()");await shot("osacad_scene_5_walls_hidden.png");
 // properties panel
 await E("(()=>{const b=[...document.querySelectorAll('#pop .frow')];})()");
 await E("APP.doc.layerSet('WALLS',{off:false});APP.draw();APP.sel.clear();APP.doc.ents.filter(e=>e.t==='PLINE').forEach(e=>APP.sel.add(e.id));APP.showPanel('props')");await shot("osacad_scene_6_props.png");
 await E("[...document.querySelectorAll('#pop button')].filter(b=>b.style.background&&b.getAttribute('aria-label')==='color 5')[0].click()");
 ok("props panel colour 5 applied to the polyline",(await E("APP.doc.ents.filter(e=>e.t==='PLINE').every(e=>e.col===5)"))===true);
 await E('setLang("fr")');await E("APP.showPanel('layers')");
 ok("layers panel French",(await E("document.querySelector('#pop .ptitle').textContent"))==="Calques");
 await E('setLang("ar")');await E("APP.showPanel('props')");
 ok("props panel Arabic",(await E("document.querySelector('#pop .ptitle').textContent"))==="خصائص المحدد");
 await E("APP.closePop()");
 // DXF out with everything
 ok("scene exports valid DXF and reloads",(await E("(()=>{const x=CAD.toDXF(APP.doc);const d=CAD.loadDXF(x);return d.ents.length===APP.doc.ents.length&&!d.loss.length})()"))===true);
 console.log(log.join("\n"));ws.close();ch.kill();
})();
