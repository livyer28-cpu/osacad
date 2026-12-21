// First run intros after the 16/12/2026 decision: no full-screen coach cards at all.
// What is left: the five-stop tour (the one that points at the real UI), and three one-time hints
// that appear in the message line at the moment the user does the thing (rail, command bar, drag box).
const { spawn } = require("child_process"); const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21900 + (process.pid % 300);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profco_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(((d.params.exceptionDetails.exception && d.params.exceptionDetails.exception.description) || d.params.exceptionDetails.text || "").split("\n")[0]); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text).slice(0, 200); return r.result ? r.result.value : undefined; };
  const ok = (n, c, x) => { console.log((c ? "PASS " : "FAIL ") + n + (x ? " :: " + String(x).slice(0, 220) : "")); if (!c) process.exitCode = 1; };
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/downloads/" + n, Buffer.from(r.result.data, "base64")); };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(3200);
  const msg = () => E("((document.getElementById('msg')||{}).textContent||'').trim()");

  // 1. nothing full-screen appears on its own
  const first = JSON.parse(String(await E("JSON.stringify({coach:!!document.getElementById('coach'),card:!!document.getElementById('tourcard')})")));
  ok("no full-screen coach card on a first run", first.coach === false, JSON.stringify(first));

  // 2. the brand beat never sits above a control the user has to touch
  // the splash never runs under headless (navigator.webdriver), so its stacking is checked in the built page itself
  const pageSrc = fs.readFileSync(__dirname + "/cad.html", "utf8");
  const z = (/\#introbg\{position:fixed;inset:0;z-index:(\d+)/.exec(pageSrc) || [])[1] || "none";
  ok("the brand beat is below the «صفة العمل» sheet (z 45)", String(z) === '40', String(z));

  // 3. the rail hint shows once, in the message line, and never again
  await E("(function(){const b=document.querySelector('#dock .dk');if(b)b.dispatchEvent(new MouseEvent('click',{bubbles:true}));return 1})()"); await sleep(700);
  const h1 = String(await msg());
  ok("the first rail touch shows the rail hint in the message line", /الشريط الجانبي/.test(h1), h1.slice(0, 80));
  await shot("coach-hint-rail.png");
  ok("the hint is recorded so it does not repeat", (await E("localStorage.getItem('osacad_hint_rail')")) === '1');
  await E("(function(){say('');const b=document.querySelector('#dock .dk');if(b)b.dispatchEvent(new MouseEvent('click',{bubbles:true}));return 1})()"); await sleep(700);
  ok("a second rail touch shows nothing", !/الشريط الجانبي/.test(String(await msg())), String(await msg()).slice(0, 60));

  // 4. the command bar hint fires on first focus, not before
  ok("the command hint is not shown before the bar is touched", (await E("localStorage.getItem('osacad_hint_cmd')")) === null);
  await E("(function(){const c=document.getElementById('cmd');c.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));return 1})()"); await sleep(700);
  ok("focusing the command bar shows its hint once", /LINE/.test(String(await msg())) && (await E("localStorage.getItem('osacad_hint_cmd')")) === '1', String(await msg()).slice(0, 80));

  // 5. «شوف التعليم تاني» re-arms the hints
  await E("(function(){window.coachStart(true);return 1})()"); await sleep(250);
  ok("the settings entry re-arms the hints", (await E("localStorage.getItem('osacad_hint_rail')")) === null);
  ok("re-arming shows no full-screen card", (await E("!!document.getElementById('coach')")) === false);

  // 6. the tour is the one first-run intro, and it still has its five stops
  ok("the five-stop tour is still there and counts 5", (await E("(window.__tour&&window.__tour.count)||0")) === 5, String(await E("(window.__tour&&window.__tour.count)||0")));

  ok("no page errors", errs.filter(x => !/setPointerCapture/.test(String(x))).length === 0, errs.slice(0, 2).join(" | "));
  ws.close(); ch.kill();
})().catch(e => { console.log("FAIL harness " + e.message); process.exitCode = 1 });
