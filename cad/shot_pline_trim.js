// screenshots of the shipped 0.31.250 page: a polyline trimmed (bulged side kept) and a closed outline opened.
const { spawn } = require("child_process"); const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 25100 + (process.pid % 300);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profshot_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || ""); return r.result ? r.result.value : undefined; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2800);
  const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/downloads/" + name, Buffer.from(r.result.data, "base64")); console.log("wrote /downloads/" + name); };

  // 1. a bulged polyline and the cutting line, before the trim
  console.log(await E("(function(){ doc.ents.length=0; doc.undoS=[]; doc.layers={'0':{color:7}}; doc.cur='0';" +
    " doc.add({t:'PLINE', pts:[[0,0],[10,0],[20,10]], closed:false, bul:[0.4,0], layer:'0'});" +
    " doc.add({t:'LINE', a:[15,-6], b:[15,16], layer:'0'});" +
    " fit(1); draw(); return JSON.stringify(doc.ents.map(e=>e.t)); })()"));
  await sleep(600); await shot("osacad-pline-trim-1-before.png");

  // 2. after the trim: the piece right of the cut is gone, the bulged side keeps its bulge
  console.log(await E("(function(){ const pl=doc.ents.find(e=>e.t==='PLINE'), ln=doc.ents.find(e=>e.t==='LINE');" +
    " doc.trim(pl.id,[18,9],[ln.id]); draw(); const a=doc.ents.find(e=>e.t==='PLINE');" +
    " return JSON.stringify({pts:a.pts,bul:a.bul}); })()"));
  await sleep(600); await shot("osacad-pline-trim-2-after.png");

  // 3. a closed outline and a cutting line that crosses it twice, before the trim (fresh page: the redraw cache in
  // 0.31.249 blits an unchanged view, so a second drawing is drawn on a page that has never drawn anything)
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2800);
  console.log(await E("(function(){ doc.ents.length=0; doc.undoS=[];" +
    " doc.add({t:'PLINE', pts:[[0,0],[20,0],[20,12],[0,12]], closed:true, layer:'0'});" +
    " doc.add({t:'LINE', a:[9,-4], b:[9,16], layer:'0'});" +
    " fit(1); draw(); return JSON.stringify(doc.ents.map(e=>e.t)); })()"));
  await sleep(600); await shot("osacad-pline-trim-3-closed-before.png");

  // 4. after: one open piece that runs past the start vertex
  console.log(await E("(function(){ const pl=doc.ents.find(e=>e.t==='PLINE'), ln=doc.ents.find(e=>e.t==='LINE');" +
    " doc.trim(pl.id,[4,0],[ln.id]); draw(); const a=doc.ents.find(e=>e.t==='PLINE');" +
    " return JSON.stringify({pts:a.pts,closed:a.closed}); })()"));
  await sleep(600); await shot("osacad-pline-trim-4-closed-after.png");

  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
