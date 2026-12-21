// What does a user see when the app opens with no drawing at all? Screenshot the first thing on screen, list every
// visible overlay, and read the message bar, on an empty start and after clearing a loaded drawing.
const { spawn } = require("child_process");
const fs = require("fs");
const zlib = require("zlib");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 36800 + (process.pid % 200);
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
  const st = JSON.parse(readZip("/downloads/Basement_-_Plumbing_Shopdrawing_-_كل_الشغل-1-4581b625.osacad")["drawing.json"].toString("utf8"));
  fs.writeFileSync("/tmp/osa_real_fixture.js", "window.__ST=" + JSON.stringify(st) + ";");
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--allow-file-access-from-files", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profemp_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").split("\n")[0]; return r.result ? r.result.value : undefined; };
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/downloads/" + n, Buffer.from(r.result.data, "base64")); };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file:///tmp/osacad-new/cad/cad.html" }); await sleep(3000);

  const look = async tag => {
    const s = await E(`(function(){
      const vis = el => { if(!el) return false; const c=getComputedStyle(el); const r=el.getBoundingClientRect(); return c.display!=='none' && c.visibility!=='hidden' && r.width>4 && r.height>4; };
      const overlays = [...document.querySelectorAll('body > div, body > section, #cvwrap > div')].filter(vis).map(e => (e.id||e.className||e.tagName).toString().slice(0,28));
      const msgEl = document.getElementById('msg'), stat = document.getElementById('stat');
      return JSON.stringify({ents:doc.ents.length, msg:(msgEl?msgEl.textContent:'').trim().slice(0,120), stat:(stat?stat.textContent:'').trim().slice(0,120), overlays:overlays});
    })()`);
    console.log(tag.padEnd(26), s);
    return s;
  };
  await look("fresh app, no drawing");
  await shot("osacad-empty-1-fresh.png");
  await E(`new Promise(res=>{ const s=document.createElement('script'); s.src='file:///tmp/osa_real_fixture.js';
    s.onload=()=>{ osaLoadState(window.__ST,'real'); fit(1); draw(true); res(1); }; s.onerror=()=>res(0); document.head.appendChild(s); })`);
  await sleep(400);
  await look("with his drawing");
  // clear the drawing the way a user could (new drawing)
  const cleared = await E("(function(){ try{ if(typeof newDrawing==='function'){newDrawing(); return 'newDrawing';} }catch(e){} try{ doc.ents.length=0; doc._v=(doc._v||0)+1; fit(1); draw(true); return 'manual'; }catch(e){ return 'none' } })()");
  await sleep(400);
  await look("after clearing (" + cleared + ")");
  await shot("osacad-empty-2-cleared.png");
  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
