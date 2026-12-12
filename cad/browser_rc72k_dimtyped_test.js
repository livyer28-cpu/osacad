/* RC50: ANY open*() / closePop / locked tap cancels the pick (generic loop). (RC49: pick cancel on panels/menus/trays, cancel message after a refused replace, saved wizard values used by generate, floor plan corner wording. (RC48 base: design "generate" asks for an insertion point, draws there and zooms to it; level difference signed numbers. (base: reviewer minors of RC45 (whole-number never shows 0 for a non-zero value, arrow style on DIMRAD/DIMDIA, saved-style guard), the design entry expands an options list instead of launching, and hardware Back (__back) closes every panel like the in-app close/back. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { console.log((c?"PASS ":"FAIL ")+n); log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r50_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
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
 const dims = () => E("JSON.stringify(APP.doc.ents.filter(e=>e.layer==='DIM'&&e.t==='TEXT').map(e=>e.s))").then(JSON.parse);
 const reset = async (ins) => { await E("window.confirm=()=>true;APP.doc.ents.length=0;APP.doc.push();APP.doc.insunits=" + ins + ";view={s:0.15,ox:150,oy:500,init:1};snapOn=false;pts=[];draw();1"); await sleep(150); };
 const typed = v => E("document.getElementById('cmd').value=" + JSON.stringify(v) + ";1");
 const msg = () => E("document.getElementById('msg').textContent");

 await send("Page.navigate", { url: URL }); await sleep(900);
 await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");
 await send("Page.navigate", { url: URL }); await sleep(1500);
 await E("setLang('en')"); await E("window.__err=null;window.addEventListener('error',e=>{window.__err=String(e.message)});1");

 // 1. typed length, aligned: tap 1, type 3500, tap 2 sets the direction only
 await reset(0); await E("APP.setTool('DIM');1");
 await tapW(0, 0); await typed("3500"); await tapW(1000, 1000);
 const m2 = await msg();
 await tapW(0, -600); await sleep(200);
 const d1 = await dims();
 ok("typed 3500 units: the dimension text is 3500, not the tapped 1414 (" + d1.join(",") + ")", d1.length === 1 && Math.abs(parseFloat(d1[0]) - 3500) < 0.5);
 ok("the second tap message names the typed length (" + m2.slice(0, 70) + ")", /3500/.test(m2));
 ok("the command box is empty after the typed length is used", (await E("document.getElementById('cmd').value")) === "");

 // 2. no typed value: the second tap is the real point (old behaviour kept)
 await reset(0); await E("APP.setTool('DIM');1");
 await tapW(0, 0); await tapW(1200, 0); await tapW(600, -600); await sleep(200);
 const d2 = await dims();
 ok("nothing typed: the dimension measures the tapped 1200 (" + d2.join(",") + ")", d2.length === 1 && Math.abs(parseFloat(d2[0]) - 1200) < 0.5);

 // 3. a suffix is converted with the drawing's unit: mm drawing, 3.5m = 3500 units
 await reset(4); await E("APP.setTool('DIM');1");
 await tapW(0, 0); await typed("3.5m"); await tapW(1000, 300); await tapW(0, -600); await sleep(200);
 const d3 = await dims();
 ok("mm drawing, typed 3.5m: 3500 drawing units (" + d3.join(",") + ")", d3.length === 1 && Math.abs(parseFloat(d3[0]) - 3500) < 0.5);

 // 4. a bad value is ignored, not a crash: "abc" leaves the tap-to-point behaviour
 await reset(0); await E("APP.setTool('DIM');1");
 await tapW(0, 0); await typed("abc"); await tapW(1500, 0); await tapW(0, -600); await sleep(200);
 const d4 = await dims();
 ok("junk in the command box: the tapped 1500 is used (" + d4.join(",") + ")", d4.length === 1 && Math.abs(parseFloat(d4[0]) - 1500) < 0.5);

 // 5. linear dimension: the typed length keeps the axis exact
 await reset(0); await E("APP.setTool('DIMLIN');1");
 await tapW(0, 0); await typed("2500"); await tapW(300, 100); await tapW(1250, -600); await sleep(200);
 const d5 = await dims();
 ok("linear: typed 2500 gives exactly 2500 on the axis (" + d5.join(",") + ")", d5.length === 1 && Math.abs(parseFloat(d5[0]) - 2500) < 0.5);

 ok("no page error during the whole run (" + (await E("window.__err")) + ")", (await E("window.__err")) === null);
  ch.kill(); console.log(FAILS ? "FAIL " + FAILS : "ALL OK"); process.exit(FAILS ? 1 : 0);
}
(async () => { await run("full", 21091); })().catch(e => { console.log("FAIL " + e.message); process.exit(1); });
