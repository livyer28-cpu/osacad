// Urgent repro (his report: «حاولت احتار الجانبية» -> the app stopped, canvas blank, counters 0).
// Loads his drawing first (the menu only opens with a drawing), then opens and closes the side menu ten times through
// the paths he could have used, checking after every cycle that the drawing is still there and still painted.
// Usage: node probe_menu_crash2.js <page.html>
const { spawn } = require("child_process");
const fs = require("fs");
const zlib = require("zlib");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 34600 + (process.pid % 300);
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
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--allow-file-access-from-files", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profmc2_" + Date.now(), "about:blank"], { stdio: "ignore" });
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
  await sleep(400);
  await E(`window.__hash=function(){ try{ const u=cv.toDataURL(); let h=0xcbf29ce484222325n; const P=0x100000001b3n, M=(1n<<64n)-1n;
    for(let i=0;i<u.length;i++){ h=(h^BigInt(u.charCodeAt(i)))*P & M; } return u.length+':'+h.toString(16); }catch(e){ return 'ERR '+e.message } }; 1`);
  const snap = async () => JSON.parse(await E("JSON.stringify({ents:doc.ents.length,pop:getComputedStyle(document.getElementById('pop')).display,rshow:document.body.classList.contains('rshow'),hash:window.__hash()})"));
  const openMenu = async () => await E("(function(){const b=document.querySelector('[data-dk=\"more\"]'); if(b){b.click(); return 'button'} openMoreMenu(); return 'call'})()");
  const closeMenu = async () => await E("(function(){ if(document.body.classList.contains('popopen')) closePop(); document.body.classList.remove('rshow'); return 1 })()");

  console.log("== page:", page.split("/").pop());
  const a = await snap();
  console.log("start                ", JSON.stringify(a));

  // path 1: the top bar / dock button, ten times
  let opened = 0, lost = 0;
  for (let i = 0; i < 10; i++) {
    await openMenu(); await sleep(140);
    const mid = await snap();
    if (mid.pop === "block") opened++;
    await closeMenu(); await sleep(140);
    const end = await snap();
    if (end.ents !== a.ents || end.hash !== a.hash) { lost++; console.log("  cycle " + (i + 1) + " CHANGED", JSON.stringify(end)); }
  }
  console.log("button x10           ", JSON.stringify({ menuOpened: opened + "/10", changed: lost + "/10" }), JSON.stringify(await snap()));

  // path 2: the edge strip (0.31.252-254 open on pointerdown; 0.31.255 opens on a horizontal swipe)
  await E("(function(){const el=document.getElementById('rstrip'); if(!el) return 0; const r=el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:r.left+2,clientY:r.top+40,pointerType:'touch',pointerId:9})); return 1})()");
  await sleep(250);
  console.log("strip pointerdown    ", JSON.stringify(await snap()));
  await E("(function(){document.body.classList.remove('rshow');return 1})()"); await sleep(200);
  console.log("strip closed         ", JSON.stringify(await snap()));

  // path 3: select mode with the double-tap hint showing, then the menu
  await E("(function(){setTool('SELECT'); sel.clear(); draw(); return 1})()"); await sleep(150);
  await openMenu(); await sleep(200);
  const m3 = await snap();
  await closeMenu(); await sleep(200);
  const e3 = await snap();
  console.log("select mode          ", JSON.stringify({ opened: m3.pop, after: e3.ents === a.ents && e3.hash === a.hash ? "unchanged" : "CHANGED" }));

  console.log("errors:", errs.length ? errs.slice(0, 4).join(" | ") : "none");
  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
