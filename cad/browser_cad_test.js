const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl2",PROF="/tmp/prof2_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21007","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21007/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:DL});
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);console.log((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.navigate",{url:URL});await sleep(1000);
 await ev("localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await ev("localStorage.setItem('osacad_coach_v1','1')");
 await send("Page.navigate",{url:URL});await sleep(1000);
 const mouse=async(t,x,y,extra={})=>send("Input.dispatchMouseEvent",Object.assign({type:t,x,y,button:"left",clickCount:1,pointerType:"mouse"},extra));
 const click=async(x,y)=>{await mouse("mousePressed",x,y);await mouse("mouseReleased",x,y)};
 ok("no page errors: APP exists",(await ev("typeof APP"))==="object");
 // draw via typed commands
 for(const c of ["LAYER WALLS 1","LINE 0,0 10,0","LINE 10,0 10,6","CIRCLE 5,3 2","TEXT 1,1 0.5 Room A"]) await ev(`(()=>{document.getElementById("cmd").value=${JSON.stringify(c)};document.getElementById("run").click()})()`);
 ok("4 commands -> 4 entities",(await ev("APP.doc.ents.length"))===4);
 await ev("APP.fit()");await sleep(300);await ev("APP.fit()");await sleep(250);
 // touch-tool: LINE by tapping on canvas
 await ev('APP.setTool("LINE")');
 const r=await ev("(()=>{const b=document.getElementById('cv').getBoundingClientRect();return [b.left,b.top,b.width,b.height]})()");
 await click(r[0]+60,r[1]+100);await click(r[0]+200,r[1]+160);await sleep(100);
 ok("tap LINE tool adds a line",(await ev("APP.doc.ents.length"))===5);
 // snap: tap near an endpoint of first line (0,0) -> world coordinate exactly 0,0
 const s0=await ev("(()=>{const v=APP.view();return [v.ox,v.oy]})()");
 await ev('APP.setTool("LINE")');await click(s0[0]+r[0]+3,s0[1]+r[1]+3);await click(r[0]+100,r[1]+250);
 const ln=await ev("JSON.stringify(APP.doc.ents[APP.doc.ents.length-1])");const L=JSON.parse(ln);
 ok("snap to endpoint gives exact 0,0 (got "+L.a+")",Math.abs(L.a[0])<1e-9&&Math.abs(L.a[1])<1e-9);
 // select + move + undo
 await ev('APP.setTool("SELECT")');
 const w0=await ev("JSON.stringify(APP.doc.ents[0].a)");
 await ev("APP.sel.add(APP.doc.ents[0].id)");await ev('document.getElementById("cmd").value="MOVE "+APP.doc.ents[0].id+" 2,0";document.getElementById("run").click()');
 ok("MOVE command moved line 0",(await ev("APP.doc.ents[0].a[0]"))===2);
 await ev('document.getElementById("b_undo").click()');ok("undo button restores",(await ev("APP.doc.ents[0].a[0]"))===0);
 // pinch zoom via touch events
 const sc0=await ev("APP.view().s");
 await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x:r[0]+150,y:r[1]+200,id:1},{x:r[0]+250,y:r[1]+200,id:2}]});
 await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:r[0]+100,y:r[1]+200,id:1},{x:r[0]+300,y:r[1]+200,id:2}]});
 await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await sleep(100);
 const sc1=await ev("APP.view().s");ok(`touch pinch zooms (${sc0.toFixed(1)} -> ${sc1.toFixed(1)})`,sc1>sc0*1.5);
 await ev("APP.fit()");
 // ---- touch tools: ARC, OFFSET, COPY, MIRROR, ROTATE, TEXT, layer select ----
 const S=async(x,y)=>{const v=await ev("JSON.stringify(APP.view())");const V=JSON.parse(v);const rr=await ev("(()=>{const b=document.getElementById('cv').getBoundingClientRect();return [b.left,b.top]})()");return [rr[0]+V.ox+x*V.s,rr[1]+V.oy-y*V.s]};
 await ev("document.getElementById('dock').style.pointerEvents='none';1");
 const tapW=async(x,y)=>{const p=await S(x,y);await click(p[0],p[1])};
 const cnt=()=>ev("APP.doc.ents.length");
 await ev('APP.setTool("SELECT")'); await ev("APP.sel.clear();Object.assign(APP.view(),{s:30,ox:200,oy:300});APP.draw()");
 await ev('APP.setTool("ARC")'); let c0=await cnt();
 await tapW(0,-8);await tapW(3,-8);await tapW(0,-5);
 const arc=JSON.parse(await ev("JSON.stringify(APP.doc.ents[APP.doc.ents.length-1])"));
 ok("ARC tool: center, r=3, 0 to 90 deg "+JSON.stringify([arc.t,arc.r,arc.a0,arc.a1]),arc.t==="ARC"&&Math.abs(arc.r-3)<0.2&&arc.a0<5&&Math.abs(arc.a1-90)<5);
 // OFFSET circle (id of first CIRCLE) by tapping outside
 await ev('APP.setTool("OFFSET")'); c0=await cnt();
 await tapW(5,5.0); await tapW(5,6.0); // circle center 5,3 r2: tap on circle top (5,5), then outside at (5,6) => r=3
 ok("OFFSET tool added entity",(await cnt())===c0+1);
 const oc=JSON.parse(await ev("JSON.stringify(APP.doc.ents[APP.doc.ents.length-1])")); ok("OFFSET circle radius 3 (got "+oc.r+")",oc.t==="CIRCLE"&&Math.abs(oc.r-3)<0.1);
 // COPY selected circle
 await ev('APP.setTool("COPY")'); const cid=await ev("APP.doc.ents.find(e=>e.t==='CIRCLE'&&Math.abs(e.r-2)<1e-9).id"); await ev("APP.sel.clear();APP.sel.add("+cid+")");
 c0=await cnt(); await tapW(0,-9); await tapW(2,-9); ok("COPY tool +1 entity",(await cnt())===c0+1);
 const cp=JSON.parse(await ev("JSON.stringify(APP.doc.ents[APP.doc.ents.length-1])")); ok("COPY displaced by 2 in x ("+cp.c+")",Math.abs(cp.c[0]-7)<0.3);
 // MIRROR about vertical axis x=-3
 await ev('APP.setTool("MIRROR")'); c0=await cnt(); await tapW(-3,-9);await tapW(-3,-7);
 ok("MIRROR tool +1 entity",(await cnt())===c0+1); const mc=JSON.parse(await ev("JSON.stringify(APP.doc.ents[APP.doc.ents.length-1])")); ok("MIRROR circle center x ~ -11 ("+mc.c+")",Math.abs(mc.c[0]-(-11))<0.5);
 // ROTATE 90 about its own center? rotate selected circle about (0,0) toward +y direction
 await ev('APP.setTool("ROTATE")'); await ev("APP.sel.clear();APP.sel.add("+cid+")"); await tapW(0,0); await tapW(0,4);
 const rc=JSON.parse(await ev("JSON.stringify(APP.doc.get("+cid+"))")); ok("ROTATE: circle (5,3) -> about (-3,5) ("+rc.c.map(v=>v.toFixed(2))+")",Math.abs(rc.c[0]+3)<0.5&&Math.abs(rc.c[1]-5)<0.5);
 // TEXT tool
 await ev('APP.setTool("TEXT")'); await ev('document.getElementById("cmd").value="Hello"'); c0=await cnt(); await tapW(1,-2); const tx=JSON.parse(await ev("JSON.stringify(APP.doc.ents[APP.doc.ents.length-1])")); ok("TEXT tool places 'Hello'",tx.t==="TEXT"&&tx.s==="Hello");
 // layer select
 await ev('(()=>{const s=document.getElementById("layersel");s.value="WALLS";s.dispatchEvent(new Event("change"))})()'); ok("layer select sets current layer",(await ev("APP.doc.cur"))==="WALLS");
 await ev('APP.setTool("SELECT")'); await ev("APP.fit()");
 // save DXF download
 await ev("APP.saveDXF(false)");await sleep(300);await ev("(()=>{const b=[...document.querySelectorAll('#wiz button')];if(b.length)b[0].click();return 1})()");await sleep(1200);/* the pre-save check now runs before anything is written, so the report sheet comes first and its save button is the one that writes */await ev("(()=>{const b=document.getElementById('chk_save');if(b)b.click();return 1})()");await sleep(700);const f=fs.readdirSync(DL).filter(x=>x.endsWith(".dxf"));ok("DXF saved",f.length===1);
 if(f.length)fs.copyFileSync(DL+"/"+f[0],"/tmp/ui_saved.dxf");
 await shot("cad_ui_drawing.png");
 // building load
 await ev('APP.ACT.bld()');await sleep(300);const n=await ev("APP.doc.ents.length");ok("building plan loaded ("+n+")",n>50);
 await ev("APP.fit()");await sleep(300);await ev("APP.fit()");await sleep(250);
 const bb=JSON.parse(await ev("(()=>{const e=APP.doc.extents(true),v=APP.view(),c=document.getElementById('cv').getBoundingClientRect();return JSON.stringify({x0:v.ox+e[0]*v.s,x1:v.ox+e[2]*v.s,y0:v.oy-e[3]*v.s,y1:v.oy-e[1]*v.s,w:c.width,h:c.height})})()"));
 ok("fit: whole extents incl. text inside canvas "+JSON.stringify(bb),bb.x0>=0&&bb.y0>=0&&bb.x1<=bb.w&&bb.y1<=bb.h);
 const bvb=JSON.parse(await ev("JSON.stringify(visBand())"));ok("fit: content centred in the band the bars leave free "+JSON.stringify(bb)+" band "+JSON.stringify(bvb),Math.abs(bb.x0-(bb.w-bb.x1))<2&&Math.abs((bb.y0-bvb[0])-(bvb[1]-bb.y1))<2);
 ok("canvas text direction ltr",(await ev("document.getElementById('cv').getContext('2d').direction"))==="ltr");
 ok("autosave written",(await ev("(async function(){ try{ var db=await new Promise(function(ok,no){var r=indexedDB.open('osacad',1); r.onupgradeneeded=function(){r.result.createObjectStore('auto')}; r.onsuccess=function(){ok(r.result)}; r.onerror=function(){no(r.error)}}); var v=await new Promise(function(ok,no){var q=db.transaction('auto').objectStore('auto').get('bldgen_cad'); q.onsuccess=function(){ok(q.result)}; q.onerror=function(){no(q.error)}}); db.close(); return !!(v&&String(v).length>10); }catch(e){ return false; } })()")));
 // autosave reload: modify, reload page, state restored
 await ev('document.getElementById("cmd").value="CIRCLE 1,1 0.5";document.getElementById("run").click()');const nBefore=await ev("APP.doc.ents.length");
 await send("Page.navigate",{url:URL});await sleep(1000);
 ok("autosave restored after reload ("+nBefore+")",(await ev("APP.doc.ents.length"))===nBefore&&nBefore>100);
 await ev("APP.fit()");await sleep(150);
 await shot("cad_ui_building.png"); await ev(`(()=>{const b=document.getElementById("bar");b.scrollLeft=0})()`); await ev(`APP.setTool("TRIM")`); await shot("osacad_ui_tools.png");
 // hit-select on building then erase
 const before=await ev("APP.doc.ents.length");await ev("APP.doc.undo&&0");await ev("APP.sel.add(APP.doc.ents[3].id)");await ev('APP.ACT.erase()');ok("erase selected",(await ev("APP.doc.ents.length"))===before-1);
 // open lossy dxf -> save blocked message
 // ---- TRIM / EXTEND / BOQ touch tools ----
 await ev('APP.doc.undoS=[];APP.doc.ents=[];APP.sel.clear();APP.fit();APP.draw()');
 await ev("Object.assign(APP.view(),{s:30,ox:60,oy:300});APP.draw()");
 const tl=await ev("APP.doc.line([0,0],[10,0])"), bd=await ev("APP.doc.line([4,-2],[4,2])"); await ev("APP.draw()");
 await ev('APP.setTool("SELECT")'); await ev("APP.sel.add("+bd+")");
 await ev('APP.setTool("TRIM")'); await tapW(8,0);
 ok("TRIM tool shortened line to x=4 (got "+(await ev("APP.doc.get("+tl+").b[0]"))+")",Math.abs(await ev("APP.doc.get("+tl+").b[0]")-4)<1e-6||Math.abs(await ev("APP.doc.get("+tl+").a[0]")-4)<1e-6);
 const e2=await ev("APP.doc.line([0,5],[2,5])"), w2=await ev("APP.doc.line([6,3],[6,8])"); await ev("APP.sel.clear();APP.sel.add("+w2+");APP.draw()");
 await ev('APP.setTool("EXTEND")'); await tapW(1.8,5);
 ok("EXTEND tool reached boundary x=6",Math.abs(await ev("APP.doc.get("+e2+").b[0]")-6)<1e-6);
 await ev('APP.boqSimple()'); ok("BOQ message shown",(await ev("document.getElementById('msg').textContent")).length>10&&(await ev("window.lastBOQ")).includes("layer,hidden,line_len"));
 // ---- WINDOW / DIM / HATCH touch tools ----
 await ev('APP.doc.undoS=[];APP.doc.ents=[];APP.sel.clear();APP.draw()'); await ev("Object.assign(APP.view(),{s:30,ox:60,oy:560});APP.draw()");
 await ev("APP.doc.line([1,1],[3,1]);APP.doc.line([8,1],[9,1]);APP.draw()");
 await ev('APP.setTool("WINDOW")'); await tapW(0,0); await tapW(4,2.5);
 ok("WINDOW tool selected 1 entity fully inside",(await ev("APP.sel.size"))===1);
 await ev('APP.setTool("DIM")'); const nd=await ev("APP.doc.ents.length"); await tapW(1,5); await tapW(5,5); await tapW(3,6.5);
 ok("DIM tool added 6 exploded entities with text 4",(await ev("APP.doc.ents.length"))===nd+6&&(await ev("APP.doc.ents[APP.doc.ents.length-1].s"))==="4");
 await ev('APP.setTool("HATCH")'); await tapW(1,8);await tapW(4,8);await tapW(4,10); await ev('APP.ACT.close()');
 ok("HATCH tool made a HATCH with 3 pts",(await ev("APP.doc.ents[APP.doc.ents.length-1].t"))==="HATCH"&&(await ev("APP.doc.ents[APP.doc.ents.length-1].pts.length"))===3);
 // 0.31.197 (Osama, 2026-12-16): the bottom button cancels and the keyboard Enter ends the tool, but both used to
 // report «تم إنهاء الأداة». Each path has its own sentence now, so the check looks at the status line after each.
 await ev('APP.doc.ents=[];APP.sel.clear();APP.setTool("LINE");APP.draw()');
 await ev('cancelToolAction()'); await sleep(200);
 const cmsg=String(await ev('document.getElementById("msg").textContent'));
 ok("the cancel button says the tool was cancelled ("+cmsg.slice(0,40)+")",/تم إلغاء الأداة/.test(cmsg));
 await ev('APP.setTool("LINE")'); await ev('enterAction()'); await sleep(200);
 const emsg=String(await ev('document.getElementById("msg").textContent'));
 ok("the Enter action still says the tool ended ("+emsg.slice(0,40)+")",/تم إنهاء الأداة/.test(emsg));
 await shot("osacad_ui_wdh.png");
 await ev("1");console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
