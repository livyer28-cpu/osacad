// Interactive formwork take-off (SHSH): every input has a suggested default that Enter accepts, the numbers are
// computed from those inputs, the formula line names the values used, and the engineer-responsibility line is there.
const { spawn } = require("child_process"); const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21900 + (process.pid % 300);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profsh_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(((d.params.exceptionDetails.exception && d.params.exceptionDetails.exception.description) || d.params.exceptionDetails.text || "").split("\n")[0]); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text).slice(0, 200); return r.result ? r.result.value : undefined; };
  const ok = (n, c, x) => { console.log((c ? "PASS " : "FAIL ") + n + (x ? " :: " + String(x).slice(0, 300) : "")); if (!c) process.exitCode = 1; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);
  await E("(function(){const b=[...document.querySelectorAll('*')].filter(e=>/^(تمام|بعدين|تم)$/.test((e.textContent||'').trim())&&e.children.length===0&&e.getBoundingClientRect().width>0);b.forEach(t=>{try{(t.closest('button,.btn')||t).click()}catch(e){}});return 1})()"); await sleep(300);

  const loaded = await E("(function(){try{APP.ACT.lisp();return String(document.getElementById('lisp_log')?document.getElementById('lisp_log').textContent:'').slice(0,80)}catch(e){return 'EXC '+e.message}})()");
  ok("the LISP panel opens", !/^EXC/.test(String(loaded)), String(loaded).slice(0, 60));
  await sleep(400);
  // run SHSH from the command bar with every answer typed (defaults are shown in the prompts)
  await E("(function(){try{closePop&&closePop();return 1}catch(e){return 1}})()");
  const start = await E("(function(){try{const c=document.getElementById('cmd');c.value='LISP:SHSH';document.getElementById('run').click();return 'typed'}catch(e){return 'EXC '+e.message}})()");
  const answers = ["", "", "", "", "", "1.5", "", "", "", "0,0", "6,4"];   // defaults except prop spacing 1.5 m and the two corners
  let prompts = [], g = 0, done = false;
  while (g++ < 40) {
    await sleep(220);
    const bar = await E("!!document.getElementById('lispbar')");
    if (bar) {
      const what = String(await E("(document.getElementById('lispbarwhat')&&document.getElementById('lispbarwhat').textContent||'').slice(0,30)"));
      const ans = answers.length ? answers.shift() : "";
      prompts.push(what + "=>" + ans);
      const isPt = /ركن|corner|point/i.test(what);
      await E("(function(){try{lispAnswer(" + (isPt && ans ? "{pt:[" + ans + ",0]}" : ans === "" ? "{enter:true}" : "{text:" + JSON.stringify(ans) + "}") + ");return 1}catch(e){return 0}})()");
      continue;
    }
    const busy = await E("typeof lispBusy!=='undefined'&&lispBusy");
    if (!busy) { done = true; break; }
  }
  const out = String(await E("(function(){const a=document.getElementById('lisp_out')||document.getElementById('lisp_log');return a?a.textContent:''})()"));
  ok("the command ran to the end", done, String(start) + " prompts=" + prompts.length);
  ok("it asked for the type, the thickness, the pour height, the panels, the spacing, reuse, waste, nails and two corners", prompts.length >= 11, prompts.join(" | ").slice(0, 300));
  ok("the take-off prints panels and props", /اللوحات|لوحات/.test(out) && /عمدان/.test(out), out.slice(0, 200));
  ok("the formula line names the values used", /المساحة \/|تباعد/.test(out), out.slice(-320));
  ok("the engineer-responsibility line is there", /مسؤولية المهندس/.test(out), out.slice(-260));
  const ents = await E("JSON.stringify({n:APP.doc.ents.length,t:APP.doc.ents.map(e=>e.t).slice(0,4)})");
  ok("the slab outline is drawn", JSON.parse(String(ents)).n >= 1, ents);
  ok("no page errors", errs.filter(x => !/setPointerCapture/.test(String(x))).length === 0, errs.slice(0, 2).join(" | "));
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
