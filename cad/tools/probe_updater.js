// 0.31.335: the in-app updater's page side. Drives the shipped page with a stubbed AndroidBridge so the version
// comparison, the bar and the button can be checked without installing anything. The download, the SHA-256 and the
// installer live in Java and cannot be exercised here - this probe says so and does not pretend otherwise.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/updprof_" + process.pid, DL = "/tmp/upddl";
fs.rmSync(PROF, { recursive: true, force: true }); fs.mkdirSync(DL, { recursive: true });
const URL = "file://" + __dirname + "/../cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  /* the manifest is the source of truth, so the probe reads it instead of remembering it: a published release moves
     these numbers, and a probe with yesterday's hash in it fails on a working build */
  let MAN = null;
  try { const r = await fetch("https://osacad-licence.19lmiw.workers.dev/api/app/latest.json?t=" + Date.now()); MAN = await r.json(); } catch (e) { MAN = null; }
  if (!MAN) { console.log("no manifest reachable - the probe cannot judge the update path"); process.exit(0); }
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21233", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws;
  for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:21233/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(200); } }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text); return r.result && r.result.value; };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1024, height: 1600, deviceScaleFactor: 1, mobile: true });
  let bad = 0, n = 0; const ok = (nm, c, extra) => { n++; if (!c) { bad++; console.log("FAIL " + nm + (extra ? " :: " + extra : "")); } };

  const boot = async (vc, mode) => {
    await send("Page.addScriptToEvaluateOnNewDocument", { source:
      `window.__calls=[];window.AndroidBridge={versionCode:function(){return ${vc};},versionName:function(){return "test";},` +
      `updateInstall:function(u,h,n){window.__calls.push([u,h,n]);return "installing";}};` +
      (mode === "offline" ? `window.fetch=function(){return Promise.reject(new Error("offline"));};` : ``) });
    await send("Page.navigate", { url: URL }); await sleep(900);
    await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_coach_v1','done')");
    await send("Page.navigate", { url: URL }); await sleep(7500);   /* the check runs 5 s after load */
  };

  // 1. an older build must see the update, with the manifest's own notes, and the button must hand over url + hash
  await boot(MAN.versionCode - 1, "online");
  const shown = await E("(function(){const b=document.getElementById('updbar');return b?b.textContent.replace(/\\s+/g,' ').slice(0,120):''})()");
  ok("an older build shows the update bar", /نسخة جديدة|New version|Nouvelle/.test(String(shown)), String(shown));
  ok("the bar names the published version", String(shown).indexOf(String(MAN.versionName)) >= 0, String(shown).slice(0, 60));
  const notes = String(MAN.notes || MAN.notes_ar || "").trim().slice(0, 12);
  ok("the bar carries the manifest's own notes", notes.length > 0 && String(shown).indexOf(notes) >= 0, String(shown).slice(0, 90));
  const btn = await E("!!document.getElementById('updgo')");
  ok("the bar carries the update button", btn === true);
  await E("document.getElementById('updgo').click()"); await sleep(400);
  const calls = await E("JSON.stringify(window.__calls)");
  const c0 = JSON.parse(calls || "[]")[0] || [];
  ok("the button hands the app the https url and the 64-character hash", /^https:\/\//.test(String(c0[0] || "")) && String(c0[1] || "").length === 64, calls);
  ok("the hash handed over is the manifest's", String(c0[1] || "") === String(MAN.sha256 || ""), String(c0[1]) + " vs " + MAN.sha256);
  ok("the url handed over is the manifest's", String(c0[0] || "") === String(MAN.apk || ""), String(c0[0]));

  // 2. a build at the published versionCode must see nothing at all
  await boot(MAN.versionCode, "online");
  ok("a build at the published version shows nothing", (await E("!!document.getElementById('updbar')")) === false);

  // 3. no internet: no bar, no message, nothing on screen
  await boot(MAN.versionCode - 1, "offline");
  ok("with no internet there is no bar", (await E("!!document.getElementById('updbar')")) === false);
  const noise = await E("(function(){return Array.from(document.querySelectorAll('body *')).filter(e=>/تحديث|Update|Mettre/.test(e.textContent||'')&&e.children.length===0&&getComputedStyle(e).display!=='none').length})()");
  ok("with no internet nothing is said about updating", noise === 0, String(noise));

  console.log(bad ? bad + " of " + n + " checks failed" : "all updater page checks pass");
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(bad ? 1 : 0);
})();
