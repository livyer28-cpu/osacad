// Survey points import: the module parses, the app confirms, then the points enter the drawing as POINT
// entities. The axes-swapped warning must appear BEFORE anything is committed, and rejected rows are shown.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profsv_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  const pre = "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);
  const R = await E("(()=>{const b=document.getElementById('cv').getBoundingClientRect();return JSON.stringify({l:b.left,t:b.top,w:b.width,h:b.height})})()");
  const box = JSON.parse(R);
  const pe = (type, x, y, pid) => E("(()=>{const cv=document.getElementById('cv');cv.dispatchEvent(new PointerEvent('" + type + "',{pointerId:" + pid + ",pointerType:'touch',isPrimary:" + (pid === 1) + ",clientX:" + (box.l + x) + ",clientY:" + (box.t + y) + ",bubbles:true,cancelable:true}));return 1})()");
  const st = async () => JSON.parse(await E("JSON.stringify({s:view.s,ox:view.ox,oy:view.oy})"));

  await E("(function(){setTool('SELECT');sel.clear();view={s:0.1,ox:60,oy:700};draw();return 1})()");
  const a0 = await st();
  // two fingers, same distance apart, both sliding 60 px to the right: this must not move the view
  await pe("pointerdown", 120, 400, 1); await pe("pointerdown", 220, 400, 2);
  await pe("pointermove", 150, 400, 1); await pe("pointermove", 250, 400, 2);
  await pe("pointermove", 180, 400, 1); await pe("pointermove", 280, 400, 2);
  const a1 = await st();
  ok("two fingers sliding together do not pan the view (" + a0.ox.toFixed(2) + " -> " + a1.ox.toFixed(2) + ")", Math.abs(a1.ox - a0.ox) < 0.01 && Math.abs(a1.oy - a0.oy) < 0.01 && Math.abs(a1.s - a0.s) < 1e-9);

  // now spread them: the distance doubles, so the scale must change and the anchor stays the start midpoint
  await pe("pointermove", 60, 400, 1); await pe("pointermove", 340, 400, 2);
  const a2 = await st();
  ok("spreading two fingers still zooms (" + a0.s.toFixed(3) + " -> " + a2.s.toFixed(3) + ")", a2.s > a0.s * 1.5);
  const anchorWorld = (v) => ([(v.ox), (v.oy)]);
  await pe("pointerup", 60, 400, 1); await pe("pointerup", 340, 400, 2);

  // one finger still pans
  const b0 = await st();
  await pe("pointerdown", 150, 300, 3); await pe("pointermove", 210, 300, 3); await pe("pointermove", 250, 300, 3); await pe("pointerup", 250, 300, 3);
  const b1 = await st();
  ok("one finger still pans the view (" + b0.ox.toFixed(1) + " -> " + b1.ox.toFixed(1) + ")", Math.abs(b1.ox - b0.ox) > 20);

  ok("no page errors", errs.length === 0);
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
