// Boot splash: overlay present before the main script runs, gone after first frames, never blocks UI.
const { spawn } = require("child_process");
const PROF = "/tmp/prof_boot__"+process.pid + Date.now(), URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21006", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21006/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; return r.exceptionDetails ? "EXC" : r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable");
 await send("Page.navigate", { url: URL });
 // sample as early as possible after navigation: overlay must exist before full load
 let early = false; for (let i = 0; i < 60; i++) { const v = await E("!!document.getElementById('bootov')"); if (v === true) { early = true; break } await sleep(20) }
 ok("boot overlay appears during load", early);
 for (let i = 0; i < 100; i++) { const v = await E("document.readyState==='complete' && !document.getElementById('bootov')"); if (v === true) break; await sleep(100) }
 ok("boot overlay removed after first frames", (await E("!document.getElementById('bootov')")) === true);
 ok("UI usable after removal (toolbar built)", (await E("document.querySelectorAll('#bar button').length>3")) === true);
 ok("canvas has a real size", (await E("(()=>{const r=document.getElementById('cv').getBoundingClientRect();return r.width>100&&r.height>100})()")) === true);
 ok("a command still runs after boot", (await E("(()=>{uiAct('fit',0);return true})()")) === true);
 // splash is keyed to demo readiness: with ?demo=1 the overlay must stay until the villa default is drawn
 await send("Page.navigate", { url: URL + "?demo=1" });
 let earlyGone = false, sawHold = false;
 for (let i = 0; i < 120; i++) {
   const st = await E("(()=>{const o=!!document.getElementById('bootov');const n=(typeof doc!=='undefined'&&doc.ents)?doc.ents.length:-1;return o+':'+n})()");
   if (typeof st === "string") { const [ov, n] = st.split(":"); if (ov === "true" && +n === 0) sawHold = true; if (ov === "false" && +n === 0) { earlyGone = true; break } if (ov === "false" && +n > 0) break }
   await sleep(50);
 }
 ok("demo boot: splash never lifted before the default project is drawn", !earlyGone);
 ok("demo boot: villa default loaded under the splash", (await E("doc.ents.length")) === 2595);
 ok("demo boot: splash removed after the draw", (await E("!document.getElementById('bootov')")) === true);
 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
