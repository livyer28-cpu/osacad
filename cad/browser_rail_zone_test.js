// 0.31.255 (his report: «خلى مساحة اللمس ١٥ بالمية من عرض الشاشة ... ومتترمسش»). The area that shows the side rail is
// 15% of the screen width, measured from the rail's own edge and worked out from the width, not a fixed 18 px. It paints
// nothing, and it does not swallow touches: a stroke or a vertical drag started inside it still works.
// This test dispatches real touch events the way an Android WebView does and checks the boundary at 14% and 16%.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 32400 + (process.pid % 500);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profrz_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") { const e = d.params.exceptionDetails; errs.push(((e.exception && e.exception.description) || e.text || "").split("\n")[0]); } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || ""); return r.result ? r.result.value : undefined; };
  let fails = 0; const ok = (n, c, d) => { console.log((c ? "PASS " : "FAIL ") + n + (d ? " :: " + d : "")); if (!c) fails++; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');localStorage.removeItem('osacad_rail_autohide');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2800);

  const tev = (type, touches, changed) => E("(()=>{const cv=document.getElementById('cv');const r=cv.getBoundingClientRect();" +
    "const mk=(p,i)=>new Touch({identifier:i,target:cv,clientX:r.left+p[0],clientY:r.top+p[1],pageX:r.left+p[0],pageY:r.top+p[1],radiusX:6,radiusY:6,force:1});" +
    "const tl=" + JSON.stringify(touches) + ".map(mk), cl=" + JSON.stringify(changed || touches) + ".map(mk);" +
    "cv.dispatchEvent(new TouchEvent('" + type + "',{touches:tl,targetTouches:tl,changedTouches:cl,bubbles:true,cancelable:true}));return 1})()");
  const W = async () => await E("innerWidth");
  const state = async () => JSON.parse(await E("JSON.stringify({rshow:document.body.classList.contains('rshow'),rhide:document.body.classList.contains('rhide'),left:document.body.classList.contains('sr-l'),sr:document.body.classList.contains('sr'),zone:railZoneWidth(),ents:doc.ents.length})"));

  // a swipe that starts at x and moves horizontally by dx over 4 steps
  const swipe = async (x, y, dx, dy) => {
    const steps = 4;
    await tev("touchstart", [[x, y]]);
    for (let i = 1; i <= steps; i++) { await tev("touchmove", [[x + dx * i / steps, y + (dy || 0) * i / steps]]); await sleep(30); }
    await tev("touchend", [], [[x + dx, y + (dy || 0)]]);
    await sleep(120);
  };
  const reset = async () => { await E("(function(){try{P.clear();g=null;_cr=null;document.body.classList.remove('rshow');}catch(e){}return 1})()"); await sleep(60); };

  const s0 = await state();
  const w = await W();
  ok("the rail exists and starts hidden", s0.sr && s0.rhide && !s0.rshow, JSON.stringify(s0));
  ok("the swipe area is 15% of the width, from the width", s0.zone === Math.round(w * 0.15), "zone=" + s0.zone + " width=" + w);
  ok("on a 412 px screen that is 62 px", w !== 412 || s0.zone === 62, "zone=" + s0.zone);
  const strip = JSON.parse(await E("(function(){const el=document.getElementById('rstrip');if(!el)return 'null';const c=getComputedStyle(el);return JSON.stringify({w:c.width,pe:c.pointerEvents,bg:c.backgroundColor,disp:c.display})})()"));
  ok("nothing is painted for the zone (transparent, no pointer capture)", strip.bg === "rgba(0, 0, 0, 0)" && strip.pe === "none", JSON.stringify(strip));

  const at = pct => s0.left ? Math.round(w * pct) : Math.round(w * (1 - pct));
  const inward = s0.left ? 1 : -1;

  // 1) 14% of the width: the swipe opens the rail
  await reset();
  await swipe(at(0.14), 500, inward * 60, 0);
  let s = await state();
  ok("a horizontal swipe starting at 14% opens the rail", s.rshow === true, JSON.stringify({ rshow: s.rshow }));

  // 2) 16% of the width: it does not
  await reset();
  await swipe(at(0.16), 500, inward * 60, 0);
  s = await state();
  ok("a horizontal swipe starting at 16% does not open the rail", s.rshow === false, JSON.stringify({ rshow: s.rshow }));

  // 3) a vertical drag inside the zone still pans the drawing (not a rail swipe)
  await reset();
  const oy0 = await E("+view.oy.toFixed(2)");
  await swipe(at(0.10), 500, 0, 90);
  s = await state();
  const oy1 = await E("+view.oy.toFixed(2)");
  ok("a vertical drag inside the zone still pans the drawing", s.rshow === false && oy1 !== oy0, JSON.stringify({ rshow: s.rshow, oy0: oy0, oy1: oy1 }));

  // 4) a stroke started inside the zone still draws
  await reset();
  await E("(function(){doc.ents.length=0;doc._v=(doc._v||0)+1;setTool('LINE');return 1})()");
  await sleep(80);
  const n0 = await E("doc.ents.length");
  await tev("touchstart", [[at(0.06), 380]]); await sleep(60); await tev("touchend", [], [[at(0.06), 380]]); await sleep(140);
  await tev("touchstart", [[at(0.12), 620]]); await sleep(60); await tev("touchend", [], [[at(0.12), 620]]); await sleep(160);
  const n1 = await E("doc.ents.length");
  const msg = await E("(document.getElementById('msg')||{}).textContent||''");
  ok("two taps inside the zone still draw a line", n1 > n0, "ents " + n0 + " -> " + n1 + " msg=" + String(msg).slice(0, 60));

  // 5) with the rail shown, an outward swipe from the zone closes it (0.31.256: the strip gesture only applies to the
  //    select tool with nothing collected, so the tool is put back to SELECT first - a command in progress keeps the touch)
  await reset();
  await E("(function(){try{setTool('SELECT');}catch(e){} pts.length=0; return 1})()");
  await sleep(120);
  await E("(function(){document.body.classList.add('rshow');return 1})()");
  await sleep(60);
  await swipe(at(0.10), 500, -inward * 60, 0);
  s = await state();
  ok("with the rail shown, an outward swipe from the zone closes it", s.rshow === false, JSON.stringify({ rshow: s.rshow }));

  ok("no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
  console.log(fails ? "FAILED " + fails : "ALL OK");
  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
