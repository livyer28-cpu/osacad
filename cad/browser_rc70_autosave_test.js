/* RC70 candidate autosave third tier (gzip in localStorage). Original header:  .lsp handed in by Android (Open with) loads into LISP; DIMALL follows the drawing style in the page (end to end with a DXF that has a DIMSTYLE). Desktop only. */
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
  const mkBig = "(()=>{const d=APP.doc;d.ents.length=0;d.line([0,0],[1,1]);const t=d.ents[0];d.ents.length=0;for(let i=0;i<70000;i++){d.ents.push({t:'LINE',id:i+1,layer:'0',a:[i*1.123456,i*2.654321],b:[i*1.5+3.141592,i*2.5+2.718281]});}d.nid=70001;const js=JSON.stringify({e:d.ents,l:d.layers});return js.length})()";
  const mb = await E(mkBig); ok(P("the test drawing is bigger than the 5 MB localStorage budget (" + (mb / 1048576).toFixed(1) + " MB of JSON)"), mb > 5.2e6);
  await E("(()=>{const so=Storage.prototype.setItem;Storage.prototype.setItem=function(k,v){if(String(v).length>4500000){const e=new Error('quota');e.name='QuotaExceededError';throw e}return so.call(this,k,v)};indexedDB.open=function(){throw new Error('IndexedDB blocked (simulated)')};return 1})()");
  await E("autosaveNow();1"); await sleep(4000);
  ok(P("both localStorage and IndexedDB refused: autosave did NOT end in the failure warning"), (await E("autoFail===false")) === true);
  { const gl = await E("(localStorage.getItem('bldgen_cad_gz')||'').length"); ok(P("the compressed copy is kept (bldgen_cad_gz) and fits the 5 MB budget with room to spare (" + (gl / 1048576).toFixed(2) + " M chars)"), gl > 1000 && gl < 3000000); }
  await send("Page.navigate", { url: URL }); await sleep(3500);
  const n = await E("APP.doc.ents.length"); ok(P("after a restart the drawing comes back from the compressed copy (70000 lines, got " + n + ")"), n === 70000);
  await E("localStorage.removeItem('bldgen_cad_gz');1");
 }
 const er = await E("window.__err"); ok(P("no page errors " + (er || "")), !er);
 ch.kill(); try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { }
}
(async () => { await run("full", 21591); await sleep(500); await run("trial", 21592); log.forEach(l => console.log(l)); })();
