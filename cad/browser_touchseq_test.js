// 0.31.211 (his instruction: «لمستين ورا بعض = يبدأ مستطيل التحديد»): the box is opened by a double tap and there is no
// button and no armed mode any more. This test drives ONLY touch events, in the order Android sends them, and checks the
// whole contract: one finger pans, a double tap opens the rectangle, the drag draws it, the release selects, a second
// double tap cancels, two fingers pan, and after a selection the mode is back to normal.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/proftq_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") { const e = d.params.exceptionDetails; errs.push(((e.exception && e.exception.description) || e.text || "").split("\n")[0]); } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  let fails = 0; const ok = (n, c, d) => { console.log((c ? "PASS " : "FAIL ") + n + (d ? " :: " + d : "")); if (!c) fails++; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);
  const touch = (type, touches, changed) => E("(()=>{const cv=document.getElementById('cv');const r=cv.getBoundingClientRect();" +
    "const mk=(p,i)=>new Touch({identifier:i,target:cv,clientX:r.left+p[0],clientY:r.top+p[1],pageX:r.left+p[0],pageY:r.top+p[1]});" +
    "const tl=" + JSON.stringify(touches) + ".map(mk), cl=" + JSON.stringify(changed || touches) + ".map(mk);" +
    "cv.dispatchEvent(new TouchEvent('" + type + "',{touches:tl,targetTouches:tl,changedTouches:cl,bubbles:true,cancelable:true}));return 1})()");
  const st = async () => JSON.parse(await E("JSON.stringify({live:(window.__boxLiveState?window.__boxLiveState():null),gesture:(g?(g.box?'box':(g.moved?'moved':'idle')):'none'),ox:+view.ox.toFixed(2),oy:+view.oy.toFixed(2),s:+view.s.toFixed(4),sel:sel.size,msg:(document.getElementById('msg')||{}).textContent||''})"));
  const reset = async () => await E("(function(){try{P.clear();g=null;_cr=null;if(window.__tapReset)window.__tapReset();}catch(e){}try{boxLive=false;setTool('SELECT');sel.clear();doc.ents.length=0;doc.pline([[0,0],[50,0]],false);doc.pline([[50,0],[50,40]],false);view={s:0.5,ox:80,oy:700};draw();return 'ok'}catch(e){return 'threw '+e.message}})()");
  const tap = async (x, y) => { await touch("touchstart", [[x, y]]); await sleep(30); await touch("touchend", [], [[x, y]]); await sleep(60); };

  // 1) no button on the screen
  ok("there is no «تحديد» button on the screen", (await E("document.querySelectorAll('#sel_fab').length")) === 0, "sel_fab count");
  ok("the box tool is not in the dock any more", (await E("document.querySelectorAll('[data-id=boxsel]').length")) === 0);

  // 2) one finger pans, exactly like the normal mode
  await reset(); let a = await st();
  await touch("touchstart", [[100, 400]]); await touch("touchmove", [[160, 400]]);
  let b = await st();
  ok("one finger pans", Math.abs((b.ox - a.ox) - 60) < 2 && b.gesture === "moved" && b.live === false, JSON.stringify({ before: a, after: b }));
  await touch("touchend", [], [[160, 400]]); await sleep(120);

  // 3) two quick taps open the rectangle, then the drag draws it and the release selects
  await reset(); await tap(120, 300); await tap(126, 304);
  let c = await st();
  ok("a double tap opens the rectangle", c.live === true, JSON.stringify(c));
  await touch("touchstart", [[40, 600]]); await touch("touchmove", [[380, 780]]);
  let d = await st();
  ok("the drag after the double tap draws the box", d.gesture === "box" && Math.abs(d.ox - 80) < 0.01, JSON.stringify(d));
  await touch("touchend", [], [[380, 780]]); await sleep(250);
  let e = await st();
  ok("the release selects and the rectangle closes itself", e.sel === 2 && e.live === false, JSON.stringify(e));

  // 4) a second double tap cancels
  await reset(); await tap(120, 300); await tap(124, 302); await sleep(400);
  let f1 = await st();
  await tap(120, 300); await tap(126, 302);
  let f2 = await st();
  ok("a second double tap cancels the rectangle", f1.live === true && f2.live === false, JSON.stringify({ opened: f1.live, after: f2.live, msg: f2.msg }));

  // 5) two slow taps are not a double tap.
  // 0.31.223: he asked for a slower window («اللمستين خليهم ابطئ شوية»), so the gap went 350 -> 500 ms; the "slow pair"
  // case moves from 420 ms to 620 ms because 420 ms is now inside the window and must open the box.
  await reset(); await tap(120, 300); await sleep(620); await tap(122, 300);
  let g2 = await st();
  ok("two taps more than 500 ms apart do not open the rectangle", g2.live === false, JSON.stringify(g2));
  await touch("touchstart", [[100, 400]]); await touch("touchmove", [[170, 400]]);
  let g3 = await st();
  ok("after two slow taps a one-finger drag still pans", Math.abs((g3.ox - g2.ox) - 70) < 2 && g3.gesture === "moved", JSON.stringify(g3));
  await touch("touchend", [], [[170, 400]]);

  // 6) two fingers pan while the rectangle is open
  await reset(); await tap(120, 300); await tap(124, 302); await sleep(300);
  a = await st();
  await touch("touchstart", [[120, 400], [220, 400]]); await touch("touchmove", [[150, 400], [250, 400]]); await touch("touchmove", [[180, 400], [280, 400]]);
  b = await st();
  ok("two fingers pan with the rectangle open", Math.abs((b.ox - a.ox) - 60) < 2, JSON.stringify({ before: a, after: b }));
  await touch("touchend", [[120, 400]], [[180, 400]]); await touch("touchend", [], [[120, 400]]);

  ok("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  console.log(fails ? "SOME FAILED" : "ALL PASSED");
  ch.kill(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1) });
