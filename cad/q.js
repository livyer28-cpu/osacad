const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 34200 + (process.pid % 200);
(async () => {
  const page = process.argv[2];
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--allow-file-access-from-files", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/q_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").split("\n")[0]; return r.result ? r.result.value : undefined; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + page }); await sleep(2800);
  console.log("has openMoreMenu:", await E("typeof openMoreMenu"));
  console.log("body class:", await E("document.body.className"));
  console.log("click more button:", await E("(function(){const b=document.querySelector('[data-dk=\"more\"]'); if(!b) return 'no button'; b.click(); return 'clicked'})()"));
  await sleep(400);
  console.log("after click:", await E("JSON.stringify({body:document.body.className,pop:getComputedStyle(document.getElementById('pop')).display,popInline:document.getElementById('pop').style.display})"));
  console.log("call openMoreMenu:", await E("(function(){try{openMoreMenu();return 'ok'}catch(e){return 'EXC '+e.message}})()"));
  await sleep(400);
  console.log("after call:", await E("JSON.stringify({body:document.body.className,pop:getComputedStyle(document.getElementById('pop')).display})"));
  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
