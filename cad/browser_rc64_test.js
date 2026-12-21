/* RC64: Quantity table panel (Measure tab): unit required, preview, CSV and PDF save. Full and trial edition, desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r64_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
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
 const tap = async (x, y) => { await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] }); await sleep(40); await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(200) };
 const tapW = async (wx, wy) => { const s = JSON.parse(await E("(()=>{const rc=document.getElementById('cv').getBoundingClientRect();const p=W2S([" + wx + "," + wy + "]);return JSON.stringify([rc.left+p[0],rc.top+p[1]])})()")); await tap(s[0], s[1]) };
 const dimEnts = () => E("JSON.stringify(APP.doc.ents.filter(e=>e.layer==='DIM').map(e=>({t:e.t,s:e.s,h:e.h,p:e.p,a:e.a,b:e.b,c:e.c,r:e.r,col:e.col})))").then(JSON.parse);
 let INS = 0; const clear = () => E("APP.doc.ents.length=0;APP.doc.push();APP.doc.insunits="+INS+";1");
 const open = async () => { await E("closeTray();dockRun('dimstyle')"); await sleep(250); };
 const click = async (sec, v) => { if (!(await E("!!document.getElementById('dsp')"))) await open(); return E(`document.querySelector('#ds_${sec} button[data-v="${v}"]').click()`); };
 const mkDim = async (b) => { await E("(document.getElementById('dsp')||{remove(){}}).remove();1"); await clear(); await E("APP.setTool('DIMFREE');view={s:8,ox:100,oy:400,init:1};snapOn=false;draw();1"); await sleep(120); await tapW(0, 0); await tapW(b || 10, 0); await tapW((b || 10) / 2, 3); return dimEnts(); };
 await E("APP.doc.ents.length=0;APP.doc.layers={'0':{color:7}};APP.doc.layer('WALLS',3);APP.doc.layer('SLAB',5);APP.doc.add({t:'LINE',a:[0,0],b:[3,4],layer:'WALLS'});APP.doc.add({t:'PLINE',pts:[[0,0],[4,0],[4,3],[0,3]],closed:true,layer:'SLAB'});APP.doc.cur='0';1");
 await E("window.__saved=[];window.AndroidBridge=Object.assign(window.AndroidBridge||{},{save:(n,t)=>{window.__saved.push([n,t]);return 'saved '+n}});1");
 await sleep(1500); await E("(document.getElementById('sgp')||{remove(){}}).remove();1"); await E("closeTray();document.querySelector('#dock .dk[data-dk=measure]').click()"); await sleep(250);
 /* Corrected 2026-12-15 (Osama's decision): the quantity table is a Pro feature - the "what Pro adds" screen lists
    quantity take-off among the Pro tools - so in the trial edition the measure tray shows it marked as locked
    («محتاج تفعيل») instead of open. The old expectation was that it stays free; the lock is intended, not a bug. */
 /* Corrected 2026-12-15 (Osama's decision): the quantity table is a Pro feature - the "what Pro adds" screen lists
    quantity take-off among the Pro tools - so in the trial it is shown marked as locked («محتاج تفعيل»), and in the
    full edition it is open. The old expectation was that it stays free in both; the trial lock is intended. */
 ok(P("Measure tray offers Quantity table (" + (edition === "trial" ? "marked as a Pro tool" : "open") + ")"), (await E("(()=>{const b=document.querySelector('#tray .tb[data-id=qtytable]');if(!b)return false;const locked=b.classList.contains('lk')||b.dataset.locked==='1';return " + (edition === "trial" ? "locked" : "!locked") + "})()")) === true);
 await E("document.querySelector('#tray .tb[data-id=qtytable]').click()"); await sleep(300); await E("(document.getElementById('sgp')||{remove(){}}).remove();1");
 ok(P("panel opens with unit, title, CSV, PDF, close"), (await E("['qt_u','qt_t','qt_csv','qt_pdf','qt_close'].every(i=>!!document.getElementById(i))")) === true);
 await E("document.getElementById('qt_csv').click()"); await sleep(200);
 ok(P("no unit: nothing saved and the panel asks for the unit"), (await E("window.__saved.length")) === 0 && /unit/i.test(await E("document.getElementById('qt_out').textContent")));
 const setu = async v => { await E(`(()=>{const i=document.getElementById('qt_u');i.value='${v}';i.oninput();return 1})()`); await sleep(150); };
 await setu("m"); const out = await E("document.getElementById('qt_out').textContent");
 ok(P("preview with unit m shows WALLS L=5 and SLAB L=14 A=12: " + out.replace(/\n/g, " ; ")), /WALLS: L=5 A=0/.test(out) && /SLAB: L=14 A=12/.test(out) && /Total: L=19 A=12/.test(out));
 await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 1, mobile: true }); const sc = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/shot_rc64_qty_" + edition + ".png", Buffer.from(sc.result.data, "base64"));
 await E("document.getElementById('qt_csv').click()"); await sleep(200); await E("document.getElementById('qt_pdf').click()"); await sleep(200);
 const sv = JSON.parse(await E("JSON.stringify(window.__saved)"));
 ok(P("CSV saved as quantity_table.csv with the unit in the header and totals"), sv[0] && sv[0][0] === "quantity_table.csv" && /\(m\)/.test(sv[0][1]) && /TOTAL,19,0,12/.test(sv[0][1]));
 ok(P("PDF saved as quantity_table.pdf, valid header"), sv[1] && sv[1][0] === "quantity_table.pdf" && sv[1][1].startsWith("%PDF-1.4"));
 await E("document.getElementById('qt_close').click()"); ok(P("close removes the panel"), (await E("!document.getElementById('qtp')")) === true);
 const er = await E("window.__err"); ok(P("no page errors " + (er || "")), !er);
 ch.kill(); try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { }
}
(async () => { await run("full", 21271); await sleep(500); await run("trial", 21272); log.forEach(l => console.log(l)); })();
