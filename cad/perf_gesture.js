// 0.31.254: does moving the post-gesture capture out of the finger-lift frame help, and does the picture stay the same?
// Runs one drag and one pinch on Osama's own saved drawing, reports every frame (so the finger-lift frame is visible),
// then hashes the canvas once everything has settled - the final picture must match the old code exactly.
const { spawn } = require("child_process");
const fs = require("fs");
const zlib = require("zlib");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 26800 + (process.pid % 200);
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
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--allow-file-access-from-files", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profgest_" + Date.now(), "about:blank"], { stdio: "ignore" });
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
    s.onload=()=>{ osaLoadState(window.__ST,'real'); fit(1); draw(true); res('loaded ents='+doc.ents.length); }; s.onerror=()=>res('SCRIPT ERR'); document.head.appendChild(s); })`));

  console.log(await E(`(function(){
    window.__F = [];
    window.__hash = function(){ const u=cv.toDataURL(); let h=0xcbf29ce484222325n; const P=0x100000001b3n, M=(1n<<64n)-1n;
      for(let i=0;i<u.length;i++){ h=(h^BigInt(u.charCodeAt(i)))*P & M; } return u.length+':'+h.toString(16); };
    window.__CAP = [];
    try { const oc = captureSceneCache; window.captureSceneCache = function(){ const t=performance.now(); const r=oc.apply(null,arguments); window.__CAP.push(+(performance.now()-t).toFixed(1)); return r; }; } catch(e) {}
    const od = draw; window.draw = function(f){ const t0=performance.now(); const r=od(f); window.__F.push(+(performance.now()-t0).toFixed(1)); return r; };
    window.__resetF = function(){ window.__F = []; };
    window.__UP = [];
    cv.addEventListener("pointerup", function(e){ window.__UP.push({n:P.size, prec:!!(g&&g.prec), box:!!(g&&g.box), moved:!!(g&&g.moved), t:+performance.now().toFixed(0)}); }, true);
    window.__stat = function(){ const a=window.__F.slice().sort((x,y)=>x-y); return JSON.stringify({frames:a.length, median:a.length?a[Math.floor(a.length/2)]:0, max:a.length?a[a.length-1]:0, total:+a.reduce((x,y)=>x+y,0).toFixed(1)}); };
    return "ok"; })()`));

  const hash0 = await E("__hash()");
  console.log("hash after load   ", hash0);

  // drag
  await E("__resetF();1");
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 200, y: 500 }] });
  for (let i = 0; i < 24; i++) { await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 200 - i * 3, y: 500 - i * 2 }] }); await sleep(16); }
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  console.log("drag: release frame", await E("JSON.stringify({last:window.__F[window.__F.length-1]||0, prev:window.__F[window.__F.length-2]||0})"));
  await sleep(700);
  console.log("drag: all frames   ", await E("__stat()"));
  console.log("drag: capture calls", await E("JSON.stringify(window.__CAP)"));
  const hashDrag = await E("__hash()");
  console.log("hash after drag   ", hashDrag);

  // pinch
  await E("__resetF();1");
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 150, y: 500, id: 1 }, { x: 250, y: 500, id: 2 }] });
  for (let i = 0; i < 15; i++) { await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 150 - i * 2, y: 500, id: 1 }, { x: 250 + i * 2, y: 500, id: 2 }] }); await sleep(16); }
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  console.log("pinch: release frame", await E("JSON.stringify({last:window.__F[window.__F.length-1]||0, prev:window.__F[window.__F.length-2]||0})"));
  await sleep(700);
  console.log("pinch: all frames  ", await E("__stat()"));
  console.log("pinch: capture calls", await E("JSON.stringify(window.__CAP)"));
  console.log("pinch: pointerups  ", await E("JSON.stringify(window.__UP)"));
  const hashPinch = await E("__hash()");
  console.log("hash after pinch  ", hashPinch);

  // a fixed view after a pinch, fully captured: the final picture check
  await E("(function(){ view.s=0.001; view.ox=200; view.oy=400; draw(true); return 1; })()");
  await sleep(400);
  console.log("hash fixed view   ", await E("__hash()"));

  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
