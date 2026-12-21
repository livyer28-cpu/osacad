// The symptom in his screenshot is «عناصر: 0» on an empty canvas. That counter is the drawing's own entity count, so the
// question is whether the app comes back with its drawing after a restart. This test loads his drawing, lets the app
// autosave it, reloads the page the way launching the app does, and checks what comes back.
// Usage: node probe_restore.js <page.html>
const { spawn } = require("child_process");
const fs = require("fs");
const zlib = require("zlib");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 35100 + (process.pid % 300);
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
  const page = process.argv[2];
  const st = JSON.parse(readZip("/downloads/Basement_-_Plumbing_Shopdrawing_-_كل_الشغل-1-4581b625.osacad")["drawing.json"].toString("utf8"));
  fs.writeFileSync("/tmp/osa_real_fixture.js", "window.__ST=" + JSON.stringify(st) + ";");
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--allow-file-access-from-files", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profrs_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") { const e = d.params.exceptionDetails; errs.push(((e.exception && e.exception.description) || e.text || "").split("\n")[0]); } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").split("\n")[0]; return r.result ? r.result.value : undefined; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + page }); await sleep(2800);
  await E(`new Promise(res=>{ const s=document.createElement('script'); s.src='file:///tmp/osa_real_fixture.js';
    s.onload=()=>{ osaLoadState(window.__ST,'real'); fit(1); draw(true); res(1); }; s.onerror=()=>res(0); document.head.appendChild(s); })`);
  await sleep(500);
  console.log("loaded           ents=" + await E("doc.ents.length"));
  const keys = await E("JSON.stringify(Object.keys(localStorage).filter(k=>/osacad|auto/i.test(k)).map(k=>[k,(localStorage.getItem(k)||'').length]))");
  console.log("storage before   " + keys);
  await E("(function(){ try{autosaveNow();}catch(e){} return 1 })()");
  await sleep(800);
  console.log("storage after    " + await E("JSON.stringify(Object.keys(localStorage).filter(k=>/osacad|auto/i.test(k)).map(k=>[k,(localStorage.getItem(k)||'').length]))"));

  // reload the page the way launching the app does
  await send("Page.reload", { ignoreCache: false }); await sleep(3500);
  console.log("after reload     ents=" + await E("doc.ents.length") + "  hash=" + await E("(function(){try{const u=cv.toDataURL();let h=0xcbf29ce484222325n;const P=0x100000001b3n,M=(1n<<64n)-1n;for(let i=0;i<u.length;i++){h=(h^BigInt(u.charCodeAt(i)))*P&M;}return u.length+':'+h.toString(16)}catch(e){return 'ERR'}})()"));
  console.log("errors:", errs.length ? errs.slice(0, 4).join(" | ") : "none");
  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
