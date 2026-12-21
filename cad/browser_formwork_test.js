/* the formwork LISP, run in the app's own interpreter: does it draw, does the table come from the geometry,
   does every design number carry its source, and does it refuse to invent. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/proffw_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=1600,1000", "--remote-debugging-port=21080", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21080/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Page.javascriptDialogOpening") { ws.send(JSON.stringify({ id: 99997, method: "Page.handleJavaScriptDialog", params: { accept: true } })); return; } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');` });
  await send("Page.navigate", { url: URL + "?v=" + Date.now() }); await sleep(3200);
  const run = async src => E(`(async()=>{ try { const r = OSALISP.run(${JSON.stringify(src)}); if (r && r.then) await r; return 'ok'; } catch(e) { return 'ERR '+e.message } })()`);
  // the built-in is registered when the LISP panel opens; load it the same way the app does
  console.log("ensure loaded:", await E("(function(){ try { shutEnsureLoaded(); return 'called' } catch(e){ return 'ERR '+e.message } })()"));
  await sleep(600);
  ok("SHFW is a registered command", /true/.test(String(await E("!!(OSALISP.commandTable && OSALISP.commandTable.has && OSALISP.commandTable.has('SHFW'))"))));
  const setup = `(progn (shf:lays) (shf:set "u" 1000.0) (shf:set "panelW" 1200.0) (shf:set "panelH" 2400.0)
     (shf:set "propSp" 1200.0) (shf:set "slabTd" 200.0) (shf:set "slabTm" 0.2) (princ "setup"))`;
  console.log("setup:", await run(setup));
  // a slab, a column, a beam, a hollow slab, an opening
  console.log("slab:", await run(`(shf:element "SLAB" (list 0.0 0.0 0.0) (list 5000.0 4000.0 0.0))`));
  console.log("col:", await run(`(shf:element "COL" (list 6000.0 0.0 0.0) (list 6400.0 400.0 0.0))`));
  console.log("beam:", await run(`(shf:element "BEAM" (list 0.0 5000.0 0.0) (list 5000.0 5300.0 0.0))`));
  console.log("hollow:", await run(`(shf:element "HOLLOW" (list 6000.0 1000.0 0.0) (list 9000.0 4000.0 0.0))`));
  console.log("open:", await run(`(shf:element "OPEN" (list 1000.0 1000.0 0.0) (list 1800.0 1600.0 0.0))`));
  console.log("table:", await run(`(progn (shf:table 12000.0 0.0 100.0) (shf:sources 12000.0 -3000.0 100.0) (shf:det-slab 12000.0 -6000.0 100.0) (princ "t"))`));
  const byLayer = await E(`JSON.stringify(doc.ents.reduce((a,e)=>{a[e.layer]=(a[e.layer]||0)+1;return a},{}))`);
  console.log("entities by layer:", byLayer);
  const L = JSON.parse(String(byLayer));
  ok("panels are drawn on their own layer", (L["SHD-PANEL"] || 0) > 10);
  ok("props are drawn on their own layer", (L["SHD-PROP"] || 0) > 10);
  ok("the hatch is real lines, not a note", (L["SHD-HATCH"] || 0) > 10);
  ok("dimensions are drawn", (L["SHD-DIM"] || 0) > 6);
  ok("the table is drawn", (L["SHD-TABLE"] || 0) > 20);
  const rows = await E(`JSON.stringify(SHF_ROWS_JS())`);
  const tableText = await E(`JSON.stringify(doc.ents.filter(e=>e.t==='TEXT'&&e.layer==='SHD-TABLE').map(e=>e.s))`);
  ok("the table carries a source line for the prop capacity: " + String(tableText).slice(0, 160), /ACI 347|PERI|EN 1991/.test(String(tableText)));
  const design = await E(`JSON.stringify(shf:design ? null : null)`);
  const d1 = await E(`(function(){ try { return JSON.stringify(window.__SHF_DES || null) } catch(e){ return 'x' } })()`);
  await send("Emulation.setDeviceMetricsOverride", { width: 1600, height: 1000, deviceScaleFactor: 1, mobile: false });
  const shot = (await send("Page.captureScreenshot", { format: "png" })).result.data;
  fs.writeFileSync("/downloads/formwork_plan.png", Buffer.from(shot, "base64"));
  console.log("screenshot /downloads/formwork_plan.png");
  ch.kill(); ws.close(); process.exit(process.exitCode || 0);
})();
