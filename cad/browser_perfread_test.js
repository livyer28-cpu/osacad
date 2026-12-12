// RC13: hidden PERF readout (command bar), local only; works in both editions; TRADESUI.SCREENS not exposed in the trial.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function run(trial) {
 const PROF = "/tmp/prof_pr__"+process.pid + Date.now() + trial, port = trial ? 9414 : 9415;
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + port, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + port + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; return r.exceptionDetails ? "EXC" : r.result.value };
 const out = []; const ok = (n, c) => { out.push((c ? "PASS " : "FAIL ") + (trial ? "[trial] " : "[full] ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable");
 if (trial) await send("Page.addScriptToEvaluateOnNewDocument", { source: 'window.__NOSIGN=1;window.AndroidBridge={edition:()=>"trial",trialIntegrity:()=>"1",trialSync(){},openOrder(){}};try{localStorage.setItem("osacad_demo_done","1")}catch(e){}' });
 await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(1000); await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1')"); await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(1000);
 await E("document.getElementById('cmd').value='PERF';document.getElementById('run').click()"); await sleep(100);
 const tx = await E("(document.getElementById('perftx')||{}).textContent||''");
 ok("PERF opens the readout", tx.length > 50);
 ok("has startup, draws, heap lines", /startup: DOMContentLoaded \d+/.test(tx) && /last draws:/.test(tx) && /js heap:/.test(tx) && /long tasks/.test(tx));
 ok("command bar cleared and no drawing changed", (await E("document.getElementById('cmd').value"))==="" && (await E("APP.doc.ents.length"))===0);
 await E("document.getElementById('perfx').click()"); ok("Close removes it", (await E("!document.getElementById('perfp')")) === true);
 await E("__lz('trades');__lz('tradesui');1");
 if (trial) { ok("TRADESUI.SCREENS not exposed in the trial", (await E("typeof TRADESUI.SCREENS")) === "undefined"); await E("document.getElementById('cmd').value='LINE 0,0 5,5';document.getElementById('run').click()"); ok("other typed commands still locked", (await E("APP.doc.ents.length")) === 0); }
 else ok("TRADESUI.SCREENS available in the full build", (await E("typeof TRADESUI.SCREENS")) === "object");
 console.log(out.join("\n")); ch.kill();
}
(async () => { await run(false); await run(true); process.exit(process.exitCode || 0); })();
