const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl32",PROF="/tmp/prof32_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21040","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21040/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:DL});
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 const E=async x=>ev(x);const msg=()=>E("document.getElementById('msg').textContent");
 await send("Page.navigate",{url:URL});await sleep(800);await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('bldgen_joy','0')");await send("Page.navigate",{url:URL});await sleep(800);
 await E('setLang("en")');
 await send("Page.navigate",{url:URL});await sleep(800);await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('bldgen_joy','0')");await send("Page.navigate",{url:URL});await sleep(800);await E('setLang("en")');
 const tapAt=async(x,y)=>{await E("APP.tap(["+x+","+y+"]);1");await sleep(60)};
 await E("APP.view().s=20;APP.view().ox=100;APP.view().oy=600;APP.draw();1");
 const W=(x,y)=>[100+x*20,600-y*20];


 await E("document.getElementById('dock').style.pointerEvents='none';1");
 const RT=await E("(()=>{const r=document.getElementById('cv').getBoundingClientRect();return [r.left,r.top]})()");const touch=async(type,x,y)=>send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[{x:x+RT[0],y:y+RT[1],id:1}]});
 const lastLine=async()=>JSON.parse(await E("JSON.stringify((()=>{const l=APP.doc.ents.filter(e=>e.t==='LINE');const e=l[l.length-1];return [e.a,e.b]})())"));
 const near=(p,x,y,tol=1e-6)=>Math.abs(p[0]-x)<tol&&Math.abs(p[1]-y)<tol;
 // snap bar
 const bar=await E("Array.from(document.querySelectorAll('#snapbar button')).map(b=>b.textContent+(b.classList.contains('on')?'*':'')).join('|')");
 ok("snap bar has 13 chips (snap, stick, polar, 9 kinds): "+bar,(await E("document.querySelectorAll('#snapbar button').length"))===13);
 await E("document.querySelector('#snapbar button[data-sb=qua]').click();1");
 ok("tapping the quadrant chip turns it on",(await E("snapTypes.has('qua')"))===true&&(await E("document.querySelector('#snapbar button[data-sb=qua]').classList.contains('on')"))===true);
 await E("document.querySelector('#dk_ortho').click();1");ok("ortho chip works",(await E("orthoOn"))===true);await E("document.querySelector('#dk_ortho').click();1");
 await E("APP.doc.cmd('CIRCLE 10,10 4');APP.view().s=20;APP.view().ox=100;APP.view().oy=600;APP.draw();1");
 // markers: each kind draws without error
 const mk=await E("(()=>{const c=document.createElement('canvas').getContext('2d');try{['end','mid','cen','int','qua','per','tan','ext','nea','zzz'].forEach(k=>drawMarker(c,[50,50],k));return 'ok'}catch(e){return String(e)}})()");ok("all 9 marker glyphs draw: "+mk,mk==='ok');
 // long-press precision with a finger: hold near quadrant (14,10) at screen (380+9, 400+7)
 await E("APP.setTool('LINE');1");await tapAt(...W(2,10));
 const fx=100+14*20+9,fy=600-10*20+7;
 await touch("touchStart",fx-40,fy+30);await sleep(550);
 ok("long press enters precision mode",(await E("!!(g&&g.prec)"))===true);
 await touch("touchMove",fx,fy);await sleep(80);
 ok("while held, hover shows quadrant snap",(await E("hover&&hover.k"))==='"qua"'||(await E("hover&&hover.k"))==="qua");
 await shot("osacad_touch_loupe.png");
 const n0=await E("APP.doc.ents.length");
 await touch("touchEnd");await sleep(150);
 const l=await lastLine();ok("release commits the point snapped to quadrant: "+JSON.stringify(l[1]),near(l[1],14,10)&&(await E("APP.doc.ents.length"))===n0+1);
 ok("loupe state cleared after release",(await E("!(g&&g.prec)"))===true);
 // short tap still works, drag still pans
 const ox=await E("view.ox");await touch("touchStart",200,300);await sleep(40);
 ok("hold-gate: no loupe the instant the finger lands",(await E("!(g&&g.prec)"))===true);
 await sleep(260);ok("hold-gate: loupe appears after a short hold within slop",(await E("!!(g&&g.prec)"))===true);
 await touch("touchMove",240,300);await sleep(60);ok("after the hold, one-finger drag moves the pick point, not the view",(await E("view.ox"))===ox);
 await touch("touchEnd");await sleep(100);
 const n2=await E("APP.doc.ents.length");await touch("touchStart",200,300);await sleep(30);await touch("touchMove",230,300);await touch("touchMove",260,300);await sleep(300);
 ok("hold-gate: a quick drag pans (no loupe, no point) with a tool active",(await E("!(g&&g.prec)"))===true&&(await E("view.ox"))>ox);
 await touch("touchEnd");await sleep(100);ok("quick drag drew nothing",(await E("APP.doc.ents.length"))===n2);await E("APP.view().ox=100;1");
 ok("ldNum refuses ambiguous 1,500, takes 1,5 and Arabic decimal",(await E("String(ldNum('1,500'))"))==="NaN"&&(await E("ldNum('1,5')"))===1.5&&(await E("ldNum('\u0661\u066b\u0665')"))===1.5&&(await E("String(ldNum('\u0661\u066c\u0665\u0660\u0660'))"))==="NaN");
 await E("localStorage.setItem('osacad_loupe','off');1");const n1=await E("APP.doc.ents.length");
 await touch("touchStart",200,300);await sleep(60);ok("magnifier off: no loupe on finger down",(await E("!(g&&g.prec)"))===true);
 await touch("touchMove",240,300);await touch("touchMove",280,300);await touch("touchEnd");await sleep(100);
 ok("magnifier off: quick drag pans the view and draws nothing",(await E("view.ox"))>ox&&(await E("APP.doc.ents.length"))===n1);
 await E("localStorage.removeItem('osacad_loupe');1");
 await send("Browser.close").catch(()=>{});
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
