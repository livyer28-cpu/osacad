// 0.31.211 (his report: the app closes and restarts by itself): the page keeps a small error log so the next report can
// say what broke. This test proves the log records a page error, an unhandled rejection and a touch-path exception, that
// the menu opens it, and that clearing it works.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 23000 + (process.pid % 700);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profel_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") { const e = d.params.exceptionDetails; errs.push(((e.exception && e.exception.description) || e.text || "").split("\n")[0]); } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  let fails = 0; const ok = (n, c, d) => { console.log((c ? "PASS " : "FAIL ") + n + (d ? " :: " + d : "")); if (!c) fails++; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');localStorage.removeItem('osacad_errlog_v1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);

  ok("the log starts empty", (await E("JSON.stringify(window.__errLogLoad())")) === "[]");
  // a page error
  await E("setTimeout(function(){ null.boom; }, 0); 1"); await sleep(300);
  // an unhandled promise rejection
  await E("Promise.reject(new Error('reject-probe')); 1"); await sleep(300);
  // a touch-path exception: make dispatchEvent throw once, then send a touch
  await E("(function(){window.__origDisp=cv.dispatchEvent.bind(cv);let n=0;cv.dispatchEvent=function(ev){if(ev.type==='pointerdown'&&n++===0)throw new Error('touch-probe');return window.__origDisp(ev)};return 1})()");
  await E("(function(){const cv2=document.getElementById('cv');const r=cv2.getBoundingClientRect();const t=new Touch({identifier:0,target:cv2,clientX:r.left+40,clientY:r.top+300});cv2.dispatchEvent(new TouchEvent('touchstart',{touches:[t],targetTouches:[t],changedTouches:[t],bubbles:true,cancelable:true}));return 1})()");
  await sleep(300);
  const rows = JSON.parse(await E("JSON.stringify(window.__errLogLoad())"));
  ok("a page error is recorded", rows.some(r => r.w === "error"), JSON.stringify(rows.map(r => r.w)));
  ok("an unhandled rejection is recorded", rows.some(r => r.w === "promise" && /reject-probe/.test(r.m)), JSON.stringify(rows.map(r => r.m).slice(0, 3)));
  ok("a touch-path exception is recorded", rows.some(r => r.w === "touch" && /touch-probe/.test(r.m)), JSON.stringify(rows.map(r => r.m)));
  ok("each row carries the tool and the entity count", rows.every(r => typeof r.tool === "string" && typeof r.ents === "number"), JSON.stringify(rows[0]));
  ok("the touch path said an Arabic message instead of dying", /خطأ في اللمس/.test(await E("(document.getElementById('msg')||{}).textContent||''")), await E("(document.getElementById('msg')||{}).textContent||''"));

  // the menu entry and the dialog
  await E("(function(){try{openMoreMenu();return 1}catch(e){return 'threw '+e.message}})()"); await sleep(400);
  const hasBtn = await E("!!document.getElementById('more_errlog')");
  ok("the menu has «سجل الأخطاء»", hasBtn === true, String(await E("(document.getElementById('more_errlog')||{}).textContent||''")));
  await E("(function(){document.getElementById('more_errlog').click();return 1})()"); await sleep(400);
  const txt = await E("(document.getElementById('errlog_list')||{}).textContent||''");
  ok("the dialog lists the errors in Arabic", /الأداة:/.test(txt) && txt.length > 20, txt.slice(0, 90));
  await E("(function(){document.getElementById('errlog_clear').click();return 1})()"); await sleep(200);
  ok("clearing empties the log", (await E("JSON.stringify(window.__errLogLoad())")) === "[]", String(await E("(document.getElementById('errlog_list')||{}).textContent||''")));
  ok("no unexpected page error beyond the probes", errs.filter(e => !/null|boom|probe/.test(e)).length === 0, errs.slice(0, 3).join(" | "));
  console.log(fails ? "SOME FAILED" : "ALL PASSED");
  ch.kill(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1) });
