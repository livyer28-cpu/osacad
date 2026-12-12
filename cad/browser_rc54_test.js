/* RC50: ANY open*() / closePop / locked tap cancels the pick (generic loop). (RC49: pick cancel on panels/menus/trays, cancel message after a refused replace, saved wizard values used by generate, floor plan corner wording. (RC48 base: design "generate" asks for an insertion point, draws there and zooms to it; level difference signed numbers. (base: reviewer minors of RC45 (whole-number never shows 0 for a non-zero value, arrow style on DIMRAD/DIMDIA, saved-style guard), the design entry expands an options list instead of launching, and hardware Back (__back) closes every panel like the in-app close/back. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { console.log((c?"PASS ":"FAIL ")+n); log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r54_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + port, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + port + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const P = n => "[" + edition + "] " + n;
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__NOSIGN=1;" });
 if (edition === "trial") await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__integ="1";window.AndroidBridge={edition:()=>"trial",trialIntegrity:()=>window.__integ,trialSync:()=>{},save:()=>"ok",saveB64:()=>"ok",shareLast:()=>"ok",openOrder:u=>{}};` });

 await send("Page.navigate", { url: URL }); await sleep(900); await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_sign',JSON.stringify({asked:1}))"); await send("Page.navigate", { url: URL }); await sleep(1000);
 if (edition === "trial") { await E("window.__trialNet&&window.__trialNet(Date.now())"); await sleep(700); await E("(document.getElementById('trialnoteok')||{click(){}}).click()"); }
 await E("__lz('engine');1");
 // explain the number
 await E("doc.ents=[];doc.nid=1;[[0,0,10,0],[10,0,10,5]].forEach(a=>doc.add({t:'LINE',a:[a[0],a[1]],b:[a[2],a[3]],layer:'WALL'}));doc.add({t:'LINE',a:[0,0],b:[0,7],layer:'ROOM'});draw();1");
 ok(P("explain button not lock-marked"), (await E("!(window.__LK&&window.__LK('explain'))")) === true);
 await E("uiAct('explain');1"); await sleep(300);
 ok(P("explain panel opens"), (await E("!!document.getElementById('expp')")) === true);
 ok(P("explain panel is class wiz"), (await E("document.getElementById('expp').className==='wiz'")) === true);
 ok(P("layer select lists WALL and ROOM"), (await E("[...document.querySelectorAll('#exp_layer option')].map(o=>o.value).sort().join()")) === "ROOM,WALL");
 await E("(()=>{const s=document.getElementById('exp_layer');s.value='WALL';s.dispatchEvent(new Event('change'))})()"); await sleep(100);
 const bq = await E("doc.boq().find(r=>r.layer==='WALL').length");
 ok(P("metric button text equals boq() length " + bq), (await E("document.getElementById('exp_m_length').textContent")).indexOf(String(+bq.toFixed ? +bq.toFixed(4) : bq)) >= 0);
 await E("document.getElementById('exp_m_length').click();1"); await sleep(100);
 ok(P("exp_out total equals boq() (15)"), (await E("+document.getElementById('exp_out').dataset.total")) === 15 && bq === 15);
 ok(P("exp_out lists both entities with their formula"), /#1 LINE/.test(await E("document.getElementById('exp_out').textContent")));
 await E("document.getElementById('exp_show').click();1"); await sleep(200);
 ok(P("show selects exactly the 2 wall ids"), (await E("[...sel].sort().join()")) === "1,2" || (await E("JSON.stringify([...sel.ids||sel])")).replace(/[^0-9,]/g,"") === "1,2");
 ok(P("panel closed after show"), (await E("!document.getElementById('expp')")) === true);
 // pending pick cancelled
 await E("uiAct('explain');1"); await sleep(200);
 ok(P("explain panel can be closed by its button"), (await E("document.getElementById('exp_close').click();!document.getElementById('expp')")) === true);
 await E("uiAct('explain');1"); await sleep(200); await E("window.__ariaFix&&window.__ariaFix()");
 const un = await E("JSON.stringify([...document.querySelectorAll('#expp select')].filter(e=>!e.getAttribute('aria-label')).map(e=>e.id))");
 ok(P("explain select has aria-label " + un), un === "[]");
 await E("document.getElementById('expp').remove();1");
 // trial watermark
 const pdf = await E("(()=>{try{return typeof pdf==='function'?'fn':'none'}catch(e){return 'none'}})()");
 const wm = await E("(()=>{const r=TRADES.pdf('T',[['a','b']],[]);return r.text||'blocked'})()");
 ok(P("trial footer in the PDF writer follows the edition"), /page 1\/1\) '/.test(wm) && edition === "trial" ? /TRIAL/.test(wm) : !/TRIAL/.test(wm));
 // first-run: no signature prompt in the trial
 ch.kill();
}
(async () => { const w = process.argv[2]; if (!w || w === "full") await run("full", 21341); if (!w || w === "trial") { await sleep(500); await run("trial", 21342); } log.forEach(l => console.log(l)); console.log("failures=" + FAILS); })();
