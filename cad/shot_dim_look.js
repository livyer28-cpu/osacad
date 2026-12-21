// screenshot of how a dimension is drawn today, from the page inside the shipped APK, for the golden question:
// are the arrow marks missing, or are they the tick style? One drawing, default style, nothing else.
const { spawn } = require("child_process"); const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 25600 + (process.pid % 300);
const SHOTDIR = process.env.SHOTDIR || "/downloads";
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profdim_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || ""); return r.result ? r.result.value : undefined; };
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(SHOTDIR + "/" + n, Buffer.from(r.result.data, "base64")); console.log("wrote " + SHOTDIR + "/" + n); };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);

  console.log(await E("(function(){ doc.ents.length=0; doc.undoS=[]; doc.layers={'0':{color:7}}; doc.cur='0';" +
    " doc.add({t:'LINE',a:[0,0],b:[100,0],layer:'0'});" +
    " doc.dimAligned([0,0],[100,0],20);" +
    " fit(1); draw();" +
    " const d=doc.ents.filter(e=>e.layer==='DIM'); return JSON.stringify(d.map(e=>e.t==='LINE'?['LINE',e.a,e.b]:['TEXT',e.p,e.h])); })()"));
  await sleep(700); await shot("osacad-dim-default.png");

  // the same dimension with the barbed arrow style the old golden was captured with, for comparison
  console.log(await E("(function(){ dsSet({arrow:'arrow'}); doc.ents.length=0; doc.undoS=[];" +
    " doc.add({t:'LINE',a:[0,0],b:[100,0],layer:'0'}); doc.dimAligned([0,0],[100,0],20); fit(1); draw();" +
    " const d=doc.ents.filter(e=>e.layer==='DIM'); return JSON.stringify(d.map(e=>e.t==='LINE'?['LINE',e.a,e.b]:['TEXT',e.p,e.h])); })()"));
  await sleep(700); await shot("osacad-dim-arrow-style.png");
  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
