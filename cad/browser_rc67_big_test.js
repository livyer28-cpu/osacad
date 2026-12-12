/* RC67: a drawing too big for localStorage (about 19k entities, over 5 MB of JSON) is autosaved to IndexedDB, survives a reload, and a small drawing goes back to localStorage. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r67b_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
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
 const mk = n => "APP.doc.ents.length=0;APP.doc.layers={'0':{color:7}};APP.doc.layer('BIG',3);APP.doc.cur='0';for(let i=0;i<" + n + ";i++){APP.doc.add({t:'LINE',a:[i*1.123456789012,i*0.987654321098],b:[i*1.123456789012+7.123456789012,i*0.987654321098+3.123456789012],layer:'BIG',note:'x'.repeat(200)});}APP.doc.ents.length";
 if (edition === "full") {
  const n = await E(mk(19403)); ok(P("built 19403 entities (" + n + ")"), n === 19403);
  const t0 = Date.now(); await E("autosaveNow();1"); await sleep(1500); const dt = Date.now() - t0;
  const st = await E("JSON.stringify([localStorage.getItem('bldgen_cad')===null,!!localStorage.getItem('bldgen_cad_idb'),document.querySelector('#say,#toast,.toast')?1:0])");
  ok(P("autosave over 5 MB: localStorage copy absent, IndexedDB marker set " + st + " in " + dt + " ms"), st.startsWith("[true,true"));
  const sz = await E("idbGet().then(s=>s?s.length:0)"); ok(P("IndexedDB holds the copy (" + sz + " chars, over 5 MB)"), sz > 5 * 1024 * 1024);
  await send("Page.navigate", { url: URL }); await sleep(2500);
  const nn = await E("APP.doc.ents.length"); ok(P("after reload the 19403 entities come back from IndexedDB (" + nn + ")"), nn === 19403);
  const warn = await E("window.__warn||''"); 
  await E("APP.doc.ents.length=0;APP.doc.add({t:'LINE',a:[0,0],b:[1,1],layer:'0'});autosaveNow();1"); await sleep(600);
  ok(P("a small drawing goes back to localStorage and the IndexedDB marker is cleared"), (await E("!!localStorage.getItem('bldgen_cad')&&!localStorage.getItem('bldgen_cad_idb')")) === true);
  await sleep(300); ok(P("stale IndexedDB copy removed"), (await E("idbGet().then(s=>s===null)")) === true);
  await E(mk(19403)); const t1 = Date.now(); await E("draw();1"); const dr = Date.now() - t1; console.log("INFO draw 19403 entities ms " + dr);
  const t2 = Date.now(); await E("fit();draw();1"); console.log("INFO fit+draw ms " + (Date.now() - t2));
 }
 const er = await E("window.__err"); ok(P("no page errors " + (er || "")), !er);
 ch.kill(); try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { }
}
(async () => { await run("full", 21491); log.forEach(l => console.log(l)); })();
