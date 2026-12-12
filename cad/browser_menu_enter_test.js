const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl31",PROF="/tmp/prof31_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21049","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21049/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:DL});
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 const E=async x=>ev(x);const msg=()=>E("document.getElementById('msg').textContent");
 await send("Page.navigate",{url:URL});await sleep(800);await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);
 await E(`window.__err=[];addEventListener('error',e=>__err.push(e.message));window.T=(x,y)=>{const v=APP.view();APP.tap([v.ox+x*v.s,v.oy-y*v.s]);};window.TY=s=>{const i=document.getElementById('cmd');i.value=s;document.getElementById('run').click();};APP.doc.cmd('LINE 0,0 10,0');APP.fit();1`);await sleep(200);
 // menu
 await E("document.getElementById('menubtn').click()");
 ok("menu opens with 5 titled sections + settings",(await E("document.querySelectorAll('#pop .ptitle').length"))>=6);
 await E("APP.closePop()");
 // typed values kept and consumed
 await E("APP.setTool('TEXT');1");await E("TY('Room 1')");ok("TEXT value kept in field",(await E("document.getElementById('cmd').value"))==="Room 1"&&(await E("APP.tool"))==="TEXT");
 await E("T(3,3)");ok("TEXT tap uses typed text",(await E("APP.doc.ents.filter(e=>e.t==='TEXT').pop().s"))==="Room 1");
 await E("APP.setTool('POLYGON');1");await E("TY('5')");await E("T(3,6);T(5,6)");ok("POLYGON typed 5 sides",(await E("APP.doc.ents.filter(e=>e.t==='PLINE').pop().pts.length"))===5);
 // Enter
 await E("APP.setTool('LINE');T(1,1);1");ok("fab visible with a tool",(await E("getComputedStyle(document.getElementById('fab')).display"))!=="none");
 await E("document.getElementById('fab_enter').click()");ok("fab Enter ends tool",(await E("APP.tool"))==="SELECT"&&(await E("getComputedStyle(document.getElementById('fab')).display"))==="none");
 await E("document.getElementById('cmd').value='';APP.setTool('PLINE');T(1,5);T(4,5);T(4,7);1");const n0=await E("APP.doc.ents.length");await E("document.getElementById('run').click()");
 ok("PLINE 3 pts + empty cmd-bar Enter cancels without commit",(await E("APP.doc.ents.length"))===n0&&(await E("APP.tool"))==="SELECT");
 await E("APP.setTool('HATCH');T(1,1);T(3,1);T(3,3);1");const n1=await E("APP.doc.ents.length");await E("document.getElementById('fab_close').click()");ok("HATCH 3 pts + explicit close commits",(await E("APP.doc.ents.length"))===n1+1&&(await E("APP.tool"))==="SELECT");
 const n2=await E("APP.doc.ents.length");await E("APP.setTool('PLINE');T(1,9);T(4,9);T(4,10);1");await E("document.getElementById('fab_enter').click()");ok("Cancel button discards uncommitted PLINE, keeps geometry, returns to select",(await E("APP.doc.ents.length"))===n2&&(await E("APP.tool"))==="SELECT");
 await E("APP.setTool('PLINE');T(1,9);T(4,9);T(4,10);1");await E("document.getElementById('fab_done').click()");ok("explicit Finish commits the PLINE",(await E("APP.doc.ents.length"))===n2+1&&(await E("APP.tool"))==="SELECT");
 await E("TY('C')");await E("APP.setTool('SELECT');1");await E("document.getElementById('run').click()");ok("idle empty Enter does nothing (no repeat)",(await E("APP.tool"))==="SELECT");
 // layer feedback
 await E("APP.setTool('SELECT');APP.showPanel('layers');document.querySelector('#pop input').value='bad name!';[...document.querySelectorAll('#pop button')].pop().click()");ok("invalid layer name gives feedback",(await msg()).length>5);
 // zoom
 await E("APP.closePop();document.querySelector('#dock [data-dk=view]').click()");await sleep(100);await E("document.querySelector('#tray [data-id=zin]').click()");const s1=(await E("APP.view().s"));await E("document.querySelector('#dock [data-dk=view]').click()");await sleep(100);await E("document.querySelector('#tray [data-id=zout]').click()");const s2=await E("APP.view().s");ok("zoom + then - changes scale back",s1>s2&&Math.abs(s1/s2-1.5)<2);
 await E("cv.setPointerCapture=()=>{};cv.releasePointerCapture=()=>{};window.__r=cv.getBoundingClientRect();window.PE=(t,id,x,y)=>cv.dispatchEvent(new PointerEvent(t,{pointerId:id,clientX:x,clientY:y+__r.top,pointerType:'touch',bubbles:true,isPrimary:id===1}));1");
 await E("PE('pointerdown',1,150,300);PE('pointerdown',2,250,300);PE('pointermove',1,100,300);PE('pointermove',2,300,300);PE('pointerup',2,300,300);1");const a=await E("APP.view().ox");await E("PE('pointermove',1,101,300);1");const b=await E("APP.view().ox");await E("PE('pointerup',1,101,300);1");ok("no view jump after lifting one finger of a pinch (dx="+(b-a).toFixed(2)+")",Math.abs(b-a)<3);
 await E("for(let i=0;i<120;i++){cv.dispatchEvent(new WheelEvent('wheel',{deltaY:-100,clientX:200,clientY:300,bubbles:true,cancelable:true}))}1");ok("zoom-in clamped",(await E("APP.view().s"))<=1e6+1);
 await E("for(let i=0;i<400;i++){cv.dispatchEvent(new WheelEvent('wheel',{deltaY:100,clientX:200,clientY:300,bubbles:true,cancelable:true}))}1");ok("zoom-out clamped >= 1e-5",(await E("APP.view().s"))>=1e-5-1e-9);
 await E("APP.doc.cmd('LINE 0,0 1e-9,0');1");await E("APP.fit();1");ok("fit/zoom-window on a tiny extent stays clamped",(await E("APP.view().s"))<=1e6+1);
 await E("document.querySelector('.snapdk').click();1");await sleep(800);const sb=await E("(()=>{const b=document.getElementById('snapbar');const n=[...b.children].filter(x=>getComputedStyle(x).visibility==='visible').length;const inside=[...b.children].every(x=>{const r=x.getBoundingClientRect();return r.left>=-1&&r.right<=innerWidth+1&&r.top>=-1&&r.bottom<=innerHeight+1});window.__r=[...b.children].map(x=>{const r=x.getBoundingClientRect();return [r.left|0,r.top|0,r.right|0,r.bottom|0,innerWidth,innerHeight].join('/')}).join(' ');document.body.classList.remove('snapfan');return n+'|'+inside+'|'+window.__r})()");ok("snap modes fan out from the rail icon, all 12 visible and inside the screen (RC56 replaces the scrolling strip): "+sb,sb.startsWith('12|true'));
 await E("APP.doc.ents.length=0;APP.doc.cmd('LINE 0,0 8,0');APP.doc.cmd('LINE 10,2 10,10');APP.fit();APP.setTool('CHAMFER');1");await E("TY('1')");await E("T(3,0);T(10,6)");
 ok("CHAMFER 1 by touch: lines trimmed to (9,0) and (10,1) plus bevel",(await E("JSON.stringify(APP.doc.ents.map(e=>[e.a,e.b]))"))==='[[[0,0],[9,0]],[[10,2],[10,1]],[[9,0],[10,1]]]');
 await E("APP.doc.ents.length=0;APP.doc.cmd('LINE 0,0 8,0');APP.doc.cmd('LINE 10,2 10,10');APP.fit();APP.setTool('FILLET');1");await E("TY('0')");await E("T(3,0);T(10,6)");
 ok("FILLET r0 by touch joins at the corner (10,0)",(await E("JSON.stringify(APP.doc.ents.map(e=>[e.a,e.b]))"))==='[[[0,0],[10,0]],[[10,2],[10,0]]]');
 await E("APP.doc.ents.length=0;APP.doc.cmd('LINE 0,0 8,0');APP.doc.cmd('LINE 10,-2 10,10');APP.fit();APP.sel.add(APP.doc.ents[1].id);APP.setTool('EXTEND');1");await E("T(7,0)");
 ok("EXTEND to selected boundary reaches x=10",(await E("JSON.stringify(APP.doc.ents[0].b)"))==="[10,0]");
 await E("APP.doc.ents.length=0;APP.doc.cmd('LINE 0,0 8,0');APP.doc.cmd('LINE 10,2 10,10');APP.fit();APP.setTool('FILLET');1");await E("TY('2')");await E("T(3,0);T(10,6)");
 ok("FILLET that would leave a zero-length line is refused, entities unchanged",(await E("JSON.stringify(APP.doc.ents.map(e=>[e.t,e.a,e.b]))"))==='[["LINE",[0,0],[8,0]],["LINE",[10,2],[10,10]]]');
 await E("APP.doc.ents.length=0;APP.doc.cmd('LINE 0,0 8,0');APP.doc.cmd('LINE 10,3 10,10');APP.fit();APP.setTool('FILLET');1");await E("TY('2')");await E("T(3,0);T(10,6)");
 ok("FILLET r2 with room left: arc added, no zero-length line",(await E("APP.doc.ents.filter(e=>e.t==='ARC').length"))===1&&(await E("APP.doc.ents.filter(e=>e.t==='LINE'&&Math.hypot(e.b[0]-e.a[0],e.b[1]-e.a[1])<1e-6).length"))===0);
 await E("APP.doc.ents.length=0;APP.doc.cmd('PLINE 0,0 2,2 2,0 0,2 C');APP.doc.cmd('ELLIPSE 20,0 4,0 0.5');APP.doc.cmd('LAYER HID 3');APP.doc.cmd('LINE 0,10 5,10');APP.doc.layers.HID.off=true;APP.fit();1");
 await E("APP.closePop();APP.ACT.boq();1");const bmsg=await msg();const bcsv=await E("window.lastBOQ");
 ok("BOQ message warns about the self-intersecting boundary, units, hidden layer: "+bmsg.slice(0,120),/⚠/.test(bmsg)&&/\*|HID/.test(bmsg));
 ok("BOQ CSV has invalid_area_count, ellipse and hidden columns, and notes",/invalid_area_count/.test(bcsv)&&/ellipse_area/.test(bcsv)&&/hidden/.test(bcsv)&&/^# /m.test(bcsv));
 ok("BOQ CSV marks the bowtie as 1 invalid and area 0",bcsv.split("\n").some(l=>/^0,0,/.test(l)&&l.split(",")[5]==="1"));
 await E("APP.setTool('AREA');1");const bid=await E("APP.doc.ents.find(e=>e.t==='PLINE').pts.length");
 await E("(()=>{const v=APP.view();APP.tap([v.ox+1*v.s,v.oy-1*v.s]);})()");const am=await msg();
 ok("AREA tool on a self-intersecting boundary says invalid, no number: "+am.slice(0,80),/غير صالحة|invalid|invalide/i.test(am));
 ok("no JS errors",(await E("JSON.stringify(__err)"))==="[]");
 console.log(log.join("\n"));ws.close();ch.kill();
})();
