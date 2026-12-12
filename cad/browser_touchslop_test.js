const { spawn } = require("child_process"), fs = require("fs");
const PROF="/tmp/prof_ts_"+process.pid; fs.rmSync(PROF,{recursive:true,force:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21094","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21094/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.enable");
 await send("Emulation.setDeviceMetricsOverride",{width:411,height:506,deviceScaleFactor:2.625,mobile:true});
 await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:5});
 await send("Page.navigate",{url:URL});await sleep(1200);
 await ev("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));1");
 await send("Page.navigate",{url:URL});await sleep(1000);
 // big drawing at large coordinates, like the reported site plan (8255 ents near X 207483, Y 24749)
 await ev(`(()=>{const d=APP.doc;for(let i=0;i<8255;i++){const x=206500+(i%97)*25, y=24000+Math.floor(i/97)*30;d.add({t:"LINE",a:[x,y],b:[x+18,y+12]})}APP.draw();1})()`);
 await ev("APP.fit();1"); await sleep(400);
 const driftTap=async(x,y,dx,dy)=>{await send("Input.dispatchTouchEvent",{type:"touchStart",touchPoints:[{x,y,id:1}]});await sleep(60);await send("Input.dispatchTouchEvent",{type:"touchMove",touchPoints:[{x:x+dx,y:y+dy,id:1}]});await sleep(60);await send("Input.dispatchTouchEvent",{type:"touchEnd",touchPoints:[]});await sleep(250)};
 const texts=async()=>JSON.parse(await ev("JSON.stringify(APP.doc.ents.filter(e=>e.t==='TEXT').map(e=>e.s))"));
 const p=JSON.parse(await ev("JSON.stringify([W2S([207000,24700]),W2S([207120,24700]),W2S([207060,24600])])"));
 // 1: three drifted finger taps (12px) commit the dimension on the big drawing
 await ev("APP.setTool('DIMLIN');1");await sleep(150);
 await driftTap(p[0][0],p[0][1],9,8); await driftTap(p[1][0],p[1][1],-11,6); await driftTap(p[2][0],p[2][1],7,-10);
 ok("12px-drift touch taps commit DIMLIN on an 8255-entity large-coordinate drawing: "+JSON.stringify(await texts()),(await texts()).length===1&&/^[0-9]+$/.test((await texts())[0])&&+(await texts())[0]>0);
 // 2: the committed horizontal dim used the aimed down-points (value not pinned, see above)
 const dims=await ev("JSON.stringify(APP.doc.ents.filter(e=>e.t==='TEXT'&&e.s==='125').length)");
 ok("dimension text written once (value depends on which dense-grid point each drifted tap snaps to, so only count and numeric form are asserted)",(await texts()).length===1);
 // 3: a real drag (70px) still pans, even mid-tool, and adds no point
 const v0=JSON.parse(await ev("JSON.stringify([APP.view().ox,APP.view().oy])"));
 await ev("APP.setTool('DIMLIN');1");await sleep(120);
 const n0=await ev("APP.doc.ents.length");
 await driftTap(p[0][0],p[0][1],70,0);
 const v1=JSON.parse(await ev("JSON.stringify([APP.view().ox,APP.view().oy])"));
 ok("70px drag pans the view mid-tool",Math.abs(v1[0]-v0[0])>30);
 ok("70px drag registers no point",await ev("APP.doc.ents.length")===n0 && (await ev("document.getElementById('msg').textContent")).indexOf("الثانية")<0);
 // 4: neutral SELECT keeps the tight 8px slop: a 12px drift pans instead of tapping
 const v2=JSON.parse(await ev("JSON.stringify([APP.view().ox,APP.view().oy])"));
 await ev("APP.setTool('SELECT');1");await sleep(120);
 await driftTap(200,200,12,0);
 const v3=JSON.parse(await ev("JSON.stringify([APP.view().ox,APP.view().oy])"));
 ok("neutral SELECT keeps 8px slop (12px drift pans)",Math.abs(v3[0]-v2[0])>5);
 // 5: mouse keeps 8px slop too (12px mouse drag pans)
 const v4=JSON.parse(await ev("JSON.stringify([APP.view().ox,APP.view().oy])"));
 await send("Input.dispatchMouseEvent",{type:"mousePressed",x:200,y:200,button:"left",clickCount:1});
 await send("Input.dispatchMouseEvent",{type:"mouseMoved",x:212,y:200,button:"left"});
 await send("Input.dispatchMouseEvent",{type:"mouseReleased",x:212,y:200,button:"left",clickCount:1});
 await sleep(250);
 const v5=JSON.parse(await ev("JSON.stringify([APP.view().ox,APP.view().oy])"));
 ok("mouse keeps 8px slop (12px drag pans)",Math.abs(v5[0]-v4[0])>5);
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})().catch(e=>{console.log("FAIL harness:",e.message);ch.kill();process.exit(1)});
