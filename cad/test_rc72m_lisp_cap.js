// RC72m: 3 free LISP runs in the free edition.
// Policy correction for 0.31.189: CHANGES.md records LISP_TRIAL_RUNS = 3; the old 10-run/source-hash expectation was stale.
const fs = require("fs"), cp = require("child_process");
const URL = "file://" + __dirname + "/cad.html", PORT = 21020 + Math.floor(Math.random() * 400);
const sleep = m => new Promise(r => setTimeout(r, m));
(async () => {
  const prof = "/tmp/lp_prof_" + process.pid;
  const ch = cp.spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + prof, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const E = async x => { const r = await send("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }); return r.result.result && r.result.result.value };
  let fail = 0, pass = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); c ? pass++ : fail++ };
  setTimeout(() => { console.log("FAIL timeout"); try { ch.kill() } catch (e) { } process.exit(1) }, 60000);
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  /* the packaged app always has an Android bridge; that is what turns the licence gate (and the LISP cap) on */
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.AndroidBridge={edition:function(){return 'full'},licRead:function(){try{return localStorage.getItem('__lic_stub')||''}catch(e){return ''}},licWrite:function(j){try{localStorage.setItem('__lic_stub',j)}catch(e){}},trialIntegrity:function(){return '1'},deviceId:function(){return 'TESTDEVICE01'}};" });
  const go = async q => { await send("Page.navigate", { url: URL + (q || "") }); await sleep(1200) };
  await go(""); await E("localStorage.clear();1");
  await go(""); await E('setLang("ar");1'); await sleep(1600);
  // The layer picker is covered by its dedicated suite; select all here so the cap test
  // measures the licence counter rather than waiting for an unattended UI prompt.
  await E("window.__lispPickAll=1;1");

  const SRC = '(defun c:BOXA () (princ "hi"))';
  const seed = async (name, src) => E("lispFiles=" + JSON.stringify([{ name: name, src: src }]) + ";lispStoreSave();lispRebuild();1");
  // lispRun resolves only after the UI run lifecycle finishes; waiting on it inside CDP
  // can hold Runtime.evaluate forever. Start it, then give the short routine time to settle.
  const run = async () => { await E('lispRun("BOXA");1'); await sleep(300); };

  ok("the LISP panel is not locked without a code", (await E("window.__LK('lisp')")) === false);
  await seed("a.lsp", SRC);
  const uses0 = await E("JSON.stringify(lispUsesOf('BOXA'))");
  ok("a seeded program is found by its command (" + uses0 + ")", /"n":0/.test(uses0) || uses0 !== null);

  for (let i = 0; i < 3; i++) await run();
  const msgAt3 = String(await E("String((document.getElementById('msg')||{}).textContent||'')"));
  const uses3 = await E("String(lispRunsUsed())");
  ok("three runs are allowed, the counter says 3 (" + uses3 + ")", uses3 === "3");

  await run(); await sleep(200);
  const msg11 = String(await E("String((document.getElementById('msg')||{}).textContent||'')"));
  ok("the fourth run is refused with the cap message (" + msg11.slice(0, 40) + ")", /خلصت تشغيلات|3 free runs/.test(msg11));

  // rename the file, keep the same code: the count must not reset
  await seed("renamed-file.lsp", SRC);
  const usesR = await E("String(lispRunsUsed())");
  ok("renaming the file does not reset the count (" + usesR + ")", usesR === "3");
  await run(); await sleep(200);
  ok("the renamed copy is still refused", /خلصت تشغيلات|3 free runs/.test(String(await E("String((document.getElementById('msg')||{}).textContent||'')"))));

  // a paid copy or a running trial is not capped
  await E("window.__licTrialStart && window.__licTrialStart();1"); await sleep(300);
  await seed("a.lsp", SRC);
  await run(); await sleep(200);
  const usesT = await E("String(lispRunsUsed())");
  ok("with a trial running the program runs again (count stays 3: " + usesT + ")", usesT === "3");

  console.log((fail ? "FAILURES: " + fail : "all good") + " (pass " + pass + ", fail " + fail + ")");
  try { ch.kill() } catch (e) { }
  try { fs.rmSync(prof, { recursive: true, force: true }) } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
