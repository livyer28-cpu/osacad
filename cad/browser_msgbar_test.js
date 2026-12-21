// 0.31.211 (his instruction): the status bar stays 3 s after the last message and fades out, an error stays 5 s, a new
// message restarts the count, tapping the bar keeps it up, and the plate is semi-transparent with clear text.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 27000 + (process.pid % 500);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profm_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  let fails = 0; const ok = (n, c, d) => { console.log((c ? "PASS " : "FAIL ") + n + (d ? " :: " + d : "")); if (!c) fails++; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);
  const gone = async () => (await E("document.getElementById('msg').classList.contains('gone')")) === true;

  ok("the plate is semi-transparent, not a solid block", /rgba\([^)]*0?\.\d+\)/.test(String(await E("getComputedStyle(document.getElementById('msg')).backgroundColor"))), await E("getComputedStyle(document.getElementById('msg')).backgroundColor"));
  await E("say('رسالة عادية للاختبار')"); await sleep(2400);
  const early = await gone();
  await sleep(1200);
  const late = await gone();
  ok("a normal message stays about 3 s then fades out", early === false && late === true, JSON.stringify({ at2_4s: early, at3_6s: late }));

  await E("say('خطأ: رسالة خطأ للاختبار')"); await sleep(4200);
  const errEarly = await gone();
  await sleep(1600);
  const errLate = await gone();
  ok("an error message stays about 5 s", errEarly === false && errLate === true, JSON.stringify({ at4_2s: errEarly, at5_8s: errLate }));

  await E("say('رسالة أولى')"); await sleep(2000); await E("say('رسالة تانية')"); await sleep(1600);
  ok("a new message restarts the count", (await gone()) === false, "still visible 1.6 s after the second message");

  await E("document.getElementById('msg').click(); 1"); await sleep(4200);
  ok("tapping the bar keeps it visible", (await gone()) === false, "still visible 4.2 s after the tap");
  await E("document.getElementById('msg').click(); 1"); await sleep(3400);
  ok("tapping again lets it fade again", (await gone()) === true);
  console.log(fails ? "SOME FAILED" : "ALL PASSED");
  ch.kill(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1) });
