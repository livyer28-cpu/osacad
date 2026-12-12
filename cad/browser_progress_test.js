// RC12: panel-open progress overlay (percentage), shown on UI opens, gone after, panel opened; direct ACT calls stay synchronous.
const { spawn } = require("child_process");
const PROF = "/tmp/prof_prog__"+process.pid + Date.now(), URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21062", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21062/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; return r.exceptionDetails ? "EXC" : r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
 await send("Page.navigate", { url: URL }); await sleep(1200);
 await E("const _ps=progShow;progShow=function(p){_ps(p);window.__seen.push(document.getElementById('progtx').textContent)};const _bo=ACT.boq;ACT.boq=function(){window.__call++;return _bo()};1");
 for (const lang of ["ar", "en", "fr"]) {
  await E(`setLang("${lang}")`);
  // record every progress text the overlay shows
  await E('window.__seen=[];window.__call=0;1');
  await E("window.__call=0;window.__seen=[]");
  ok(lang + ": overlay appears before the panel is built", (await E("(()=>{uiAct('boq',0);return !!document.getElementById('progov')&&window.__call===0})()")) === true);
  await sleep(400);
  ok(lang + ": overlay gone afterwards and panel built once", (await E("!document.getElementById('progov')")) === true && (await E("window.__call")) === 1);
  const seen = await E("JSON.stringify(window.__seen)");
  await E("document.querySelectorAll('.wiz,#wiz').forEach(e=>e.remove())");ok(lang + ": shows 0% then 60% then 100%", /0%.*60%.*100%/.test(seen) , );
  ok(lang + ": text is localized", lang === "ar" ? /جاري/.test(seen) : lang === "fr" ? /Chargement/.test(seen) : /Loading/.test(seen));
  await E("document.querySelectorAll('.wiz,#wiz').forEach(e=>e.remove())");
 }
 await E("window.__call=0");await E("APP.ACT.boq()");ok("direct ACT call stays synchronous (no overlay)", (await E("window.__call")) === 1 && (await E("!document.getElementById('progov')")) === true);
 await E("uiAct('fit',0)");ok("non-panel actions skip the overlay", (await E("!document.getElementById('progov')")) === true);
 await E("uiAct('boq',0);uiAct('boq',0)");await sleep(400);ok("double tap runs once (re-entry guarded)", (await E("window.__call")) === 2);
 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
