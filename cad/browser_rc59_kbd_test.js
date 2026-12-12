/* RC59 part C: the keyboard-open single card answers real taps; (1) running a LISP no longer cancels an armed design pick with a visible "pick cancelled" (his DIMALL report);
   (2) the idle rail is readable over dense linework; (3) photo notes + .osacad package round trip; (4) the single
   keyboard card answers real taps. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
(async () => {
 const PROF = "/tmp/prof_r59_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21164", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21164/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const tp = (t, x, y) => send("Input.dispatchTouchEvent", { type: t, touchPoints: t === "touchEnd" ? [] : [{ x, y, id: 1 }] });
 const tapAt = async (x, y) => { await tp("touchStart", x, y); await sleep(60); await tp("touchEnd", x, y); };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__NOSIGN=1;" });
 await send("Page.navigate", { url: URL }); await sleep(900);
 await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));1");
 await send("Page.navigate", { url: URL }); await sleep(1000);
 await E("__lz('engine');setLang('ar');1");

 // short keyboard-open window: one card only, and its Cancel answers a real tap
 await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 430, deviceScaleFactor: 2, mobile: true }); await sleep(600);
 await E("kbCheck();lispAsk({kind:'point',msg:'Specify first point:'});1"); await sleep(400);
 ok("short window: only the LISP card shows", (await E("getComputedStyle(document.getElementById('msg')).display==='none' && !!document.getElementById('lispbar')")) === true);
 const cb = JSON.parse(await E("JSON.stringify(document.getElementById('lispbarcancel').getBoundingClientRect())"));
 await tapAt(cb.x + cb.width / 2, cb.y + cb.height / 2); await sleep(400);
 ok("a real tap on the card's Cancel answers the prompt", (await E("!!document.getElementById('lispbar')")) === false);
 ok("the hint card is back after the prompt", (await E("getComputedStyle(document.getElementById('msg')).display!=='none'")) === true);

 ch.kill(); console.log("failures=" + FAILS); process.exit(FAILS ? 1 : 0)})();
