// Survey points import: the module parses, the app confirms, then the points enter the drawing as POINT
// entities. The axes-swapped warning must appear BEFORE anything is committed, and rejected rows are shown.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profsv_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  const pre = "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);

  ok("the survey modules are in the page", (await E("typeof OSA_POINTS === 'object' && typeof OSA_TIN === 'object'")) === true);

  const csv = "P,E,N,Z\n1,500000.000,3300000.000,12.5\n2,500010.000,3300000.000,13.1\n3,500010.000,3300010.000,13.4\n4,500000.000,3300010.000,12.9\nBAD,abc,1,2\n";
  /* RC166: the import now asks for the axis order in a panel instead of confirm(); the test answers it the
     same way a surveyor would: read the summary out of #spax, then press the keep or the cancel button. */
  const run = async (text, accept) => await E("(async()=>{ try { const f=new File([" + JSON.stringify(text) + "],'pts.csv',{type:'text/csv'}); const before=doc.ents.length; openPicked(f); await new Promise(r=>setTimeout(r,600)); const pre=document.querySelector('#spax pre'); window.__msg=pre?pre.textContent:''; const b=document.getElementById(" + JSON.stringify(accept ? 'spax_keep' : 'spax_cx') + "); if(b) b.click(); await new Promise(r=>setTimeout(r,400)); return JSON.stringify({added:doc.ents.length-before, msg:window.__msg||'', points:doc.ents.filter(e=>e.t==='POINT').length}); } catch(e){ return JSON.stringify({thrown:String(e && e.stack || e)}); } })()");

  let raw0 = await run(csv, true); if (String(raw0).startsWith("EXC")) { console.log("RAW:", String(raw0).slice(0,600)); process.exit(1); } let r = JSON.parse(raw0);
  ok("a clean file adds one POINT per accepted row (" + r.added + " added, " + r.points + " points)", r.added === 4 && r.points === 4);
  ok("the confirmation reports the rejected row with its line number", /(سطر|line) 6/.test(String(r.msg)) && /(مرفوض|rejected)/.test(String(r.msg)));

  await E("(()=>{doc.ents.length=0;doc._v=(doc._v||0)+1;return 1})()");
  r = JSON.parse(await run(csv, false));
  ok("declining the confirmation adds nothing (" + r.added + " added)", r.added === 0);

  const transposed = "ID,E,N,Z\n1,500000.0,3300000.0,12.5\n2,500000.2,3300100.0,13.1\n3,500000.4,3300200.0,13.4\n";
  await E("(()=>{doc.ents.length=0;doc._v=(doc._v||0)+1;return 1})()");
  r = JSON.parse(await run(transposed, true));
  ok("a file whose axes are nearly constant on one side is warned about", /متبادل/.test(r.msg));

  const e = await E("(()=>{ const p=doc.ents.find(x=>x.t==='POINT'); if(!p) return null; const d=CAD.toDXF(APP.doc,{allowLoss:true}); const back=CAD.loadDXF(d); return JSON.stringify({has:p?1:0, dxfHasPoint:(d.split(String.fromCharCode(10)+'POINT'+String.fromCharCode(10)).length-1), backPoints:back.ents.filter(x=>x.t==='POINT').length}); })()");
  const o = JSON.parse(e || "null");
  ok("points survive a DXF save and reload (" + (o && o.backPoints) + " back)", o && o.dxfHasPoint > 0 && o.backPoints === o.dxfHasPoint);

  ok("no page errors", errs.length === 0);
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
