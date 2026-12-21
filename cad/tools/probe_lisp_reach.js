/* 0.31.356: the SHUT commands are reachable from the app (panel card + command bar), a command's output does not fade,
   and tapping the message line opens the whole printed output in a scrollable panel.
   On 0.31.355 the first two fail: SHFINFO is not in lispI.commands() and the line disappears after 3 s. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_lreach_" + process.pid, sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = "file://" + __dirname + "/../cad.html";
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21071", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21071/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value; };
  const J = async e => { const v = await E("JSON.stringify(" + e + ")"); try { return JSON.parse(v); } catch (e2) { return null; } };
  let fail = 0, pass = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (c) pass++; else fail++; };
  setTimeout(() => { console.log("FAIL timeout"); process.exit(1); }, 110000);
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(n, Buffer.from(r.result.data, "base64")); };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: URL + "?v=" + Date.now() }); await sleep(3400);
  for (let i = 0; i < 40 && (await E("!!document.getElementById('bootov')")); i++) await sleep(250);
  await E("(function(){ try { shutEnsureLoaded(); if (!lispI) lispRebuild(); return 1 } catch(e){ return 'ERR '+e.message } })()"); await sleep(700);

  ok("SHUT has a card in the LISP panel like SCAF", (await E("(function(){ try { return lispFiles.some(function(f){return f.name==='SHUT.lsp';}); } catch(e){ return 'ERR '+e.message } })()")) === true);
  ok("SHFINFO is a command the app itself knows (command bar / LISP: path)", (await E("(function(){ try { return lispHasCmd('SHFINFO'); } catch(e){ return 'ERR '+e.message } })()")) === true);
  ok("SHFTAB and SHSH are known the same way", (await E("(function(){ try { return lispHasCmd('SHFTAB') && lispHasCmd('SHSH') && lispHasCmd('SHFW'); } catch(e){ return 'ERR '+e.message } })()")) === true);
  const panelTxt = await E("(function(){ try { openLisp(); const p=document.getElementById('lispp'); const t=p?p.textContent:''; return t.slice(0,4000); } catch(e){ return 'ERR '+e.message } })()");
  ok("the panel names the SHUT commands so they can be tapped", /SHFINFO/.test(panelTxt) && /SHFTAB/.test(panelTxt));
  await shot("/tmp/lisp_panel_shut.png");
  await E("(function(){ const p=document.getElementById('lispp'); if(p) p.scrollTop = p.scrollHeight; return 1 })()"); await sleep(400);
  await shot("/tmp/lisp_panel_shut2.png");
  await E("(function(){ const p=document.getElementById('lispp'); if(p) p.remove(); return 1 })()");

  /* run a command the way the app runs it and hold the line */
  await E("(function(){ try { lispLayerPick = async function(){ return new Set(); }; } catch(e) { } try { APP.doc.cmd('LINE 0,0 100,0'); APP.draw(); } catch(e) { } return 1 })()");
  await E("(async function(){ try { await lispRun('SHFINFO'); return 'ok' } catch(e){ return 'ERR '+e.message } })()");
  await sleep(400);
  const m1 = await E("(function(){ const m=document.getElementById('msg'); return m?String(m.textContent):''; })()");
  ok("the line shows the command's own last line", /SHFTAB/.test(m1));
  await sleep(3600);
  const gone = await E("(function(){ const m=document.getElementById('msg'); return m?m.classList.contains('gone'):true; })()");
  const m2 = await E("(function(){ const m=document.getElementById('msg'); return m?String(m.textContent):''; })()");
  ok("the line is still there after 4 s, it does not fade like a hint (" + (gone ? "faded" : "still up") + ")", gone === false && m2 === m1);

  /* tap the line: the whole printed output opens */
  await E("(function(){ const m=document.getElementById('msg'); m.click(); return 1 })()"); await sleep(400);
  const out = await E("(function(){ const p=document.getElementById('lispout_p'); return p?String(p.textContent):''; })()");
  ok("tapping the line opens the full printed output", /بيانات التصميم/.test(out) && /999776002/.test(out) && out.length > 400);
  const scrolls = await E("(function(){ const p=document.getElementById('lispout_p'); if(!p) return 'none'; const cs=getComputedStyle(p); return cs.overflowY; })()");
  ok("the output panel scrolls (" + scrolls + ")", scrolls === "auto" || scrolls === "scroll");
  await shot("/tmp/lisp_output_panel.png");
  await E("(function(){ const x=document.getElementById('lispout_x'); if(x) x.click(); return 1 })()"); await sleep(250);
  ok("closing it removes the panel", (await E("!!document.getElementById('lispout')")) === false);

  console.log("---- " + pass + " pass, " + fail + " fail");
  try { ws.close(); } catch (e) { } try { ch.kill(); } catch (e) { }
  try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
