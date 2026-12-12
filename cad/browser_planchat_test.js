/* RC60: Plan chat inside the LISP panel: talk, answer questions, tap Draw in the app, the plan appears on its layers. */
const { spawn } = require("child_process"), fs = require("fs");
const DL="/tmp/dl43",PROF="/tmp/prof43_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21043","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21043/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const E=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2.625,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};

 await send("Page.navigate",{url:URL});await sleep(1000);
 await E('localStorage.removeItem("osacad_lisp"); setLang("en");');
 await E("document.getElementById('lc_open').click();1");await sleep(300);
 ok("Plan chat card is in the LISP panel",await E("!!document.getElementById('plan_open')"));
 await E("document.getElementById('plan_open').click();1");await sleep(300);
 ok("chat opens and asks for the units first",(await E("document.querySelectorAll('#plan_log .pc_b').length"))===1&&(await E("document.getElementById('plan_log').textContent")).includes("metres"));
 const say=async m=>{await E("(()=>{const i=document.getElementById('plan_in');i.value="+JSON.stringify(m)+";document.getElementById('plan_send').click();})()");await sleep(60)};
 const last=()=>E("[...document.querySelectorAll('#plan_log .pc_b')].pop().textContent");
 await say("\u0645\u062a\u0631");await say("\u0633\u0645\u0643 \u0627\u0644\u062d\u064a\u0637\u0629 20 \u0633\u0645");
 ok("asks the text height next",(await last()).includes("\u062d\u062c\u0645"));
 await say("\u062d\u062c\u0645 \u0627\u0644\u0643\u062a\u0627\u0628\u0629 25 \u0633\u0645");await say("\u0627\u0648\u0636\u0629 \u0646\u0648\u0645 4 \u0641\u064a 3");
 await say("\u0628\u0627\u0628 \u0641\u064a \u0627\u0644\u0627\u0648\u0636\u0629 \u062a\u062d\u062a \u0628\u0639\u062f 1 \u0639\u0631\u0636 0.9");
 ok("door added only after the missing values were given",(await E("document.getElementById('plan_log').textContent")).includes("Bedroom"));
 await say("\u0634\u0628\u0627\u0643 \u0641\u064a \u0627\u0644\u0627\u0648\u0636\u0629 \u0641\u0648\u0642 \u0628\u0639\u062f 1 \u0639\u0631\u0636 1.5");
 ok("Draw button hidden before done",(await E("document.getElementById('plan_run').parentNode.style.display"))==="none");
 await say("\u062e\u0644\u0627\u0635");
 ok("Draw button and preview appear after done",(await E("document.getElementById('plan_run').parentNode.style.display"))==="block"&&(await E("document.querySelectorAll('#plan_prev line').length"))>10);
 ok("status toast is hidden while the chat is open (it covered the Draw button)",(await E("document.getElementById('msg').style.visibility"))==="hidden");await shot("planchat_ready.png");
 const n0=await E("doc.ents.length");
 await E("document.getElementById('plan_run').click();1");await sleep(800);
 ok("chat closes after Draw",!(await E("!!document.getElementById('planchat')")));
 const by=await E("(()=>{const c={};doc.ents.forEach(e=>{const k=e.layer+':'+e.t;c[k]=(c[k]||0)+1});return JSON.stringify(c)})()");const B=JSON.parse(by);
 ok("hand-counted drawing: 16 wall lines, 1 door leaf, 1 swing arc, 3 sill lines ("+by+")",B["A-WALL:LINE"]===16&&B["A-DOOR:LINE"]===1&&B["A-DOOR:ARC"]===1&&B["A-WIND:LINE"]===3);
 ok("texts: 1 name, 2 area/size lines, 2 dimension texts, total 32 entities",B["A-TEXT:TEXT"]===1&&B["A-AREA:TEXT"]===2&&B["A-DIM:TEXT"]===2&&(await E("doc.ents.length"))-n0===32);
 ok("area text 12.00 m2 and room name Bedroom present",await E("doc.ents.some(e=>e.t==='TEXT'&&e.s==='12.00 m2')&&doc.ents.some(e=>e.t==='TEXT'&&e.s==='Bedroom')"));
 ok("six drawing layers exist and the current layer is back to 0",(await E("['A-WALL','A-DOOR','A-WIND','A-TEXT','A-AREA','A-DIM'].every(n=>!!doc.layers[n])"))===true&&(await E("doc.cur"))==="0");
 ok("OSAPLAN stored in the file list without an auto-run (rebuild does not redraw)",(await E("lispFiles.some(f=>f.name==='osaplan.lsp'&&!/\\n\\(c:OSAPLAN\\)/.test(f.src))"))===true);
 await E("lispRebuild();1");ok("rebuilding the LISP files draws nothing extra",(await E("doc.ents.length"))-n0===32);
 await E("(()=>{const b=[...document.querySelectorAll('button')].find(x=>x.textContent.trim()==='\u0644\u064a\u0633 \u0627\u0644\u0622\u0646');if(b)b.click();1})()");await sleep(300);ok("status line is visible again after the chat closes",(await E("document.getElementById('msg').style.visibility"))==="");await shot("planchat_drawn.png");
 await E("undoAction();1");ok("one undo removes the whole plan",(await E("doc.ents.length"))===n0);
 // refusal paths
 await E("document.getElementById('lc_open').click();1");await sleep(200);await E("document.getElementById('plan_open').click();1");await sleep(200);
 await say("m");await say("wall 0.2");await say("text 0.25");await say("living 5 x 4");await say("door living south offset 4.5 width 1");
 ok("an opening past the side is refused in the chat and nothing is drawn",(await last()).includes("past the side")&&(await E("doc.ents.length"))===n0);
 await E("document.getElementById('plan_close').click();1");ok("close works",!(await E("!!document.getElementById('planchat')")));
 await E('setLang("ar");1');await E("document.getElementById('lc_open').click();1");await sleep(200);
 ok("Arabic panel shows the Arabic card title",(await E("document.getElementById('plan_open').parentNode.textContent")).includes("\u0645\u062d\u0627\u062f\u062b\u0629 \u0627\u0644\u0645\u0633\u0642\u0637"));
 await E("document.getElementById('plan_open').click();1");await sleep(200);await shot("planchat_ar.png");
 console.log(log.join("\n"));console.log("failures="+log.filter(x=>x.startsWith("FAIL")).length+" of "+log.length);ch.kill();process.exit(process.exitCode||0);
})();
