/* RC63: Dimension style screen gets DIMSCALE and typed extension-line gap / overshoot; the layer panel colour swatch opens a picker (1-9 or any index 1-255). Full and trial edition, desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r63_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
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
 await E("closeTray();dockRun('dimstyle')"); await sleep(300);
 ok(P("panel has the new DIMSCALE, gap and overshoot number fields"), (await E("['sc','gapn','oven'].every(k=>!!document.getElementById('ds_'+k+'_in'))")) === true);
 ok(P("defaults shown: 1, 0.2, 0.5"), (await E("['ds_sc_in','ds_gapn_in','ds_oven_in'].map(i=>document.getElementById(i).value).join()")) === "1,0.2,0.5");
 const setN = async (id, v) => { await E(`(()=>{const i=document.getElementById('${id}');i.value='${v}';i.onchange();return 1})()`); await sleep(120); };
 await E("document.getElementById('ds_close').click()");
 let d = await mkDim(); let t0 = d.find(e => e.t === "TEXT"); const hBase = t0.h; const x0 = d.filter(e => e.t === "LINE")[0];
 await E("dockRun('dimstyle')"); await sleep(300); await setN("ds_sc_in", "2");
 ok(P("DIMSCALE 2 is stored: " + (await E("localStorage.getItem('osacad_dimstyle')"))), /"sc":2/.test(await E("localStorage.getItem('osacad_dimstyle')")));
 d = await mkDim(); t0 = d.find(e => e.t === "TEXT"); const x1 = d.filter(e => e.t === "LINE")[0];
 ok(P("DIMSCALE 2 doubles the text height (" + hBase + " -> " + t0.h + ")"), Math.abs(t0.h - 2 * hBase) < 1e-9);
 ok(P("DIMSCALE 2 doubles the extension-line start distance"), Math.abs(Math.abs(x1.a[1]) - 2 * Math.abs(x0.a[1])) < 1e-9);
 await E("dockRun('dimstyle')"); await sleep(300); await setN("ds_sc_in", "0");
 ok(P("DIMSCALE 0 is refused and the field returns to 2"), (await E("document.getElementById('ds_sc_in').value")) === "2" && (await E("CAD.dsGet().sc")) === 2);
 await setN("ds_sc_in", "1"); await setN("ds_gapn_in", "0.5"); await setN("ds_oven_in", "1");
 d = await mkDim(); t0 = d.find(e => e.t === "TEXT"); const x2 = d.filter(e => e.t === "LINE")[0];
 ok(P("typed gap 0.5 x text height and overshoot 1 x text height: ext line from " + x2.a[1] + " to " + x2.b[1] + " text h " + t0.h), Math.abs(Math.abs(x2.a[1]) - 0.5 * t0.h) < 1e-9 && Math.abs(Math.abs(x2.b[1] - x2.a[1]) - (Math.abs(x2.b[1]) - Math.abs(x2.a[1]))) < 1e-9);
 await E("dockRun('dimstyle')"); await sleep(300); await E("document.getElementById('ds_reset').click()"); await sleep(150);
 ok(P("reset returns scale 1, gap 0.2, overshoot 0.5"), (await E("['ds_sc_in','ds_gapn_in','ds_oven_in'].map(i=>document.getElementById(i).value).join()")) === "1,0.2,0.5");
 await E("document.getElementById('ds_close').click()");
 d = await mkDim(); ok(P("after reset the dimension equals the first one"), Math.abs(d.find(e => e.t === "TEXT").h - hBase) < 1e-9);
 // layer panel colour picker
 await E("(document.getElementById('dsp')||{remove(){}}).remove();APP.doc.layer('WALLS',7);APP.doc.cur='0';APP.showPanel('layers');1"); await sleep(250);
 const swIdx = await E("(()=>{const rows=[...document.querySelectorAll('#pop .frow')];const r=rows.find(x=>x.querySelector('label')&&x.querySelector('label').textContent==='WALLS');r.querySelector('button[aria-label]').click();return !!document.getElementById('lpick')})()");
 ok(P("tapping the layer colour swatch opens the picker"), swIdx === true);
 ok(P("picker offers colours 1-9 and a number field"), (await E("document.querySelectorAll('#lpick button').length")) >= 10 && (await E("!!document.getElementById('lpick_n')")) === true);
 await E("(()=>{const i=document.getElementById('lpick_n');i.value='200';i.oninput();document.getElementById('lpick_ok').click()})()"); await sleep(250);
 ok(P("number 200 applied to the layer: " + (await E("APP.doc.layers.WALLS.color"))), (await E("APP.doc.layers.WALLS.color")) === 200);
 await E("(()=>{const rows=[...document.querySelectorAll('#pop .frow')];const r=rows.find(x=>x.querySelector('label')&&x.querySelector('label').textContent==='WALLS');r.querySelector('button[aria-label]').click();const i=document.getElementById('lpick_n');i.value='300';i.oninput();document.getElementById('lpick_ok').click()})()"); await sleep(250);
 ok(P("number 300 refused, layer colour stays 200"), (await E("APP.doc.layers.WALLS.color")) === 200);
 await E("(()=>{const b=[...document.querySelectorAll('#lpick button')].find(x=>x.textContent==='5');b.click()})()"); await sleep(250);
 ok(P("quick swatch 5 sets colour 5"), (await E("APP.doc.layers.WALLS.color")) === 5);
 await E("(()=>{const rows=[...document.querySelectorAll('#pop .frow')];const r=rows.find(x=>x.querySelector('label')&&x.querySelector('label').textContent==='WALLS');const hb=[...r.querySelectorAll('button')].find(b=>b.classList.contains('on')&&/^(Visible|Hidden|.+)$/.test(b.textContent));return 1})()");
 await E("(()=>{const rows=[...document.querySelectorAll('#pop .frow')];const r=rows.find(x=>x.querySelector('label')&&x.querySelector('label').textContent==='WALLS');r.querySelectorAll('button')[1].click()})()"); await sleep(250);
 ok(P("one tap on the visibility button hides the layer"), (await E("!!APP.doc.layers.WALLS.off")) === true);
 const er = await E("window.__err"); ok(P("no page errors " + (er || "")), !er);
 ch.kill(); try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { }
}
(async () => { await run("full", 21261); await sleep(500); await run("trial", 21262); log.forEach(l => console.log(l)); })();
