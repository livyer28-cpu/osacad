// diagnostic: why does a two-finger pinch fall out of the band path? Log the scene-cache state per draw.
const { spawn } = require("child_process");
const fs = require("fs");
const zlib = require("zlib");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 26600 + (process.pid % 200);
function readZip(file) {
  const b = fs.readFileSync(file), out = {};
  let eo = -1;
  for (let i = b.length - 22; i >= 0 && i > b.length - 70000; i--) if (b.readUInt32LE(i) === 0x06054b50) { eo = i; break; }
  const n = b.readUInt16LE(eo + 10); let p = b.readUInt32LE(eo + 16);
  for (let k = 0; k < n; k++) {
    const method = b.readUInt16LE(p + 10), csize = b.readUInt32LE(p + 20), nl = b.readUInt16LE(p + 28), el = b.readUInt16LE(p + 30), cl = b.readUInt16LE(p + 32), off = b.readUInt32LE(p + 42);
    const name = b.slice(p + 46, p + 46 + nl).toString("utf8");
    const lnl = b.readUInt16LE(off + 26), lel = b.readUInt16LE(off + 28);
    const data = b.slice(off + 30 + lnl + lel, off + 30 + lnl + lel + csize);
    out[name] = method === 0 ? data : zlib.inflateRawSync(data);
    p += 46 + nl + el + cl;
  }
  return out;
}
(async () => {
  const src = process.argv[2] || "/downloads/Basement_-_Plumbing_Shopdrawing_-_كل_الشغل-1-4581b625.osacad";
  const st = JSON.parse(readZip(src)["drawing.json"].toString("utf8"));
  fs.writeFileSync("/tmp/osa_real_fixture.js", "window.__ST=" + JSON.stringify(st) + ";");
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--allow-file-access-from-files", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profdiag_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || ""); return r.result ? r.result.value : undefined; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Emulation.setCPUThrottlingRate", { rate: 6 });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(3000);
  console.log(await E(`new Promise(res=>{ const s=document.createElement('script'); s.src='file:///tmp/osa_real_fixture.js';
    s.onload=()=>{ osaLoadState(window.__ST,'real'); fit(1); draw(true); res('loaded '+doc.ents.length); }; s.onerror=()=>res('SCRIPT ERR'); document.head.appendChild(s); })`));
  console.log(await E(`(function(){
    window.__L = [];
    const od = draw; window.draw = function(f){ const c=_sceneCache;
      const pre = { force:c.force, valid:c.valid, cs:+c.s.toFixed(4), vs:+view.s.toFixed(4), cox:+c.ox.toFixed(1), vox:+view.ox.toFixed(1), sameEnts:c.ents===doc.ents, v:c.v, dv:(doc._v||0) };
      const t0=performance.now(); const r=od(f); const dt=+(performance.now()-t0).toFixed(1);
      window.__L.push(Object.assign(pre,{dt:dt, stat:JSON.stringify(drawStat), forceAfter:_sceneCache.force, validAfter:_sceneCache.valid}));
      return r; }; return "ok"; })()`));
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 150, y: 500, id: 1 }, { x: 250, y: 500, id: 2 }] });
  for (let i = 0; i < 6; i++) { await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 150 - i * 2, y: 500, id: 1 }, { x: 250 + i * 2, y: 500, id: 2 }] }); await sleep(30); }
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(300);
  const L = await E("JSON.stringify(window.__L.slice(0,10))");
  for (const row of JSON.parse(L)) console.log(JSON.stringify(row));
  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
