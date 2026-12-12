const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl9",PROF="/tmp/prof9_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21071","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21071/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 await E(`(()=>{const d=APP.doc;d.cmd('LAYER W 1');d.cmd('LINE 0,0 6,0');d.cmd('LINE 6,0 6,4');d.cmd('LINE 6,4 0,4');d.cmd('LINE 0,4 0,0');
  d.cmd('LAYER S 4');const id=d.pline([[10,0],[14,0],[14,2],[10,2]],true);d.get(id).bul=[0,1,0,1];
  d.cmd('LAYER J 3');d.cmd('LINE 0,7 3,7');d.cmd('LINE 3,7 3,9');d.cmd('LINE 3,9 0,9');APP.fit();APP.draw()})()`);
 const S=async(x,y)=>E("(()=>{const v=APP.view();return [v.ox+("+x+")*v.s,v.oy-("+y+")*v.s]})()");
 const tap=async(x,y)=>{const p=await S(x,y);await E("APP.tap(["+p+"])")};
 await shot("osacad_ed_1_before.png");
 // STRETCH: window around the right edge (x=6), move by +3
 await E("APP.setTool('STRETCH')");await tap(5,-1);await tap(7,5);await tap(6,2);await tap(9,2);
 ok("STRETCH by 4 taps moves right edge: "+await msg(),(await E("(()=>{const l=APP.doc.ents.filter(e=>e.t==='LINE'&&e.layer==='W');return l.filter(e=>Math.abs(e.a[0]-9)<0.2||Math.abs(e.b[0]-9)<0.2).length>=3})()"))===true);
 // EXPLODE the polyline
 await E("APP.setTool('SELECT');APP.sel.clear();APP.doc.ents.filter(e=>e.t==='PLINE').forEach(e=>APP.sel.add(e.id));APP.ACT.explode()");
 ok("EXPLODE polyline by button: "+await msg(),(await E("APP.doc.ents.filter(e=>e.layer==='S').map(e=>e.t).sort().join()"))==="ARC,ARC,LINE,LINE");
 // JOIN the three J lines
 await E("APP.sel.clear();APP.doc.ents.filter(e=>e.layer==='J').forEach(e=>APP.sel.add(e.id));APP.ACT.join()");
 ok("JOIN 3 lines into one polyline: "+await msg(),(await E("APP.doc.ents.filter(e=>e.layer==='J').map(e=>e.t).join()"))==="PLINE");
 await E("APP.sel.clear();APP.draw()");await shot("osacad_ed_2_after.png");
 await E('setLang("fr")');await E("APP.sel.clear();APP.ACT.join()");ok("join message in French: "+await msg(),/au moins deux/.test(await msg()));
 await E('setLang("ar")');await E("APP.sel.clear();APP.ACT.join()");ok("join message in Arabic",/حدد خطين/.test(await msg()));
 ok("DXF reload no loss",(await E("(()=>{const d=CAD.loadDXF(CAD.toDXF(APP.doc));return d.ents.length===APP.doc.ents.length&&!d.loss.length})()"))===true);
 console.log(log.join("\n"));ws.close();ch.kill();
})();
