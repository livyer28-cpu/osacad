// 0.31.253: the same frame measurement, but on Osama's own saved drawing instead of a synthetic one.
// Reads a .osacad file (zip with manifest.json + drawing.json), feeds drawing.json to the page's own loader
// (osaLoadState), then measures the same interactions with the same instrumentation as probe_perf_phases.js.
// Usage: node probe_perf_real.js [/downloads/<file>.osacad]
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 26400 + (process.pid % 200);

// minimal zip reader: stored or deflated entries, which is all CAD.zipStore/zipRead writes
function readZip(file) {
  const b = fs.readFileSync(file), out = {};
  let eo = -1;
  for (let i = b.length - 22; i >= 0 && i > b.length - 70000; i--) if (b.readUInt32LE(i) === 0x06054b50) { eo = i; break; }
  if (eo < 0) throw new Error("no end of central directory");
  const n = b.readUInt16LE(eo + 10); let p = b.readUInt32LE(eo + 16);
  for (let k = 0; k < n; k++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error("bad central header");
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
  const z = readZip(src);
  const st = JSON.parse(z["drawing.json"].toString("utf8"));
  const fixturePath = "/tmp/osa_real_fixture.js";
  fs.writeFileSync(fixturePath, "window.__ST=" + JSON.stringify(st) + ";");
  console.log("fixture: " + path.basename(src) + " ents=" + st.e.length + " layers=" + Object.keys(st.l).length + " js=" + fs.statSync(fixturePath).size);

  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--allow-file-access-from-files", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profreal_" + Date.now(), "about:blank"], { stdio: "ignore" });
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

  // the page's own loader, so this is the same path his file takes when he opens it
  console.log(await E(`new Promise((res,rej)=>{ const s=document.createElement('script'); s.src='file:///tmp/osa_real_fixture.js';
    s.onload=()=>{ try{ osaLoadState(window.__ST,'real'); fit(1); draw(true); res('loaded ents='+doc.ents.length+' layers='+Object.keys(doc.layers).length); }catch(e){ res('LOADERR '+e.message); } };
    s.onerror=()=>res('SCRIPT ERR'); document.head.appendChild(s); })`));

  console.log(await E(`(function(){
    window.__P = null; const Z = () => { window.__P = { draw:0, ms:[], clear:[0,0], img:[0,0], stroke:[0,0], fill:[0,0], text:[0,0], path:[0,0], bcr:[0,0], bands:0, full:0, same:0 }; };
    Z(); window.__reset = Z;
    const wrap = (obj, name, key) => { const o = obj[name].bind(obj); obj[name] = function(){ const t=performance.now(); const r=o.apply(obj, arguments); const P=window.__P; if(P){ P[key][0]++; P[key][1]+=performance.now()-t; } return r; }; };
    wrap(cx,'clearRect','clear'); wrap(cx,'drawImage','img'); wrap(cx,'stroke','stroke'); wrap(cx,'fill','fill'); wrap(cx,'fillText','text'); wrap(cx,'beginPath','path');
    const ob = cv.getBoundingClientRect.bind(cv); cv.getBoundingClientRect = function(){ const t=performance.now(); const r=ob(); const P=window.__P; if(P){ P.bcr[0]++; P.bcr[1]+=performance.now()-t; } return r; };
    const od = draw; window.draw = function(f){ const t0=performance.now(); const r=od(f); const P=window.__P;
      if(P){ P.draw++; P.ms.push(+(performance.now()-t0).toFixed(2));
        try{ if(drawStat.bands>0)P.bands++; else if(drawStat.n===0&&drawStat.cull===0)P.same++; else P.full++; }catch(e){} }
      return r; };
    return "instrumented"; })()`));

  const stats = () => `(function(){const P=window.__P;const s=P.ms.slice().sort((a,b)=>a-b);const md=s.length?s[Math.floor(s.length/2)]:0;
    return JSON.stringify({draw:P.draw, median:md, max:s.length?s[s.length-1]:0, total:+P.ms.reduce((a,b)=>a+b,0).toFixed(1),
      clear:P.clear[0]+'/'+P.clear[1].toFixed(1)+'ms', img:P.img[0]+'/'+P.img[1].toFixed(1)+'ms', stroke:P.stroke[0]+'/'+P.stroke[1].toFixed(1)+'ms',
      fillText:P.text[0]+'/'+P.text[1].toFixed(1)+'ms', getBCR:P.bcr[0]+'/'+P.bcr[1].toFixed(1)+'ms', branch:'same:'+P.same+' band:'+P.bands+' full:'+P.full});})()`;
  const step = async (name, js, waitMs) => { await E("__reset();1"); await E(js); await sleep(waitMs || 150); console.log(name.padEnd(26), await E(stats())); };

  await step("tap empty area", "tap([30,700]);1");
  await step("pan: 10 frames", `(function(){ for(let i=0;i<10;i++){ view.ox -= 6; draw(); } return 1; })()`);
  await step("zoom: 3 frames", `(function(){ for(let i=0;i<3;i++){ view.s *= 1.2; draw(); } return 1; })()`);
  await step("redraw, nothing changed", `(function(){ draw(); return 1; })()`);

  await E("__reset();1");
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 200, y: 500 }] });
  for (let i = 0; i < 24; i++) { await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 200 - i * 3, y: 500 - i * 2 }] }); await sleep(16); }
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(250);
  console.log("touch drag: 24 moves".padEnd(26), await E(stats()));

  // a pinch: two fingers, the gesture that also changes scale every frame
  await E("__reset();1");
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 150, y: 500, id: 1 }, { x: 250, y: 500, id: 2 }] });
  for (let i = 0; i < 15; i++) { await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 150 - i * 2, y: 500, id: 1 }, { x: 250 + i * 2, y: 500, id: 2 }] }); await sleep(16); }
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(250);
  console.log("pinch: 15 moves".padEnd(26), await E(stats()));

  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
