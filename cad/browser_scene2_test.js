const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl6",PROF="/tmp/prof6_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21070","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21070/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 await E('setLang("en")');await E("document.getElementById('cmd').blur()");
 await E(`(()=>{const d=APP.doc;d.cmd('LAYER W 1');d.cmd('LINE 0,0 6,0');d.cmd('LINE 0,0 0,6');d.cmd('LINE 8,0 14,0');d.cmd('LINE 8,0 8,6');
  d.cmd('LAYER S 4');const id=d.pline([[16,0],[20,0],[20,2],[16,2]],true);d.get(id).bul=[0,1,0,1];
  d.cmd('LAYER Q 3');d.cmd('LINE 0,9 1,9');d.cmd('LINE 1,9 1,10');APP.fit();APP.draw()})()`);
 const S=async(x,y)=>E("(()=>{const v=APP.view();return [v.ox+("+x+")*v.s,v.oy-("+y+")*v.s]})()");
 const tap=async(x,y)=>{const p=await S(x,y);await E("APP.tap(["+p+"])")};
 await shot("osacad_ops_1_before.png");
 // FILLET by taps
 await E("APP.setTool('FILLET')");await E("document.getElementById('cmd').value='1.5'");await tap(4,0);await tap(0,4);
 ok("FILLET by taps: "+await msg(),(await E("APP.doc.ents.filter(e=>e.t==='ARC'&&Math.abs(e.r-1.5)<1e-9&&Math.abs(e.c[0]-1.5)<1e-9&&Math.abs(e.c[1]-1.5)<1e-9).length"))===1);
 // CHAMFER by taps
 await E("APP.setTool('CHAMFER')");await E("document.getElementById('cmd').value='1.2'");await tap(12,0);await tap(8,4);
 ok("CHAMFER by taps",(await E("APP.doc.ents.some(e=>e.t==='LINE'&&Math.abs(e.a[0]-9.2)<1e-6&&Math.abs(e.a[1]-0)<1e-6&&Math.abs(e.b[0]-8)<1e-6&&Math.abs(e.b[1]-1.2)<1e-6||e.t==='LINE'&&Math.abs(e.b[0]-9.2)<1e-6&&Math.abs(e.a[0]-8)<1e-6&&Math.abs(e.a[1]-1.2)<1e-6)"))===true);
 // OFFSET of the arc polyline by tap (outside)
 await E("APP.setTool('OFFSET')");await tap(18,0);await tap(18,-0.6);
 ok("OFFSET of arc polyline by taps (outward 0.6, exact area): "+await msg(),(await E("(()=>{const p=APP.doc.ents.filter(e=>e.t==='PLINE');if(p.length!==2)return false;return Math.abs(CAD.plArea(p[1])-(4*3.2+Math.PI*1.6*1.6))<1e-6})()"))===true);
 // ARRAY by button action on the small L
 await E("APP.sel.clear();APP.doc.ents.filter(e=>e.layer==='Q').forEach(e=>APP.sel.add(e.id));document.getElementById('cmd').value='2 3 2 2'");await E("APP.ACT.array()");
 ok("ARRAY 2x3 of 2 lines: "+await msg(),(await E("APP.doc.ents.filter(e=>e.layer==='Q').length"))===12);
 await E("APP.sel.clear();APP.draw()");await shot("osacad_ops_2_after.png");
 // error path translated: fillet radius too large, French
 await E('setLang("fr")');await E("APP.setTool('FILLET')");await E("document.getElementById('cmd').value='99'");await tap(4,0);await tap(0,4);
 ok("fillet too large French: "+await msg(),/trop grand/.test(await msg()));
 await E('setLang("en")');
 ok("scene exports DXF and reloads without loss",(await E("(()=>{const x=CAD.toDXF(APP.doc);const d=CAD.loadDXF(x);return d.ents.length===APP.doc.ents.length&&!d.loss.length})()"))===true);
 console.log(log.join("\n"));ws.close();ch.kill();
})();
