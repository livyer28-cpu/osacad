// Design-the-project button + demo drawing on first open (desktop only)
const cp=require("child_process"),PORT=21012+Math.floor(Math.random()*400);
const sleep=m=>new Promise(r=>setTimeout(r,m));
(async()=>{
const prof="/tmp/ws_prof_"+process.pid;
const ch=cp.spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port="+PORT,"--user-data-dir="+prof,"about:blank"],{stdio:"ignore"});
let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:"+PORT+"/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
const E=async x=>{const r=await send("Runtime.evaluate",{expression:x,awaitPromise:true,returnByValue:true});return r.result.result&&r.result.result.value};
let fail=0,pass=0;const ok=(n,c)=>{console.log((c?"PASS ":"FAIL ")+n);c?pass++:fail++};
setTimeout(()=>{console.log("FAIL timeout");process.exit(1)},60000);
await send("Page.enable");await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
const B="file://"+__dirname+"/cad.html";
const P="localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))";
async function open(q){await send("Page.navigate",{url:B+q});await sleep(900)}
// 1 default: no demo without the app bridge or ?demo=1 (empty stays empty)
await open("");await E(P);await open("");
ok("plain desktop open stays empty (existing behaviour)",await E("doc.ents.length")===0);
// 2 first open in the app/with demo flag: sample project appears once
await open("?demo=1");await E(P);await E("localStorage.removeItem('osacad_demo_done');localStorage.removeItem('bldgen_cad')");await open("?demo=1");
const n1=await E("doc.ents.length");
ok("first open shows the default project drawing (not empty)",n1>100);
ok("it is the full chain: excavation, foundation, plans, section, elevation, schedules/quantities",await E("SHEETS.length")>=7&&await E("SHEETS.some(s=>/EXCAV/i.test(s.title))&&SHEETS.some(s=>/FOUND/i.test(s.title))&&SHEETS.some(s=>/FLOOR PLAN/i.test(s.title))&&SHEETS.some(s=>/SCHEDULES/i.test(s.title))"));
ok("message states defaults and that the structural design is preliminary",/preliminary|مبدئي/i.test(await E('document.getElementById("msg").textContent'))&&await E('!!document.getElementById("clearnew")'));
await open("?demo=1");
ok("reload keeps the project (autosave), demo not re-inserted twice",await E("doc.ents.length")===n1);
// 3 clear / start new, and it stays empty on next open
await E("window.confirm=()=>true;document.getElementById('clearnew')?document.getElementById('clearnew').click():clearNew();1");
ok("Start empty clears the drawing",await E("doc.ents.length")===0&&await E("SHEETS.length")===0);
await open("?demo=1");
ok("after clearing, next open stays empty (demo only once)",await E("doc.ents.length")===0);
// 4 button: design the project on demand, replaces after confirm
await E("window.confirm=()=>true;designOpts(null);document.getElementById('dg_gen').click();designAt([0,0]);1");
ok("Design the project button builds the whole default project",await E("doc.ents.length")>100&&await E("SHEETS.length")>=7);
const n2=await E("doc.ents.length");await E("designOpts(null);document.getElementById('dg_gen').click();designAt([0,0]);1");ok("running it again gives the same drawing (deterministic, replaces not appends)",await E("doc.ents.length")===n2);
await E("window.confirm=()=>false;doc.cmd('LINE 0,0 5,5');1");const n3=await E("doc.ents.length");await E("designOpts(null);document.getElementById('dg_gen').click();designAt([0,0]);1");ok("with user entities present and confirm refused nothing is lost",await E("doc.ents.length")===n3);
ok("Files list no longer has separate design/start-empty tiles; they live inside the project wizard",await E("!FILEIDS.includes('design')&&!FILEIDS.includes('clearnew')&&(openWizard(),!!document.getElementById('w_design')&&!!document.getElementById('w_clear'))"));
ok("labels in 3 languages",await E("['ar','en','fr'].every(l=>I18N[l].design&&I18N[l].clearnew)"));
// 5 trial: allowed, other tools still locked
await open("?trial=1&demo=1");await E(P);await E("localStorage.removeItem('osacad_demo_done');localStorage.removeItem('bldgen_cad')");await open("?trial=1");
await E("window.confirm=()=>true;designOpts(null);document.getElementById('dg_gen').click();designAt([0,0]);1");
ok("trial: design button works",await E("doc.ents.length")>100);
await E("setTool('LINE');1");ok("trial: drawing tools still locked",await E("tool")!=="LINE");
await E("window.confirm=()=>true;ACT.erase();1");
console.log("passed "+pass+" failed "+fail);ch.kill();process.exit(fail?1:0)})();
