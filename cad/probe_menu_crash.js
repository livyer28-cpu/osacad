// Urgent repro: does opening the side menu leave the canvas blank or empty the drawing?
// Runs the same set of paths against whatever page it is given, so 0.31.252 / .253 / .254 / .255 can be compared.
// Usage: node probe_menu_crash.js <path-to-cad.html>
const { spawn } = require("child_process");
const fs = require("fs");
const zlib = require("zlib");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 33600 + (process.pid % 300);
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
  const page = process.argv[2] || (__dirname + "/cad.html");
  const src = "/downloads/Basement_-_Plumbing_Shopdrawing_-_كل_الشغل-1-4581b625.osacad";
  const st = JSON.parse(readZip(src)["drawing.json"].toString("utf8"));
  fs.writeFileSync("/tmp/osa_real_fixture.js", "window.__ST=" + JSON.stringify(st) + ";");
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--allow-file-access-from-files", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profmc_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; let errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") { const e = d.params.exceptionDetails; errs.push(((e.exception && e.exception.description) || e.text || "").split("\n")[0]); } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").split("\n")[0]; return r.result ? r.result.value : undefined; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + page }); await sleep(2800);
  await E(`window.__hash=function(){ try{ const u=cv.toDataURL(); let h=0xcbf29ce484222325n; const P=0x100000001b3n, M=(1n<<64n)-1n;
    for(let i=0;i<u.length;i++){ h=(h^BigInt(u.charCodeAt(i)))*P & M; } return u.length+':'+h.toString(16); }catch(e){ return 'ERR '+e.message } }; 1`);
  const st8 = async () => await E("JSON.stringify({ents:doc.ents.length,sel:sel.size,rshow:document.body.classList.contains('rshow'),pop:getComputedStyle(document.getElementById('pop')).display,rect:(function(){const r=cv.getBoundingClientRect();return [Math.round(r.width),Math.round(r.height)]})(),cw:cv.width,ch:cv.height,n:(typeof drawStat!=='undefined'?drawStat.n:-1)})");
  const line = (tag, hash, s) => console.log(tag.padEnd(34), hash, s);

  console.log("== page:", page);
  // A) empty app, open the menu from the top bar button, close it
  let h0 = await E("__hash()"); let s = await st8();
  line("A0 empty, before", h0, s);
  await E("(function(){openMoreMenu();return 1})()"); await sleep(400);
  line("A1 menu open (button)", await E("__hash()"), await st8());
  await E("(function(){closePop();return 1})()"); await sleep(400);
  line("A2 after close", await E("__hash()"), await st8());
  await E("(function(){draw();return 1})()"); await sleep(200);
  line("A3 after an explicit draw", await E("__hash()"), await st8());

  // B) his drawing loaded, menu open/close
  await E(`new Promise(res=>{ const s=document.createElement('script'); s.src='file:///tmp/osa_real_fixture.js';
    s.onload=()=>{ osaLoadState(window.__ST,'real'); fit(1); draw(true); res(1); }; s.onerror=()=>res(0); document.head.appendChild(s); })`);
  await sleep(400);
  const hb = await E("__hash()");
  line("B0 drawing loaded", hb, await st8());
  for (let i = 1; i <= 3; i++) {
    await E("(function(){openMoreMenu();return 1})()"); await sleep(250);
    await E("(function(){closePop();return 1})()"); await sleep(250);
  }
  const ha = await E("__hash()");
  line("B1 after 3x open/close", ha, await st8());
  console.log("   drawing still on the canvas:", hb === ha ? "YES (same hash)" : "NO  before=" + hb + " after=" + ha);

  // C) select mode, the double-tap hint, menu open/close
  await E("(function(){setTool('SELECT');sel.clear();draw();return 1})()"); await sleep(150);
  const hc = await E("__hash()");
  await E("(function(){openMoreMenu();return 1})()"); await sleep(250);
  await E("(function(){closePop();return 1})()"); await sleep(250);
  line("C1 select mode after open/close", await E("__hash()"), await st8());
  console.log("   unchanged:", hc === (await E("__hash()")) ? "YES" : "NO");

  // D) the edge strip (0.31.252-254 behaviour: pointerdown on #rstrip)
  await E("(function(){const el=document.getElementById('rstrip'); if(!el) return 'no strip'; const r=el.getBoundingClientRect(); el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,clientX:r.left+2,clientY:r.top+40,pointerType:'touch',pointerId:7})); return 1})()");
  await sleep(300);
  line("D1 after strip pointerdown", await E("__hash()"), await st8());
  await E("(function(){document.body.classList.remove('rshow');return 1})()"); await sleep(250);
  line("D2 strip closed", await E("__hash()"), await st8());

  // E) 10 open/close cycles, then compare with the start
  for (let i = 0; i < 10; i++) { await E("(function(){openMoreMenu();closePop();return 1})()"); await sleep(60); }
  await sleep(400);
  line("E1 after 10 fast open/close", await E("__hash()"), await st8());

  console.log("page errors:", errs.length ? errs.slice(0, 5).join(" | ") : "none");
  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
