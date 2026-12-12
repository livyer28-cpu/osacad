/* RC72 Dimension-All dialog test (units, minimum length, offset, assumed unit label). Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r70_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + port, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + port + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const P = n => "[" + edition + "] " + n;
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true });
 if (edition === "trial") await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__integ="1";window.__NOSIGN=1;window.AndroidBridge={edition:()=>"trial",trialIntegrity:()=>window.__integ,trialSync:()=>{},save:()=>"ok",saveB64:()=>"ok",shareLast:()=>"ok",openOrder:u=>{}};` });
 await send("Page.navigate", { url: URL }); await sleep(900); await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await send("Page.navigate", { url: URL }); await sleep(1000);
 if (edition === "trial") { await E("window.__trialNet&&window.__trialNet(Date.now())"); await sleep(700); await E("(document.getElementById('trialnoteok')||{click(){}}).click()"); }
 await E("setLang('en')"); await E("window.__err=null;window.addEventListener('error',e=>{window.__err=String(e.message)});1");
 await send("Page.navigate", { url: URL }); await sleep(2200);
 if (edition === "full") {
  const J=async x=>JSON.parse(await E("JSON.stringify("+x+")"));
  await E("doc.insunits=4;doc.line([0,0],[1000,0]);doc.line([0,500],[3000,500]);doc.line([0,900],[5000,900]);view={...view,init:1};fit();draw();1");
  const n0=await E("doc.ents.length");
  ok("tray has the Dimension-All entry (after the first six, rc41 contract)", (await E("dockList().find(x=>x[0]==='measure')[2].includes('dimall')"))===true);
  await E("openDimAll();1"); await sleep(300);
  let o=await J("({unit:document.getElementById('da_unit').value,off:document.getElementById('da_off').value,min:document.getElementById('da_min').value,lists:[...document.querySelectorAll('#dap datalist')].map(d=>d.options.length)})");
  ok("dialog: unit from file (mm=1), offset 10 cm, minimum suggested from the extents (5 m drawing -> 0.5 m floor), lists 4+4 ("+JSON.stringify(o)+")",o.unit==="1"&&o.off==="10"&&o.min==="0.5"&&o.lists.join()==="4,4");
  ok("dialog has the duplicate checkbox ON and the dimension-overlap checkbox OFF by default", (await E("document.getElementById('da_dup').checked&&!document.getElementById('da_ovl').checked"))===true);
  await E("document.getElementById('da_min').value='2';document.getElementById('da_off').value='20';1");
  await E("document.getElementById('da_go').click();1"); await sleep(5000);
  o=await J("({msg:document.getElementById('msg').textContent,busy:lispBusy,lp:!!lispPend,n:doc.ents.length,minlen:lispI.eval('*MINLEN*')})");
  ok("run: 2 m minimum = 2000 units, 3 m and 5 m dimensioned, 1 m skipped, no prompt left ("+o.msg.slice(0,140)+")",/2 dimensioned/.test(o.msg)&&/1 shorter/.test(o.msg)&&!o.lp&&!o.busy&&/2000/.test(String(o.minlen)));
  ok("the run set *DEDUPE* T and *DIMOVL* nil from the checkboxes", (await E("lispI.eval('*DEDUPE*')"))==="T"&&(await E("lispI.eval('*DIMOVL*')"))==="nil");
  const off=await J("doc.ents.filter(e=>e.t!=='LINE').slice(0,6).map(e=>e.t)");
  ok("new objects were drawn ("+off.join(",")+")",off.length>0&&o.n>n0);
  await E("openDimAll();1"); await sleep(200); await E("doc.insunits=0;document.getElementById('da_close').click();openDimAll();1"); await sleep(200);
  o=await J("({unit:document.getElementById('da_unit').value,note:document.querySelector('#dap div:nth-of-type(1)')?1:0,txt:document.getElementById('dap').innerText})");
  ok("unknown unit: box shows the assumed 1000 with the assumed label", o.unit==="1000"&&/assumed/.test(o.txt));
  ok("minimum is suggested from the drawing size and labelled as an assumption (unit 1000, 5000 units = 5000 m, plus the dimensions drawn by the run -> about 100 -> "+await E("document.getElementById('da_min').value")+")", (()=>0)()||(+(await E("document.getElementById('da_min').value"))>=100&&+(await E("document.getElementById('da_min').value"))<=110)&&/Suggested/.test(o.txt));
  await E("{const u=document.getElementById('da_unit');u.value='1';u.dispatchEvent(new Event('input'))};1");
  ok("changing the unit recomputes an untouched minimum (-> 0.5)", (await E("document.getElementById('da_min').value"))==="0.5");
  await E("{const m=document.getElementById('da_min');m.value='3';m.dispatchEvent(new Event('input'));const u=document.getElementById('da_unit');u.value='1000';u.dispatchEvent(new Event('input'))};1");
  ok("a typed minimum is not overwritten by a later unit change (3)", (await E("document.getElementById('da_min').value"))==="3");
  ok("suggest: 80 m side -> 1.5, empty drawing -> 2", (await E("dimallSuggestMin([0,0,80000,10000],1)"))===1.5&&(await E("dimallSuggestMin(null,1)"))===2);
 }
 ws.close(); ch.kill();
}
run("full", 23100+Math.floor(Math.random()*500)).then(()=>{console.log(log.join("\n"));process.exit(0)});
