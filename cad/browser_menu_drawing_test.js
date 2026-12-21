// The parent's requirement: prove the side menu really opens, ten times, and that the drawing and the canvas survive it.
// Every cycle verifies BOTH the open (the #wiz sheet with data-ver="moresheet" must be visible) and the drawing
// (entity count and canvas hash). A cycle where the menu did not open is reported as "not opened", never as a pass.
// Usage: node browser_menu_drawing_test.js
const { spawn } = require("child_process");
const fs = require("fs");
const zlib = require("zlib");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 37800 + (process.pid % 300);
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
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--allow-file-access-from-files", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profmd_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") { const e = d.params.exceptionDetails; errs.push(((e.exception && e.exception.description) || e.text || "").split("\n")[0]); } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").split("\n")[0]; return r.result ? r.result.value : undefined; };
  let fails = 0; const ok = (n, c, d) => { console.log((c ? "PASS " : "FAIL ") + n + (d ? " :: " + d : "")); if (!c) fails++; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2800);

  await E(`new Promise(res=>{ const s=document.createElement('script'); s.src='file:///tmp/osa_real_fixture.js';
    s.onload=()=>{ osaLoadState(window.__ST,'real'); fit(1); draw(true); res(1); }; s.onerror=()=>res(0); document.head.appendChild(s); })`);
  await sleep(500);
  await E(`window.__hash=function(){ try{ const u=cv.toDataURL(); let h=0xcbf29ce484222325n; const P=0x100000001b3n, M=(1n<<64n)-1n;
    for(let i=0;i<u.length;i++){ h=(h^BigInt(u.charCodeAt(i)))*P & M; } return u.length+':'+h.toString(16); }catch(e){ return 'ERR '+e.message } };
    window.__sheet=function(){ const el=document.querySelector('#wiz[data-ver="moresheet"]'); if(!el) return 'absent';
      const c=getComputedStyle(el), r=el.getBoundingClientRect(); return (c.display!=='none'&&c.visibility!=='hidden'&&r.height>100&&r.width>100)?'open':'hidden'; };
    window.__closeSheet=function(){ const el=document.querySelector('#wiz[data-ver="moresheet"]'); if(!el) return 'absent';
      const bs=[...el.querySelectorAll('button')]; const c=bs.find(b=>/إغلاق|Close|Fermer/.test(b.textContent||'')); if(!c) return 'no-close';
      c.click(); return 'clicked'; }; 1`);

  const snap = async () => JSON.parse(await E("JSON.stringify({ents:doc.ents.length,hash:window.__hash(),sheet:window.__sheet(),norail:document.body.classList.contains('norail'),rshow:document.body.classList.contains('rshow')})"));
  const base = await snap();
  ok("his drawing is loaded before the menu is touched", base.ents === 8255, JSON.stringify({ ents: base.ents }));
  const H = base.hash;

  const tev = (type, touches, changed) => E("(()=>{const cv=document.getElementById('cv');const r=cv.getBoundingClientRect();" +
    "const mk=(p,i)=>new Touch({identifier:i,target:cv,clientX:r.left+p[0],clientY:r.top+p[1],pageX:r.left+p[0],pageY:r.top+p[1],radiusX:6,radiusY:6,force:1});" +
    "const tl=" + JSON.stringify(touches) + ".map(mk), cl=" + JSON.stringify(changed || touches) + ".map(mk);" +
    "cv.dispatchEvent(new TouchEvent('" + type + "',{touches:tl,targetTouches:tl,changedTouches:cl,bubbles:true,cancelable:true}));return 1})()");

  // ---- 10 cycles through the menu button / the open call
  let opened = 0, lost = 0;
  for (let i = 1; i <= 10; i++) {
    const how = await E("(function(){ const b=document.querySelector('[data-dk=\"more\"]')||document.getElementById('menubtn'); if(b){b.click(); return 'button'} try{openMoreMenu();return 'call'}catch(e){return 'EXC '+e.message} })()");
    await sleep(700);
    const mid = await snap();
    if (mid.sheet === "open") opened++;
    const closed = await E("window.__closeSheet()");
    await sleep(400);
    const end = await snap();
    const good = end.ents === base.ents && end.hash === H && end.sheet !== "open";
    if (!good) { lost++; console.log("  cycle " + i + " PROBLEM " + JSON.stringify({ how, mid: mid.sheet, closed, end })); }
    if (i <= 3 || !good) console.log("  cycle " + i + " :: opened=" + mid.sheet + " close=" + closed + " ents=" + end.ents + " hash=" + (end.hash === H ? "same" : "CHANGED"));
  }
  ok("the menu really opened in every cycle (verified, not assumed)", opened === 10, opened + "/10 opened");
  ok("the drawing and the canvas survived all 10 cycles", lost === 0, lost + "/10 changed");

  // ---- 10 cycles through the 15% edge swipe
  const zone = await E("railZoneWidth()");
  const left = await E("document.body.classList.contains('sr-l')");
  const w = await E("innerWidth");
  const x = left ? Math.round(w * 0.06) : Math.round(w * 0.94);
  const inward = left ? 1 : -1;
  let swOpened = 0, swLost = 0;
  for (let i = 1; i <= 10; i++) {
    await tev("touchstart", [[x, 500]]);
    for (let k = 1; k <= 4; k++) { await tev("touchmove", [[x + inward * 15 * k, 500]]); await sleep(30); }
    await tev("touchend", [], [[x + inward * 60, 500]]);
    await sleep(250);
    const mid = await snap();
    if (mid.rshow) swOpened++;
    await E("(function(){document.body.classList.remove('rshow');return 1})()");
    await sleep(200);
    const end = await snap();
    if (end.ents !== base.ents || end.hash !== H) { swLost++; console.log("  swipe cycle " + i + " PROBLEM " + JSON.stringify(end)); }
  }
  ok("the rail opened by the edge swipe in every cycle", swOpened === 10, swOpened + "/10 (zone=" + zone + "px of " + w + ")");
  ok("the drawing and the canvas survived all 10 edge swipes", swLost === 0, swLost + "/10 changed");

  // a command in progress owns the gesture: the rail must not open while a tool is collecting points
  await E("(function(){setTool('LINE'); return 1})()"); await sleep(120);
  await tev("touchstart", [[Math.round(w * 0.5), 400]]); await sleep(60); await tev("touchend", [], [[Math.round(w * 0.5), 400]]); await sleep(200);
  const pts0 = await E("pts.length");
  await tev("touchstart", [[x, 500]]);
  for (let k = 1; k <= 4; k++) { await tev("touchmove", [[x + inward * 15 * k, 500]]); await sleep(30); }
  await tev("touchend", [], [[x + inward * 60, 500]]);
  await sleep(250);
  const midCmd = await snap();
  ok("a swipe from the strip while a command is running does not open the rail", midCmd.rshow === false, JSON.stringify({ pts: pts0, rshow: midCmd.rshow, ents: midCmd.ents }));
  await E("(function(){try{setTool('SELECT');}catch(e){} return 1})()");

  ok("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  console.log(fails ? "FAILED " + fails : "ALL OK");
  ch.kill(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
