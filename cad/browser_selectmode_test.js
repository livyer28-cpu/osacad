/* 0.31.249: the «تحديد» button and its armed mode were removed in 0.31.211 (his instruction); the box is opened by double
   tap and the state is read from window.__boxLiveState(). This test follows that entry point. */
// 0.31.205 (his instruction, twice): the touch contract of the select mode, proved by driving real pointer events
// and reading the state after each gesture - not by reading the code.
//   normal mode : one finger pans, two fingers pinch (they do not pan)
//   select mode : one finger draws the box, two fingers pan and pinch
//   «إلغاء التحديد»: back to one finger = pan
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profsel_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") { const e = d.params.exceptionDetails; errs.push(((e.exception && e.exception.description) || e.text || "").split("\n")[0]); } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  let fails = 0; const ok = (n, c, detail) => { console.log((c ? "PASS " : "FAIL ") + n + (detail ? " :: " + detail : "")); if (!c) fails++; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  const pre = "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);
  const box = JSON.parse(await E("(()=>{const b=document.getElementById('cv').getBoundingClientRect();return JSON.stringify({l:b.left,t:b.top,w:b.width,h:b.height})})()"));
  const pe = (type, x, y, pid) => E("(()=>{const cv=document.getElementById('cv');cv.dispatchEvent(new PointerEvent('" + type + "',{pointerId:" + pid + ",pointerType:'touch',isPrimary:" + (pid === 1) + ",clientX:" + (box.l + x) + ",clientY:" + (box.t + y) + ",bubbles:true,cancelable:true}));return 1})()");
  // the state we judge: the mode flag, the gesture record, the view and what got selected
  const st = async () => JSON.parse(await E("JSON.stringify({boxArmed:(window.__boxLiveState?window.__boxLiveState():null),gesture:(g?(g.box?'box':(g.moved?'moved':'idle')):'none'),s:+view.s.toFixed(4),ox:+view.ox.toFixed(2),oy:+view.oy.toFixed(2),sel:sel.size})"));
  const reset = async () => await E("(function(){try{if(window.__boxLiveState&&window.__boxLiveState())boxClose();setTool('SELECT');sel.clear();doc.ents.length=0;doc.pline([[0,0],[50,0]],false);doc.pline([[50,0],[50,40]],false);view={s:0.5,ox:80,oy:700};draw();return 'ok'}catch(e){return 'threw '+e.message}})()");

  // 1) normal mode: one finger pans, nothing is boxed
  await reset();
  let a = await st();
  await pe("pointerdown", 100, 400, 1);
  await pe("pointermove", 130, 400, 1); await pe("pointermove", 160, 400, 1);
  let b = await st();
  ok("normal mode: one finger pans the drawing", Math.abs((b.ox - a.ox) - 60) < 1.5 && b.gesture === "moved", JSON.stringify({ before: a, after: b }));
  await pe("pointerup", 160, 400, 1); await sleep(120);
  let c = await st();
  ok("normal mode: that drag selected nothing", c.sel === 0, JSON.stringify(c));

  // 2) select mode on: one finger draws the box, the view does not move
  await reset();
  await E("boxOpen();1"); await sleep(120);
  a = await st();
  /* the box has to actually cover the two lines that reset() draws, otherwise a zero selection proves nothing */
  await pe("pointerdown", 20, 20, 1);
  await pe("pointermove", 200, 300, 1); await pe("pointermove", 390, 700, 1);
  b = await st();
  ok("select mode: one finger draws the box and the view stays put", b.boxArmed === true && b.gesture === "box" && Math.abs(b.ox - a.ox) < 0.01 && Math.abs(b.oy - a.oy) < 0.01, JSON.stringify({ before: a, after: b }));
  await pe("pointerup", 390, 700, 1); await sleep(250);
  c = await st();
  ok("select mode: releasing the box makes the selection and clears the mode", c.sel > 0 && c.boxArmed === false, JSON.stringify(c));

  // 3) select mode on: two fingers pan the drawing
  await reset();
  await E("boxOpen();1"); await sleep(120);
  a = await st();
  await pe("pointerdown", 120, 400, 1); await pe("pointerdown", 220, 400, 2);
  await pe("pointermove", 150, 400, 1); await pe("pointermove", 250, 400, 2);
  await pe("pointermove", 180, 400, 1); await pe("pointermove", 280, 400, 2);
  b = await st();
  ok("select mode: two fingers pan the drawing", Math.abs((b.ox - a.ox) - 60) < 1.5 && Math.abs(b.s - a.s) < 1e-6, JSON.stringify({ before: a, after: b }));
  // 4) and they still pinch
  await pe("pointermove", 60, 400, 1); await pe("pointermove", 340, 400, 2);
  c = await st();
  ok("select mode: spreading two fingers still zooms", c.s > a.s * 1.5, JSON.stringify({ before: a, after: c }));
  await pe("pointerup", 60, 400, 1); await pe("pointerup", 340, 400, 2); await sleep(120);

  // 5) normal mode: two fingers pinch, and do not pan
  await reset();
  a = await st();
  await pe("pointerdown", 120, 400, 1); await pe("pointerdown", 220, 400, 2);
  await pe("pointermove", 150, 400, 1); await pe("pointermove", 250, 400, 2);
  b = await st();
  ok("normal mode: two fingers sliding together do not pan", Math.abs(b.ox - a.ox) < 0.01, JSON.stringify({ before: a, after: b }));
  await pe("pointermove", 60, 400, 1); await pe("pointermove", 340, 400, 2);
  c = await st();
  ok("normal mode: spreading two fingers zooms", c.s > a.s * 1.5, JSON.stringify({ before: a, after: c }));
  await pe("pointerup", 60, 400, 1); await pe("pointerup", 340, 400, 2); await sleep(120);

  // 6) «إلغاء التحديد» puts one finger back on pan
  await reset();
  await E("boxOpen();1"); await sleep(100);
  const on = await st();
  await E("boxClose();1"); await sleep(100);   /* 0.31.249: the box is closed through boxClose() now - there is no «تحديد» button */
  a = await st();
  await pe("pointerdown", 100, 400, 1);
  await pe("pointermove", 130, 400, 1); await pe("pointermove", 160, 400, 1);
  b = await st();
  ok("switching the select mode off returns one finger to pan", on.boxArmed === true && a.boxArmed === false && Math.abs((b.ox - a.ox) - 60) < 1.5 && b.gesture === "moved", JSON.stringify({ armed: on, off: a, after: b }));
  await pe("pointerup", 160, 400, 1);

  ok("no page errors", errs.length === 0, errs.join(" | "));
  console.log(fails ? "SOME FAILED" : "ALL PASSED");
  ch.kill(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1) });
