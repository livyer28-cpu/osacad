// 0.31.252: the licence screen says out loud whether the licence server answered, and which version answered, so the
// owner can see on his own phone that the native call landed without asking anyone. This drives the screen in the page
// that goes inside the APK: a bridge that answers /health (connected), and one that answers nothing (not connected).
// It also writes the two screenshots the parent asked for, from that same page.
const { spawn } = require("child_process"); const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 25200 + (process.pid % 300);
const SHOTDIR = process.env.SHOTDIR || "/downloads";
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profsrv_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || ""); return r.result ? r.result.value : undefined; };
  const ok = (n, c, x) => { console.log((c ? "PASS " : "FAIL ") + n + (x ? " :: " + String(x).slice(0, 200) : "")); if (!c) process.exitCode = 1; };
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(SHOTDIR + "/" + n, Buffer.from(r.result.data, "base64")); console.log("wrote " + SHOTDIR + "/" + n); };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);

  // the server answers: the line must say connected and name the version it returned
  await E("window.AndroidBridge={licenceFetch:function(id,method,url,body){var okk=/\\/health$/.test(url);setTimeout(function(){window.__licNative(id,okk?200:0,okk?'{\"ok\":true,\"service\":\"osa-licence\",\"host\":\"supabase\",\"version\":3}':'')},10);}};1");
  await E("licOverlay('gate','');1"); await sleep(900);
  const on = await E("(function(){var e=document.getElementById('licsrv');return e?JSON.stringify({txt:e.textContent,color:e.style.color}):'MISSING'})()");
  ok("connected: the line names the server state and the version that answered", /متصل/.test(on) && /3/.test(on) && /غير متصل/.test(on) === false, on);
  await shot("osacad-lic-srv-1-connected.png");

  // the server does not answer: the line must say not connected, and the screen must still work
  await E("window.AndroidBridge={licenceFetch:function(id,method,url,body){setTimeout(function(){window.__licNative(id,0,'')},10);}};1");
  await E("licOverlay('gate','');1"); await sleep(900);
  const off = await E("(function(){var e=document.getElementById('licsrv');var b=document.getElementById('licgo');return e?JSON.stringify({txt:e.textContent,color:e.style.color,btn:!!b}):'MISSING'})()");
  ok("not connected: the line says so and the screen is still usable", /غير متصل/.test(off) && /"btn":true/.test(off), off);
  await shot("osacad-lic-srv-2-offline.png");

  // and it must not throw when the probe fails outright
  await E("window.AndroidBridge={licenceFetch:function(){throw new Error('boom')}};1");
  await E("licOverlay('gate','');1"); await sleep(700);
  const bad = await E("(function(){var e=document.getElementById('licsrv');return e?e.textContent:'MISSING'})()");
  ok("a bridge that throws leaves the line saying not connected, not a broken screen", /غير متصل/.test(bad), bad);

  ch.kill(); process.exit(process.exitCode || 0);
})().catch(e => { console.error(e); process.exit(1); });
