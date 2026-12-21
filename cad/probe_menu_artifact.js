// Does opening and closing the side menu leave anything behind on the canvas? Hash the canvas before, with the menu
// open, and after closing it, on his own drawing; also save the two screenshots so the difference can be looked at.
const { spawn } = require("child_process");
const fs = require("fs");
const zlib = require("zlib");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 27000 + (process.pid % 200);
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
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--allow-file-access-from-files", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profmenu_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || ""); return r.result ? r.result.value : undefined; };
  const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/downloads/" + name, Buffer.from(r.result.data, "base64")); return name; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(3000);
  console.log(await E(`new Promise(res=>{ const s=document.createElement('script'); s.src='file:///tmp/osa_real_fixture.js';
    s.onload=()=>{ osaLoadState(window.__ST,'real'); fit(1); draw(true); res('loaded '+doc.ents.length); }; s.onerror=()=>res('SCRIPT ERR'); document.head.appendChild(s); })`));
  await E(`window.__hash=function(){ const u=cv.toDataURL(); let h=0xcbf29ce484222325n; const P=0x100000001b3n, M=(1n<<64n)-1n;
    for(let i=0;i<u.length;i++){ h=(h^BigInt(u.charCodeAt(i)))*P & M; } return u.length+':'+h.toString(16); }; 1`);
  await E(`window.__d=[]; const od=draw; window.draw=function(f){ window.__d.push(1); return od(f); }; window.__dReset=function(){ window.__d=[]; }; 1`);

  console.log("hash before        ", await E("__hash()"));
  await shot("osacad-menu-1-before.png");
  await E("__dReset();1");
  await E("openMoreMenu();1");
  await sleep(500);
  console.log("draws while opening", await E("window.__d.length"));
  console.log("hash menu open     ", await E("__hash()"));
  await shot("osacad-menu-2-open.png");
  await E("__dReset();1");
  await E("closePop();1");
  await sleep(500);
  console.log("draws while closing", await E("window.__d.length"));
  console.log("hash after close   ", await E("__hash()"));
  console.log("dirtyUnderMenu     ", await E("String(window._dirtyUnderMenu)"));
  await shot("osacad-menu-3-after.png");
  console.log("canvas size        ", await E("JSON.stringify({w:cv.width,h:cv.height,cw:cv.getBoundingClientRect().width})"));
  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
