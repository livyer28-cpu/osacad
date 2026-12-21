// Audit: what does the user see when a file fails to open? Feeds openPicked a few bad/empty/unknown files and reads the
// message bar afterwards. A silent failure here is worse than an empty canvas.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 37200 + (process.pid % 200);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profop_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").split("\n")[0]; return r.result ? r.result.value : undefined; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file:///tmp/osacad-new/cad/cad.html" }); await sleep(2800);

  const feed = async (name, bytes, label) => {
    await E("(function(){ try{doc.ents.length=0;doc._v=(doc._v||0)+1;draw();}catch(e){} say(''); return 1})()");
    const r = await E(`(function(){ const u=new Uint8Array(${JSON.stringify(bytes)}); const f=new File([u], ${JSON.stringify(name)}); try{ openPicked(f); return 'called' }catch(e){ return 'THREW '+e.message } })()`);
    await sleep(700);
    const out = JSON.parse(await E("JSON.stringify({msg:(document.getElementById('msg').textContent||'').trim().slice(0,140),ents:doc.ents.length})"));
    console.log(label.padEnd(30), JSON.stringify({ call: r, msg: out.msg, ents: out.ents }));
  };

  // 1) empty file
  await feed("empty.dxf", [], "empty file (0 bytes)");
  // 2) garbage bytes with a dxf name
  await feed("junk.dxf", [0x00, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06, 0x07, 0x08, 0x09], "garbage named .dxf");
  // 3) a DXF with a valid header and no entities
  const emptyDxf = "0\nSECTION\n2\nENTITIES\n0\nENDSEC\n0\nEOF\n";
  await feed("noents.dxf", Array.from(Buffer.from(emptyDxf, "utf8")), "valid DXF, no entities");
  // 4) an unknown extension with text in it
  await feed("notes.wxyz", Array.from(Buffer.from("hello this is not a drawing at all\n", "utf8")), "unknown extension");
  // 5) a truncated osacad (zip magic, nothing else)
  await feed("broken.osacad", [0x50, 0x4b, 0x03, 0x04], "broken .osacad");
  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
