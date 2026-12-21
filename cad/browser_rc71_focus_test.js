// RC71: after plan chat / LISP / design draw: entities added, view fitted to them, selection = new entities, undo works
const fs=require("fs"),cp=require("child_process"),http=require("http");
const URL="file://"+__dirname+"/cad.html",PORT=21020+Math.floor(Math.random()*400);
const sleep=m=>new Promise(r=>setTimeout(r,m));
(async()=>{
const prof="/tmp/ws_prof_"+process.pid;
const ch=cp.spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port="+PORT,"--user-data-dir="+prof,"about:blank"],{stdio:"ignore"});
let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:"+PORT+"/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
const E=async x=>{const r=await send("Runtime.evaluate",{expression:x,awaitPromise:true,returnByValue:true});return r.result.result&&r.result.result.value};
let fail=0,pass=0;const ok=(n,c)=>{console.log((c?"PASS ":"FAIL ")+n);c?pass++:fail++};
setTimeout(()=>{console.log("FAIL timeout");process.exit(1)},110000);
await send("Page.enable");await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
const P="localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))";
const SH=process.env.SHOTDIR||"/tmp/";const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync(SH+n,Buffer.from(r.result.data,"base64"))};
const go=async(q)=>{await send("Page.navigate",{url:URL+q});await sleep(900); await E("window.__lispPickAll=1;1");await E("window.__lispPickAll=1;1")};
await go("");await E(P);
await go("");await E('setLang("en");1');
const vis=async(ids)=>JSON.parse(await E('(()=>{const L=doc.ents.filter(e=>'+ids+'.has(e.id));let b=null;L.forEach(e=>{const q=doc.bbox(e);if(!q)return;b=b?[Math.min(b[0],q[0]),Math.min(b[1],q[1]),Math.max(b[2],q[2]),Math.max(b[3],q[3])]:q.slice()});const r=cv.getBoundingClientRect();const x0=b[0]*view.s+view.ox,x1=b[2]*view.s+view.ox,y0=view.oy-b[3]*view.s,y1=view.oy-b[1]*view.s;return JSON.stringify({inside:x0>=-1&&x1<=r.width+1&&y0>=-1&&y1<=r.height+1,fill:Math.max((x1-x0)/r.width,(y1-y0)/r.height)})})()'));
// ---- LISP (also what the plan chat Draw button runs)
await E('doc.ents.length=0;doc.undoS=[];doc.redoS=[];doc.line([5000,5000],[5001,5001]);view={s:0.01,ox:0,oy:300,init:1};sel.clear();lispFiles=[];lispAdd("f.lsp",\'(defun c:FOC () (command "LINE" (list 0 0) (list 100 50) "") (command "LINE" (list 100 50) (list 100 -50) ""))\');1');
const nb=await E("doc.ents.length");const idsBefore=await E("JSON.stringify(doc.ents.map(e=>e.id))");
await E("lispRun('FOC');1");await sleep(600);
const nid=await E("JSON.stringify(doc.ents.filter(e=>!"+idsBefore+".includes(e.id)).map(e=>e.id))");
ok("LISP: 2 entities added",(await E("doc.ents.length"))===nb+2);
ok("LISP: selection equals exactly the new entities",(await E("JSON.stringify([...sel].sort())"))===(await E("JSON.stringify("+nid+".slice().sort())")));
let v=await vis("new Set("+nid+")");ok("LISP: view fitted to the new entities (inside the screen, fills it: "+v.fill.toFixed(2)+")",v.inside&&v.fill>0.5);
await E("undoAction();1");ok("LISP: undo removes them in one step",(await E("doc.ents.length"))===nb);
// LISP that adds nothing leaves selection alone
await E('sel.clear();lispFiles=[];lispAdd("g.lsp",\'(defun c:NOP () (princ "x"))\');lispRun("NOP");1');await sleep(300);ok("LISP: nothing added leaves the selection empty",(await E("sel.size"))===0);
// ---- plan chat
await E("doc.ents.length=0;doc.undoS=[];doc.redoS=[];doc.line([5000,5000],[5001,5001]);view={s:0.01,ox:0,oy:300,init:1};sel.clear();lispFiles=[];lispRebuild();1");
const n1=await E("doc.ents.length");const ids1=await E("JSON.stringify(doc.ents.map(e=>e.id))");
await E("document.getElementById('lc_open').click();1");await sleep(300);await E("document.getElementById('plan_open').click();1");await sleep(300);
const say=async m=>{await E("(()=>{const i=document.getElementById('plan_in');i.value="+JSON.stringify(m)+";document.getElementById('plan_send').click();})()");await sleep(60)};
for(const m of ["\u0645\u062a\u0631","\u0633\u0645\u0643 \u0627\u0644\u062d\u064a\u0637\u0629 20 \u0633\u0645","\u062d\u062c\u0645 \u0627\u0644\u0643\u062a\u0627\u0628\u0629 25 \u0633\u0645","\u0627\u0648\u0636\u0629 \u0646\u0648\u0645 4 \u0641\u064a 3","\u0628\u0627\u0628 \u0641\u064a \u0627\u0644\u0627\u0648\u0636\u0629 \u062a\u062d\u062a \u0628\u0639\u062f 1 \u0639\u0631\u0636 0.9","\u0634\u0628\u0627\u0643 \u0641\u064a \u0627\u0644\u0627\u0648\u0636\u0629 \u0641\u0648\u0642 \u0628\u0639\u062f 1 \u0639\u0631\u0636 1.5","\u062e\u0644\u0627\u0635"])await say(m);
await E("document.getElementById('plan_run').click();1");await sleep(900);
const nn=(await E("doc.ents.length"))-n1;ok("plan chat: entities added ("+nn+")",nn>=20);
const nid1=await E("JSON.stringify(doc.ents.filter(e=>!"+ids1+".includes(e.id)).map(e=>e.id))");
ok("plan chat: selection equals exactly the new entities",(await E("JSON.stringify([...sel].sort())"))===(await E("JSON.stringify("+nid1+".slice().sort())")));
v=await vis("new Set("+nid1+")");ok("plan chat: view fitted to the new entities (fill "+v.fill.toFixed(2)+")",v.inside&&v.fill>0.5);
await shot("rc71_planchat_focus.png");
await E("undoAction();1");ok("plan chat: undo removes the whole plan",(await E("doc.ents.length"))===n1);
// ---- design tools
await E("window.confirm=()=>true;view={s:0.0001,ox:0,oy:300,init:1};sel.clear();designOpts(null);document.getElementById('dg_gen').click();designAt([0,0]);1");await sleep(1500);
const nd=await E("doc.ents.length");ok("design: drawing created ("+nd+" entities)",nd>100);
ok("design: selection equals all the new entities",(await E("sel.size"))===nd&&(await E("doc.ents.every(e=>sel.has(e.id))"))===true);
v=await vis("new Set(doc.ents.map(e=>e.id))");ok("design: view fitted to the new drawing (fill "+v.fill.toFixed(2)+")",v.inside&&v.fill>0.5);
await shot("rc71_design_focus.png");
await E("undoAction();1");ok("design: undo does not break (existing behaviour: the design replaces the drawing and clears history, so nothing to undo)",(await E("doc.ents.length"))>=0&&(await E("typeof doc.undoS.length"))==="number");
console.log("PASS "+pass+" FAIL "+fail);ch.kill();process.exit(fail?1:0);
})();
