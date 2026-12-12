// RC72i: the owner stop switch is gone from the app, not just from the About text.
// Osama does not want his own app carrying a remote disable clause, dormant or not. This test proves the whole
// mechanism is absent: no KS_CFG, no signed status file fetch, no stop overlay, no About line, and nothing in the
// page source that mentions it. It replaces the old switch test (signature, anti-replay, offline safety), which
// described behaviour the build no longer has.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_ks_off_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const CAD = process.env.CADFILE || (__dirname + "/cad.html"), URL = "file://" + CAD, sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21031", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21031/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: 'window.__NOSIGN=1;window.AndroidBridge={edition:()=>"full",versionName:()=>"0.31.101",save:()=>"ok",saveB64:()=>"ok",shareLast:()=>"ok",toast:()=>0,lang:()=>"ar",vibrate:()=>0};' });
  await send("Page.navigate", { url: URL }); await sleep(900);
  await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1}))");
  await send("Page.navigate", { url: URL }); await sleep(1200);

  ok("no window.KS object", (await E("typeof window.KS")) === "undefined");
  ok("no stop overlay in the page", (await E("!!document.getElementById('ksov')")) === false);
  ok("no stop-screen texts in the dictionary", (await E("['ksTitle','ksDef','ksSave','ksAbout','ksOff'].every(k=>I18N.en[k]===undefined&&I18N.ar[k]===undefined)")) === true);
  ok("no stop-switch functions in the page", (await E("['ksLoad','ksApply','ksCheck','ksShow','ksAboutLine','KS_CFG','KS_KEY'].every(n=>typeof window[n]==='undefined')")) === true);
  // the whole document source, including inline scripts, must not carry the mechanism
  const src = await E("document.documentElement.outerHTML");
  ok("page source has no KS_CFG / signed status fetch", !/KS_CFG|osacad_ks|OSACAD-KS1/.test(src));
  ok("page source has no remote-disable paragraph", !/الإيقاف عن بعد|stopped remotely|remote stop/i.test(src));
  // the overlay must never appear even if a stale record from an older build is left on the device
  await E("localStorage.setItem('osacad_ks',JSON.stringify({seq:5,state:'stop',msg:'old build record'}))");
  await send("Page.navigate", { url: URL }); await sleep(1200);
  ok("a leftover stop record from an older build does nothing", (await E("!!document.getElementById('ksov')")) === false && (await E("document.getElementById('app').inert")) === false);
  ok("the app still draws with that record present", (await E("(()=>{const n=APP.doc.ents.length;document.getElementById('cmd').value='LINE 0,0 3,3';document.getElementById('run').click();return APP.doc.ents.length===n+1})()")) === true);
  ok("no fetch to any status file at boot", (await E("(()=>{return typeof window.__ksFetched==='undefined'})()")) === true);

  console.log(log.join("\n"));
  console.log("RESULT failed=" + log.filter(x => x.startsWith("FAIL")).length + " total=" + log.length);
  ws.close(); ch.kill();
})().catch(e => { console.log("ERROR " + e); process.exitCode = 1 });
