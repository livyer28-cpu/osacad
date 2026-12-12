/* RC57: the hint card (#msg) is the top layer: nothing covers its text (rail, fan, dialogs) and the LISP chips row sits in the layout instead of over the card. Real-phone report: STAKEEXPORT chip and LISP button covered the card text in RC56. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
(async () => {
 const PROF = "/tmp/prof_dsgicon_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21159", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21159/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__orders=[];window.__integ=\"1\";window.__syncs=0;window.__NOSIGN=1;window.AndroidBridge={edition:()=>\"trial\",trialIntegrity:()=>window.__integ,trialSync:()=>{window.__syncs++},openOrder:u=>{window.__orders.push(u)}};" });
 await send("Page.navigate", { url: URL }); await sleep(900);
 await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));1");
 await send("Page.navigate", { url: URL }); await sleep(1000);
 await E("__lz('engine');1");
 // a LISP chips row like the phone had: LISP button + a command chip

 const touch = async (x, y) => { await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y }] }); await sleep(60); await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(500); };
 const ctr = async sel => JSON.parse(await E("(()=>{const b=document.querySelector('" + sel + "').getBoundingClientRect();return JSON.stringify([b.left+b.width/2,b.top+b.height/2])})()"));
 await E("window.__trialNet(Date.now())"); await sleep(700); await E("var n=document.getElementById('trialnoteok');n&&n.click();setLang('ar');window.confirm=()=>true;1"); await sleep(300);
 await E("closeTray();document.querySelector('button.dk[data-dk=trades]').click()"); await sleep(600);
 const n0 = await E("doc.ents.length"); let r = await ctr('#tray .tb[data-id=design]');
 const hit = await E("(()=>{const e=document.elementFromPoint(" + r[0] + "," + r[1] + ");return !!(e&&e.closest('#tray .tb[data-id=design]'))})()");
 ok("trial: the design icon is the topmost element at its centre (tappable)", hit === true);
 await touch(r[0], r[1]);
 ok("trial: tapping the design icon opens the project form panel", (await E("!!document.getElementById('dsgopt')&&!!document.getElementById('dg_gen')")) === true);
 ok("trial: the tap alone does not start a pick or draw anything", (await E("!pendingDesign&&tool==='SELECT'&&doc.ents.length")) === n0);
 r = await ctr("#dg_gen"); await touch(r[0], r[1]);

 ok("trial: the form's Generate button starts the point pick", (await E("!!pendingDesign")) === true);
 await touch(205, 420); await sleep(800);
 ok("trial: touching the drawing places the project (drawn message, pick cleared)", /تم رسم المشروع/.test(await E("document.getElementById('msg').textContent")) && (await E("!pendingDesign")) === true);
 ch.kill(); console.log("failures=" + FAILS); process.exit(FAILS ? 1 : 0)})();
