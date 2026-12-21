// 0.31.213 (his report on the real phone: «اللمس مرتين مش شغال»). This test dispatches ONLY touch events, in the order and
// with the timings a real Android WebView sends them (touchstart -> touchend, a pause, then the second touchstart which
// must open the rectangle by itself), and it also covers the cases that must NOT count as a double tap.
const { spawn } = require("child_process");
const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 32000 + (process.pid % 600);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profdt_" + Date.now(), "about:blank"], { stdio: "ignore" });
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
  // one Android touch event: touches is what stays on the glass, changed what the event is about
  const tev = (type, touches, changed) => E("(()=>{const cv=document.getElementById('cv');const r=cv.getBoundingClientRect();" +
    "const mk=(p,i)=>new Touch({identifier:i,target:cv,clientX:r.left+p[0],clientY:r.top+p[1],pageX:r.left+p[0],pageY:r.top+p[1],radiusX:6,radiusY:6,force:1});" +
    "const tl=" + JSON.stringify(touches) + ".map(mk), cl=" + JSON.stringify(changed || touches) + ".map(mk);" +
    "cv.dispatchEvent(new TouchEvent('" + type + "',{touches:tl,targetTouches:tl,changedTouches:cl,bubbles:true,cancelable:true}));return 1})()");
  const st = async () => JSON.parse(await E("JSON.stringify({live:(window.__boxLiveState?window.__boxLiveState():null),gesture:(g?(g.box?'box':(g.moved?'moved':'idle')):'none'),ox:+view.ox.toFixed(2),sel:sel.size,msg:(document.getElementById('msg')||{}).textContent||''})"));
  const reset = async () => await E("(function(){try{P.clear();g=null;_cr=null;if(window.__tapReset)window.__tapReset();}catch(e){}try{boxLive=false;setTool('SELECT');sel.clear();doc.ents.length=0;doc.pline([[0,0],[50,0]],false);doc.pline([[50,0],[50,40]],false);view={s:0.5,ox:80,oy:700};draw();return 'ok'}catch(e){return 'threw '+e.message}})()");
  // a real tap: 70 ms down, release; the pause is the gap between the two taps
  const tap = async (x, y, hold) => { await tev("touchstart", [[x, y]]); await sleep(hold || 70); await tev("touchend", [], [[x, y]]); };

  // 1) the reported case: two taps 140 ms apart, then the SAME second finger drags the rectangle out
  await reset();
  await tap(60, 600); await sleep(140);
  await tev("touchstart", [[60, 600]]); await sleep(40);
  const onSecondPress = await st();
  ok("the second press opens the rectangle immediately (no third touch)", onSecondPress.live === true, JSON.stringify(onSecondPress));
  await tev("touchmove", [[120, 660]]); await tev("touchmove", [[380, 780]]);
  const dragging = await st();
  { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/downloads/dt-drag-0.31.213.png", Buffer.from(r.result.data, "base64")); }
  ok("the same finger drags the rectangle", dragging.gesture === "box", JSON.stringify(dragging));
  await tev("touchend", [], [[380, 780]]); await sleep(250);
  const done = await st();
  { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/downloads/dt-selected-0.31.213.png", Buffer.from(r.result.data, "base64")); }
  ok("releasing selects and the rectangle closes itself", done.sel === 2 && done.live === false, JSON.stringify(done));

  // 2) a slow pair is not a double tap and pans instead.
  // 0.31.223: the user asked for a slower window («اللمستين خليهم ابطئ شوية»), so the gap went 350 -> 500 ms. The
  // "slow pair" case therefore moves from 400 ms to 600 ms: 400 ms is now inside the window and must open the box,
  // which case 1 covers.
  await reset();
  await tap(150, 330); await sleep(600);
  await tev("touchstart", [[150, 330]]); await sleep(40);
  const slow = await st();
  await tev("touchmove", [[210, 330]]); await sleep(30);
  const slowPan = await st();
  await tev("touchend", [], [[210, 330]]);
  ok("two taps 600 ms apart do not open the rectangle", slow.live === false, JSON.stringify(slow));
  ok("that drag pans the drawing", Math.abs((slowPan.ox - slow.ox) - 60) < 2 && slowPan.gesture === "moved", JSON.stringify(slowPan));

  // 3) a long press followed by a tap is not a double tap
  await reset();
  await tap(150, 330, 520); await sleep(120);
  await tev("touchstart", [[150, 330]]); await sleep(40);
  const longPress = await st();
  await tev("touchend", [], [[150, 330]]);
  ok("a 520 ms press followed by a tap is not a double tap (tap limit is now 400 ms)", longPress.live === false, JSON.stringify(longPress));

  // 4) two taps far apart are not a double tap. 0.31.223: the distance tolerance went 40 -> 50 px on the same request,
  // so this case uses 70 px instead of 45: 45 px is now inside the tolerance and must open the box.
  await reset();
  await tap(150, 330); await sleep(130);
  await tev("touchstart", [[220, 330]]); await sleep(40);
  const far = await st();
  await tev("touchend", [], [[220, 330]]);
  ok("taps 70 px apart are not a double tap", far.live === false, JSON.stringify(far));

  // 5) and a double tap again closes it
  await reset();
  await tap(150, 330); await sleep(130); await tap(153, 332); await sleep(60);
  const opened = await st();
  await sleep(60); await tap(150, 330); await sleep(130); await tap(153, 332); await sleep(60);
  const closed = await st();
  ok("a second double tap closes the rectangle", opened.live === true && closed.live === false, JSON.stringify({ opened: opened.live, closed: closed.live }));

  // 6) the touch path and the pointer path must not both count one press (the lock)
  await reset();
  await tap(150, 330); await sleep(130);
  await tev("touchstart", [[150, 330]]);
  await E("(function(){const cv=document.getElementById('cv');const r=cv.getBoundingClientRect();cv.dispatchEvent(new PointerEvent('pointerdown',{pointerId:7,pointerType:'touch',isPrimary:true,clientX:r.left+150,clientY:r.top+330,bubbles:true,cancelable:true}));return 1})()");
  await sleep(30);
  const both = await st();
  await tev("touchend", [], [[150, 330]]);
  ok("a duplicated press does not toggle twice", both.live === true, JSON.stringify(both));

  ok("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  console.log(fails ? "SOME FAILED" : "ALL PASSED");
  ch.kill(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1) });
