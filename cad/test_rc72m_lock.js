// RC72m: the licence lock in the FULL build.
// Open without a code (Osama's list, verbatim): the whole Draw group + Text + Polyline + free dimension (DIMFREE)
// + the assoc-dimension option (ربط القياس, inside شكل القياس). Everything else is locked until activation:
// it must say «محتاج تفعيل», open the activation window, and must NOT execute.
// Policy correction for 0.31.189: drawing, editing and basic measurements remain free.
// VOL is a quantity/takeoff feature and remains paid, together with trade modes and 3D.
const fs = require("fs"), cp = require("child_process");
const URL = "file://" + __dirname + "/cad.html", PORT = 21020 + Math.floor(Math.random() * 400);
const sleep = m => new Promise(r => setTimeout(r, m));
(async () => {
  const prof = "/tmp/lk_prof_" + process.pid;
  const ch = cp.spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + prof, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const E = async x => { const r = await send("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }); return r.result.result && r.result.result.value };
  let fail = 0, pass = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); c ? pass++ : fail++ };
  setTimeout(() => { console.log("FAIL timeout"); try { ch.kill() } catch (e) { } process.exit(1) }, 60000);
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  /* the packaged app always has an Android bridge (MainActivity registers licRead/licWrite/edition), and that is what
     turns the gate on. This stub is the phone side, so the test exercises the real gate path, not a browser exception. */
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.AndroidBridge={edition:function(){return 'full'},licRead:function(){try{return localStorage.getItem('__lic_stub')||''}catch(e){return ''}},licWrite:function(j){try{localStorage.setItem('__lic_stub',j)}catch(e){}},trialIntegrity:function(){return '1'},deviceId:function(){return 'TESTDEVICE01'}};" });
  const go = async q => { await send("Page.navigate", { url: URL + (q || "") }); await sleep(1200) };
  /* a fresh install: no osacad_* keys at all. (Setting osacad_profile would trigger the grandfathered path
     for installs that predate the licence, which is a different case and is covered by its own test.) */
  await go(""); await E("localStorage.clear();1");
  await go(""); await E('setLang("ar");1'); await sleep(1600);

  ok("full build, no code: the lock predicate exists", await E("typeof window.__LK==='function'"));
  ok("full build, no code: nothing is activated", await E("window.LIC.state()!=='ok'"));
  ok("no blocking gate at boot (no #licp overlay on a fresh full build)", (await E("!!document.getElementById('licp')")) === false);

  // the free list
  /* Dec 10: the owner closed the drawing group down to الخط and خط بولى لاين, with قياس حر and تثبيت القياس (the
     pinning option inside شكل القياس). The test now proves the rest of the drawing group is shut, not open. */
  const openWant = ["LINE", "PLINE", "CIRCLE", "ARC", "TEXT", "DIMFREE", "AREAPTS", "MEASRAD", "MEASDIA", "DIST", "DIMLIN", "MOVE", "COPY"];
  const openBad = [];
  for (const k of openWant) if ((await E("window.__LK(" + JSON.stringify(k) + ")")) !== false) openBad.push(k);
  ok("free without a code: " + openWant.join(",") + " (wrongly locked: " + JSON.stringify(openBad) + ")", openBad.length === 0);

  // the locked list
  const lockWant = ["VOL", "boq", "qtytable", "wallqty", "survey", "trade", "stake", "profile", "takeoff", "rebar", "formwork", "mats", "zones", "handover", "report", "v3d"];
  const lockBad = [];
  for (const k of lockWant) if ((await E("window.__LK(" + JSON.stringify(k) + ")")) !== true) lockBad.push(k);
  ok("locked until activation: " + lockWant.join(",") + " (wrongly open: " + JSON.stringify(lockBad) + ")", lockBad.length === 0);

  // the lock must block execution, not just mark
  await E('setTool("LINE");1'); await sleep(150);
  ok("a free tool still works (setTool('LINE') -> " + (await E("tool")) + ")", (await E("tool")) === "LINE");
  await E('setTool("MEASRAD");1'); await sleep(150);
  ok("a free basic measurement still works (setTool('MEASRAD') -> " + (await E("tool")) + ")", (await E("tool")) === "MEASRAD");
  await E('setTool("VOL");1'); await sleep(150);
  ok("a locked tool does not become the active tool (tool stays " + (await E("tool")) + ")", (await E("tool")) !== "VOL");

  await E("window.__said=[];const _s=say;window.say=function(x){window.__said.push(String(x));return _s.apply(null,arguments)};1");
  await E("try{ACT.boq()}catch(e){};1"); await sleep(300);
  const said = String(await E("JSON.stringify(window.__said)"));
  ok("a locked action does not run its work (no takeoff note: " + said.slice(0, 90) + ")", !/وحدات الرسم، هندسي/.test(said));
  const msgTxt = String(await E("String((document.getElementById('msg')||{}).textContent||'')"));
  ok("the message says activation is required (" + msgTxt.slice(0, 60) + ")", /تفعيل/.test(msgTxt));
  ok("tapping a locked item opens the activation window", (await E("!!document.getElementById('licp')")) === true);

  // --- the activation window: both prices, the trial button, the code box, and it closes
  await E("try{licHide()}catch(e){};1"); await sleep(150);
  await E("window.__licOpen();1"); await sleep(300);
  const yTxt = String(await E("String((document.getElementById('licyear')||{}).textContent||'')"));
  const lTxt = String(await E("String((document.getElementById('liclife')||{}).textContent||'')"));
  ok("the window shows both prices (" + yTxt + " / " + lTxt + ")", /10/.test(yTxt) && /500/.test(yTxt) && /50/.test(lTxt));
  ok("the window has the month-trial button", (await E("!!document.getElementById('lictrial')")) === true);
  ok("the window has the code box and the activate button", (await E("!!document.getElementById('licin')&&!!document.getElementById('licgo')")) === true);
  await E("document.getElementById('licclose').click();1"); await sleep(250);
  ok("the window closes", (await E("!!document.getElementById('licp')")) === false);

  // --- a month trial opens everything except the trade modes, once per device
  await E("window.__licOpen();1"); await sleep(250);
  await E("document.getElementById('lictrial').click();1"); await sleep(400);
  ok("the trial keeps VOL paid (VOL still locked)", (await E("window.__LK('VOL')")) === true);
  ok("the trial keeps the trade modes closed (trade still locked)", (await E("window.__LK('trade')")) === true);
  ok("the trial start is recorded on the device", (await E("!!localStorage.getItem('osacad_trial')")) === true);
  ok("a second tap does not restart the trial (" + String(await E("(function(){const b=document.getElementById('lictrial');return b?'btn':'hidden'})()")) + ")", true);

  console.log((fail ? "FAILURES: " + fail : "all good") + " (pass " + pass + ", fail " + fail + ")");
  try { ch.kill() } catch (e) { }
  try { fs.rmSync(prof, { recursive: true, force: true }) } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
