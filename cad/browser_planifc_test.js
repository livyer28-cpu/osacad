/* RC60: Plan chat inside the LISP panel: talk, answer questions, tap Draw in the app, the plan appears on its layers. */
const { spawn } = require("child_process"), fs = require("fs");
const DL="/tmp/dl66",PROF="/tmp/prof66_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21066","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21066/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const E=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2.625,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.navigate",{url:URL});await sleep(1000);
 await E('localStorage.removeItem("osacad_lisp"); setLang("en"); window.__saved=null; window.AndroidBridge={saveB64:(n,b)=>{window.__saved={n,b};return "saved to /Download/"+n},shareLast:n=>{window.__shared=n},edition:()=>"full"};1');
 await E("document.getElementById('lc_open').click();1");await sleep(300);
 await E("document.getElementById('plan_open').click();1");await sleep(300);
 const say=async m=>{await E("(()=>{const i=document.getElementById('plan_in');i.value="+JSON.stringify(m)+";document.getElementById('plan_send').click();})()");await sleep(60)};
 const last=()=>E("[...document.querySelectorAll('#plan_log .pc_b')].pop().textContent");
 for(const m of ["m","wall 0.2","text 0.25","living 5 x 4","bedroom 3 x 4 right of living","door living south offset 0.6 width 1","window bedroom north in the middle width 1.2","done"])await say(m);
 ok("IFC button is in the action row after done",await E("!!document.getElementById('plan_ifc')&&document.getElementById('plan_ifc').parentNode.style.display==='block'"));
 await E("document.getElementById('plan_ifc').click();1");await sleep(150);
 ok("tapping IFC before heights asks for heights, saves nothing",(await last()).includes("ASSUMED")&&(await last()).includes("wall height")&&(await E("window.__saved===null")));
 await say("wall 3.2 m, door 2.2, window 1.1 sill 0.8");
 ok("heights reply echoes given values and marks the rest ASSUMED",(await last()).includes("wall 3.2 m")&&(await last()).includes("slab 0.2 m (ASSUMED)")&&!(await last()).includes("wall 3.2 m (ASSUMED)"));await shot("planifc_heights.png");
 await E("document.getElementById('plan_ifc').click();1");await sleep(200);
 const sv=await E("JSON.stringify(window.__saved)");const S=JSON.parse(sv||"null");
 ok("IFC saved through the bridge with an .ifc name and shared",!!S&&S.n==="osacad_plan.ifc"&&(await E("window.__shared"))==="osacad_plan.ifc");
 const txt=S?await E("atob(window.__saved.b)"):"";
 ok("saved text is an IFC4 STEP file with walls, door, window, spaces",txt.startsWith("ISO-10303-21;")&&txt.includes("FILE_SCHEMA(('IFC4'))")&&(txt.match(/=IFCWALL\(/g)||[]).length>=4&&txt.includes("=IFCDOOR(")&&txt.includes("=IFCWINDOW(")&&(txt.match(/=IFCSPACE\(/g)||[]).length===2);
 ok("file carries the given and the ASSUMED heights",txt.includes("'wall_source',$,IFCLABEL('given')")&&txt.includes("'slab_source',$,IFCLABEL('ASSUMED')"));
 ok("chat tells where it went and what it holds",(await last()).includes("Saved osacad_plan.ifc")&&(await last()).includes("no furniture"));
 await shot("planifc_saved.png");
 // drawing flow unchanged: Draw in the app still works after the IFC step
 const n0=await E("doc.ents.length");await E("document.getElementById('plan_run').click();1");await sleep(900);
 ok("Draw in the app still draws the plan",(await E("doc.ents.length"))>n0);
 // Arabic UI label
 await E('setLang("ar");1');await E("document.getElementById('lc_open').click();1");await sleep(200);await E("document.getElementById('plan_open').click();1");await sleep(200);
 for(const m of ["\u0645\u062a\u0631","\u0633\u0645\u0643 \u0627\u0644\u062d\u064a\u0637\u0629 20 \u0633\u0645","\u062d\u062c\u0645 \u0627\u0644\u0643\u062a\u0627\u0628\u0629 25 \u0633\u0645","\u0635\u0627\u0644\u0629 5 \u0641\u064a 4","\u062e\u0644\u0627\u0635"])await say(m);
 ok("Arabic IFC button label",(await E("document.getElementById('plan_ifc').textContent")).includes("Revit"));
 await say("\u0631\u064a\u0641\u062a");ok("Arabic 'Revit' triggers the heights question in Arabic",(await last()).includes("\u0645\u0641\u062a\u0631\u0636\u0629"));
 console.log(log.join("\n"));console.log("failures="+log.filter(x=>x.startsWith("FAIL")).length+" of "+log.length);ch.kill();process.exit(process.exitCode||0);
})();
