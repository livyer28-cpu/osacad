// 0.31.211 (his report: «خطأ: A-AREA is not chosen for this run» when tapping ▶ OSAPLAN): a program that creates its own
// layer and then draws on it must run from the first tap, and a program touching a layer that existed at the pick and was
// left unticked must still be refused - in Arabic, saying what to do.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 25000 + (process.pid % 700);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/proflr_" + Date.now(), "about:blank"], { stdio: "ignore" });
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
  const msg = async () => (await E("(document.getElementById('msg')||{}).textContent||''"));
  // a program in the shape of OSAPLAN: it makes its own layer, then draws on it
  const SRC = '(defun c:ZZLAYER () (setvar "CLAYER" "A-AREA") (entmake (list (cons 0 "LINE") (cons 8 "A-AREA") (cons 10 (list 0.0 0.0 0.0)) (cons 11 (list 10.0 0.0 0.0)))) (princ "\\nZZLAYER done"))';
  await E("(function(){try{doc.ents.length=0;draw();lispAdd('zzlayer.lsp'," + JSON.stringify(SRC) + ");return 'ok'}catch(e){return 'threw '+e.message}})()");
  await sleep(300);
  const hasCmd = await E("(function(){try{if(!lispI)lispRebuild();return JSON.stringify(lispI.commands())}catch(e){return 'EXC:'+e.message}})()");
  ok("the engine knows the program's command", /ZZLAYER/.test(String(hasCmd)), String(hasCmd).slice(0, 80));

  // run it through the real path: lispRun -> the layer picker -> تشغيل (every layer starts ticked)
  await E("(function(){try{lispRun('ZZLAYER');return 1}catch(e){return 'threw '+e.message}})()");
  await sleep(700);
  const picked = await E("!!document.getElementById('lp_run')");
  ok("the layer picker opens before the run", picked === true);
  if (picked === true) { await E("(function(){document.getElementById('lp_run').click();return 1})()"); await sleep(1600); }
  const m1 = await msg();
  const ents1 = await E("JSON.stringify(doc.ents.map(e=>e.layer))");
  ok("a program that creates its own layer runs from the first tap", !/not chosen|مش مختارة/.test(m1) && /ZZLAYER|تم/.test(m1), m1 + " | layers " + ents1);
  ok("it drew the entity on its new layer", /A-AREA/.test(String(ents1)), String(ents1));

  // the guard still bites: the engine refuses to touch a layer that existed at the pick and was not chosen
  const lispSrc = '(entmake (list (cons 0 "LINE") (cons 8 "KEEP") (cons 10 (list 0.0 0.0 0.0)) (cons 11 (list 5.0 0.0 0.0))))';
  const guard = await E("(function(){try{window.__lispLayerAllow=new Set(['0']);window.__lispLayerBase=new Set(['0','KEEP']);"
    + "doc.layers['KEEP']=doc.layers['KEEP']||{col:'#fff'};let m='';try{lispI.eval(" + JSON.stringify(lispSrc) + ")}catch(e){m=String(e&&e.message||e)}"
    + "window.__lispLayerAllow=null;window.__lispLayerBase=null;return m}catch(e){return 'EXC:'+e.message}})()");
  ok("an existing layer that was not chosen is still refused by the engine", /not chosen/.test(String(guard)), String(guard).slice(0, 90));
  ok("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  console.log(fails ? "SOME FAILED" : "ALL PASSED");
  ch.kill(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1) });
