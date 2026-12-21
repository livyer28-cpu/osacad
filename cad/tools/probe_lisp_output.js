/* 0.31.355: a named LISP command's printed output reaches the screen.
   On 0.31.354 the new engine path said only "done N", so SHFINFO printed six lines into the log and the user saw
   nothing. This probe runs the command the way the UI runs it and reads the message line. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_lout_" + process.pid, sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = "file://" + __dirname + "/../cad.html";
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21061", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21061/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value; };
  let fail = 0, pass = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (c) pass++; else fail++; };
  setTimeout(() => { console.log("FAIL timeout"); process.exit(1); }, 90000);
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: URL + "?v=" + Date.now() }); await sleep(3400);
  for (let i = 0; i < 40 && (await E("!!document.getElementById('bootov')")); i++) await sleep(250);
  const msg = () => E("(function(){ const m=document.getElementById('msg'); return m?String(m.textContent):''; })()");
  await E("(function(){ try { shutEnsureLoaded(); return 1 } catch(e){ return 'ERR '+e.message } })()"); await sleep(600);
  /* the layer picker is a dialog; answer it the way a user pressing "select all" would */
  await E("(function(){ try { lispLayerPick = async function(){ return new Set(); }; } catch(e) { } try { APP.doc.cmd('LINE 0,0 100,0'); APP.draw(); } catch(e) { } const m=document.getElementById('msg'); if(m) m.textContent=''; return 1 })()");
  const ran = await E("(async function(){ try { await lispRun('SHFINFO'); return 'ok' } catch(e){ return 'ERR '+e.message } })()");
  await sleep(400);
  const m1 = await msg();
  ok("SHFINFO runs through the command path (" + ran + ")", ran === "ok");
  ok("the screen shows the last line this command printed, not a done line", /SHFTAB/.test(m1));
  ok("it is this command's output, not what the app printed at load", !/vl-load-com|SCAF loaded|محمّل/.test(m1.slice(0, 60)));
  ok("the message is not empty and not a bare counter", m1.trim().length > 40 && !/^\D{0,12}\d+\D{0,12}$/.test(m1.trim()));
  const rect = await E("(function(){ const m=document.getElementById('msg'); if(!m) return 'none'; const b=m.getBoundingClientRect(); return JSON.stringify({x:Math.round(b.left),y:Math.round(b.top),w:Math.round(b.width),h:Math.round(b.height)}); })()");
  console.log("MSGRECT:", rect);
  await sleep(500);
  const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/lisp_output.png", Buffer.from(r.result.data, "base64"));
  console.log("MSG:", m1.slice(0, 200).replace(/\s+/g, " "));
  console.log("---- " + pass + " pass, " + fail + " fail");
  try { ws.close(); } catch (e) { } try { ch.kill(); } catch (e) { }
  try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
