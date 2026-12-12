// i18n coverage: main I18N and trade TL tables must be complete in ar, en, fr (no raw-key fallbacks).
const { spawn } = require("child_process");
const PROF = "/tmp/prof_i18n__"+process.pid + Date.now(), URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21029", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21029/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; return r.exceptionDetails ? "EXC" : r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable"); await send("Page.navigate", { url: URL }); await sleep(1400);
 await E("__lz('trades');__lz('tradesui');1");
 for (const [name, obj] of [["I18N", "I18N"], ["trade TL", "window.__TLAUDIT"]]) {
  const r = await E(`(()=>{const T=${obj};if(!T)return "MISSING";const uni=new Set();["ar","en","fr"].forEach(l=>Object.keys(T[l]||{}).forEach(k=>uni.add(k)));const m={};["ar","en","fr"].forEach(l=>{m[l]=[...uni].filter(k=>(T[l]||{})[k]==null)});return JSON.stringify({uni:uni.size,m})})()`);
  ok(name + " table exists", r !== "MISSING" && r !== "EXC");
  if (r !== "MISSING" && r !== "EXC") { const o = JSON.parse(r); for (const l of ["ar", "en", "fr"]) { ok(name + " " + l + " complete (" + o.uni + " keys" + (o.m[l].length ? ", missing: " + o.m[l].slice(0, 8).join(",") : "") + ")", o.m[l].length === 0) } }
 }
 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
