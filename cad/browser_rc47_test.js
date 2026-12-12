/* RC47: stop/trial/progress overlays must survive hardware Back. (RC46 base: reviewer minors of RC45 (whole-number never shows 0 for a non-zero value, arrow style on DIMRAD/DIMDIA, saved-style guard), the design entry expands an options list instead of launching, and hardware Back (__back) closes every panel like the in-app close/back. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r47_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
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
 for (const id of ["ksov", "trialov", "progov"]) {
  await E("(()=>{const d=document.createElement('div');d.id='" + id + "';d.style.cssText='position:fixed;inset:0;z-index:100';document.body.appendChild(d)})()");
  const r = await E("window.__back()"), still = await E("!!document.getElementById('" + id + "')");
  ok(P("Back is swallowed (true) and #" + id + " is not removed"), r === true && still === true);
  await E("document.getElementById('" + id + "').remove()");
 }
 await E("(()=>{const d=document.createElement('div');d.id='ksov';d.style.cssText='position:fixed;inset:0;z-index:100';document.body.appendChild(d);const w=document.createElement('div');w.className='wiz';w.style.cssText='position:fixed;inset:0;z-index:30';document.body.appendChild(w)})()");
 ok(P("stop screen over an open panel: Back still does nothing (panel kept)"), (await E("window.__back()")) === true && (await E("!!document.querySelector('.wiz')&&!!document.getElementById('ksov')")) === true);
 await E("document.getElementById('ksov').remove();while(window.__back()){}1");
 await E("closeTray();ACT.leveldiff();1"); await sleep(250);
 ok(P("normal panel is still closed by Back"), (await E("window.__back()")) === true && (await E("!document.querySelector('.wiz')")) === true);
 const er = await E("window.__err"); ok(P("no page errors " + (er || "")), !er);
 ch.kill(); }
(async () => { await run("full", 21261); await sleep(500); await run("trial", 21262); log.forEach(l => console.log(l)); })();
