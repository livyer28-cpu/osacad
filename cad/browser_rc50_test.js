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
 const dimEnts = () => E("JSON.stringify(APP.doc.ents.filter(e=>e.layer==='DIM').map(e=>({t:e.t,s:e.s,h:e.h,p:e.p,a:e.a,b:e.b,c:e.c,r:e.r,col:e.col})))").then(JSON.parse);
 let INS = 0; const clear = () => E("APP.doc.ents.length=0;APP.doc.push();APP.doc.insunits="+INS+";1");
 const open = async () => { await E("closeTray();dockRun('dimstyle')"); await sleep(250); };
 const click = async (sec, v) => { if (!(await E("!!document.getElementById('dsp')"))) await open(); return E(`document.querySelector('#ds_${sec} button[data-v="${v}"]').click()`); };
 const mkDim = async (b) => { await E("(document.getElementById('dsp')||{remove(){}}).remove();1"); await clear(); await E("APP.setTool('DIMFREE');view={s:8,ox:100,oy:400,init:1};snapOn=false;draw();1"); await sleep(120); await tapW(0, 0); await tapW(b || 10, 0); await tapW((b || 10) / 2, 3); return dimEnts(); };
 await E("window.confirm=()=>true;APP.doc.ents.length=0;APP.doc.push();view={s:1,ox:0,oy:0,init:1};draw();1");
 const cvr = JSON.parse(await E("JSON.stringify((r=>({l:r.left,t:r.top}))(document.getElementById('cv').getBoundingClientRect()))"));
 const startPick = async () => { await E("closeTray();for(let q=0;q<9&&window.__back();q++){}designOpts(null)"); await sleep(150); await E("document.getElementById('dg_gen').click()"); await sleep(150); };
 const cnt = () => E("APP.doc.ents.length");
 // generic loop: every global open*() function must cancel a pending pick
 const names = JSON.parse(await E("JSON.stringify(Object.getOwnPropertyNames(window).filter(k=>/^open[A-Z]/.test(k)&&typeof window[k]==='function'&&window[k].length===0))"));
 await E("window.prompt=()=>null;window.alert=()=>{};HTMLInputElement.prototype.click=function(){};1");
 const res = JSON.parse(await E("(()=>{const bad=[],nop=[];for(const k of "+JSON.stringify(names)+"){try{closeTray();for(let q=0;q<9&&window.__back();q++){}designOpts(null);document.getElementById('dg_gen').click()}catch(e){}if(pendingDesign!==true){nop.push(k);continue}try{window[k]()}catch(e){}if(pendingDesign!==null)bad.push(k);try{for(let q=0;q<9&&window.__back();q++){}document.querySelectorAll('.wiz,#wiz').forEach(e=>e.remove())}catch(e){}}return JSON.stringify({bad,nop})})()"));
 const bad = res.bad, badName = res.nop;
 ok(P("generic: all " + names.length + " open*() functions cancel a pending pick; offenders=" + bad.join(",") + " setup-fail=" + badName.join(",")), names.length >= 25 && bad.length === 0 && badName.length === 0);
 ok(P("generic list includes openLisp and openConvert"), names.includes("openLisp") && names.includes("openConvert"));
 // reviewer repro through the real menu buttons
 for (const [id, key] of [["lisp", "lisp"], ["convert", "convert"]]) {
  await startPick(); await E("showMenu()"); await sleep(150);
  await E("(()=>{const b=document.querySelector('#quickrow button[data-q=" + id + "]');if(b)b.click()})()"); await sleep(250);
  await E("for(let q=0;q<9&&window.__back();q++){}document.querySelectorAll('.wiz,#wiz,#lispp,#planchat,#convp').forEach(e=>e.remove());1");
  await tap(cvr.l + 100, cvr.t + 200); await sleep(500);
  ok(P("repro: Generate, open " + id + " from the menu, close, tap canvas -> nothing drawn"), (await cnt()) === 0 && (await E("pendingDesign===null")) === true);
 }
 // closePop alone cancels
 await startPick(); await E("pop.style.display='block';closePop()"); ok(P("closePop() cancels the pick"), (await E("pendingDesign===null")) === true);
 // trial: locked dock categories
 if (edition === "trial") {
  const dks = JSON.parse(await E("JSON.stringify(Array.from(document.querySelectorAll('#dock .dk')).map(b=>b.dataset.dk))"));
  const locked = []; for (const d of dks) { if ((await E("(()=>{const b=document.querySelector('#dock .dk[data-dk=" + d + "]');return !!b&&(b.dataset.locked==='all'||b.classList.contains('lkall'))})()")) === true) locked.push(d); }
  let all = true; for (const d of locked) { await startPick(); await E("document.querySelector('#dock .dk[data-dk=" + d + "]').click()"); await sleep(200); if ((await E("pendingDesign===null")) !== true) all = false; await E("closeTray();closePop();1"); }
  ok(P("trial: tapping a locked dock category (" + locked.join(",") + ") cancels the pick"), locked.length >= 1 && all);
 }
 // normal flow still works after all that
 await E("APP.doc.ents.length=0;APP.doc.push();1"); await startPick(); await tap(cvr.l + 100, cvr.t + 200); await sleep(800);
 ok(P("normal pick still draws"), (await cnt()) > 100);
 const er = await E("window.__err"); ok(P("no page errors " + (er || "")), !er);
 ch.kill(); }
(async () => { await run("full", 21301); await sleep(500); await run("trial", 21302); log.forEach(l => console.log(l)); })();
