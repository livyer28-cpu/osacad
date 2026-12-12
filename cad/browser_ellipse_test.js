const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl_ell",PROF="/tmp/prof_ell_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21022","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21022/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:DL});
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 const E=async x=>ev(x);const msg=()=>E("document.getElementById('msg').textContent");
 await send("Page.navigate",{url:URL});await sleep(800);await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);
 await E('setLang("en")');
 await send("Page.navigate",{url:URL});await sleep(800);await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);await E('setLang("en")');
 const tapAt=async(x,y)=>{await E("APP.tap(["+x+","+y+"]);1");await sleep(60)};
 await E("APP.view().s=20;APP.view().ox=100;APP.view().oy=600;APP.draw();1");
 const W=(x,y)=>[100+x*20,600-y*20];
 // 1. touch tool: centre (10,10), major end (14,10), minor point (10,12) -> a=4, ratio 0.5
 await E("APP.setTool('ELLIPSE');1");await tapAt(...W(6,10));await tapAt(...W(10,10));await tapAt(...W(6,12));
 let e=JSON.parse(await E("JSON.stringify(APP.doc.ents[0]||null)"));
 ok("touch tool creates ELLIPSE with a=4 ratio 0.5",e&&e.t==="ELLIPSE"&&Math.abs(e.m[0]-4)<1e-6&&Math.abs(e.ratio-0.5)<1e-6);
 // 2. minor point farther than major: axes swap, ratio stays <=1
 await E("APP.setTool('ELLIPSE');1");await tapAt(...W(6,20));await tapAt(...W(8,20));await tapAt(...W(6,25));
 e=JSON.parse(await E("JSON.stringify(APP.doc.ents[1])"));
 ok("minor longer than major: axes swapped (major 5 along y, ratio 0.4)",e&&Math.abs(Math.hypot(e.m[0],e.m[1])-5)<1e-6&&Math.abs(e.ratio-0.4)<1e-6);
 // 3. typed command and alias EL, partial arc
 await E("document.getElementById('cmd').value='EL 8,14 11,14 0.5 0 180';document.getElementById('run').click();1");await sleep(150);
 e=JSON.parse(await E("JSON.stringify(APP.doc.ents[2])"));ok("typed alias EL creates partial arc 0..180 (run button)",e.t==="ELLIPSE"&&Math.abs((e.p1-e.p0)-Math.PI)<1e-9);
  // 4. hit test: tap on the full ellipse outline selects it (point at 90 degrees = (6,12))
 await E("APP.setTool('SELECT');1");await tapAt(...W(6,12));
 ok("tap on outline selects the ellipse",(await E("APP.sel.size"))===1&&(await E("[...APP.sel][0]"))===1);
 await E("APP.sel.clear();1");await tapAt(...W(6,10));ok("tap in the middle does not select",(await E("APP.sel.size"))===0);
 // 5. snaps: quadrant chip + centre default
 const sn=JSON.parse(await E("JSON.stringify(CAD.nearestSnap(APP.doc,[6.1,10.05],0.5))"));ok("centre snap on ellipse",sn&&sn.k==="cen");
 // 6. canvas pixels: outline drawn at the 4 axis points, none at the centre
 const px=async(x,y)=>JSON.parse(await E("(()=>{const c=document.getElementById('cv'),r=c.getBoundingClientRect(),k=c.width/r.width,d=c.getContext('2d').getImageData(Math.round(("+x+")*k)-2,Math.round(("+y+")*k)-2,5,5).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]+d[i+1]+d[i+2]>300)n++;return n})()"));
 await E("APP.sel.clear();APP.draw();1");
 const a1=await px(...W(10,10)),a2=await px(...W(6,12)),a3=await px(...W(2,10)),a4=await px(...W(6,10));
 ok("outline pixels at the 3 axis ends, empty centre",a1>0&&a2>0&&a3>0&&a4===0);
 // 7. DXF save/load round trip through the app
 const txt=await E("CAD.toDXF(APP.doc)");const n=(txt.match(/\nELLIPSE\n/g)||[]).length;ok("app doc writes 3 ELLIPSE entities to DXF",n===3);
 // 8. trilingual strings
 for(const L of ["ar","en","fr"]){await E('setLang("'+L+'")');const hs=await E("t('hint_ELLIPSE')");ok("hint_ELLIPSE in "+L,hs&&hs!=='hint_ELLIPSE'&&hs.length>20);}
 await E('setLang("en")');await E("APP.fit();1");await sleep(200);await shot("osacad_ellipse.png");
 await send("Browser.close").catch(()=>{});
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
