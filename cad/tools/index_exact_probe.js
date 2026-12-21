/* The exactness probe for the spatial index: on a real drawing, every entity the index returns must be exactly the
   set a brute-force scan over the same boxes returns. Run it on every build that touches flatCache, spatialIndex or
   spatialVisible. Exits 1 on any missing or extra entity, 0 when the index is exact.
   Usage: node index_exact_probe.js <page.html> [outprefix]   (needs acadts-bundle.js beside the page and his.dwg) */
const { spawn } = require("child_process"), fs = require("fs");
const PAGE = process.argv[2] || "ship375.html", OUT = process.argv[3] || "hp375";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 23100 + (process.pid % 100), HTTP = 9330 + (process.pid % 9);
(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(HTTP)], { cwd: "/tmp/hisrun", stdio: "ignore" });
  await sleep(700);
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-web-security", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/hpv_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(300); } }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || JSON.stringify(r.exceptionDetails)); if (!r.result) { console.log("RAW:" + JSON.stringify(r).slice(0,600)); return undefined; } return r.result.value; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  const b64 = fs.readFileSync(process.env.DWGFILE || "/tmp/hisrun/his.dwg").toString("base64");
  const pre = `window.__b64=${JSON.stringify(b64)};window.AndroidBridge={edition:()=>"full",deviceId:()=>"a1b2c3d4e5f60718",dwgNative:()=>"0",licRead:()=>localStorage.getItem("__lic")||"",licWrite:(j)=>{localStorage.setItem("__lic",j)},versionName:()=>"0.31.375",versionCode:()=>418};`
    + `localStorage.setItem('__lic',JSON.stringify({token:"X",at:Date.now(),ok:1,kind:"paid"}));localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'civil'}));localStorage.setItem('osacad_tour','1');localStorage.setItem('osacad_lang','ar');`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "http://127.0.0.1:" + HTTP + "/" + PAGE }); await sleep(3200);
  const shot = async (name) => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/hisrun/" + name + ".png", Buffer.from(r.result.data, "base64")); };
  const out = await E(`(async()=>{ try {
    const bin = atob(window.__b64); const u8 = new Uint8Array(bin.length); for (let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
    openPicked(new File([u8.buffer], "his.dwg", {type:"application/acad"}));
    for (let i=0;i<450;i++){ await new Promise(r=>setTimeout(r,100)); if (!dwgBusy && doc.ents.length) break; }
    await new Promise(r=>setTimeout(r,1500));
    for (const b of document.querySelectorAll("button")) { if (/^(إغلاق|لاحقاً|لاحقًا|تم)$/.test((b.textContent||"").trim())) { try { b.click(); } catch (e) { } } }
    await new Promise(r=>setTimeout(r,800));
    const res = {};
    res.ver = window.OSACAD_VER; res.ents = doc.ents.length; res.notCarried = (doc.loss||[]).length;
    const f = flatCache();
    res.flat = { n: f.n, ents: f.ents.length, box: f.box.length, has: f.has.length };
    const q = spatialIndex();
    res.index = { all: q.all, cell: +q.cell.toFixed(6), nx: q.nx, ny: q.ny, items: q.items ? q.items.length : 0, loose: q.loose ? q.loose.length : 0, cells: q.nx * q.ny };
    draw(); res.drawStatFit = { n: drawStat.n, cull: drawStat.cull, lod: drawStat.lod };
    /* every entity the old index would have returned must still be returned: compare against a brute-force scan */
    const vb = [view.ox, view.oy, view.s];
    const w0 = S2W([0, 0]), w1 = S2W([cv.width / (devicePixelRatio||1), cv.height / (devicePixelRatio||1)]);
    const X0 = Math.min(w0[0], w1[0]), X1 = Math.max(w0[0], w1[0]), Y0 = Math.min(w0[1], w1[1]), Y1 = Math.max(w0[1], w1[1]);
    const cnt = spatialVisible(X0, X1, Y0, Y1); const all = _visAll; const got = new Set();
    for (let i = 0; i < cnt; i++) got.add(all ? i : _visBuf[i]);
    let brute = 0, missing = 0, extra = 0;
    const fb = _fc.box, fh = _fc.has;
    for (let i = 0; i < _fc.n; i++) { const o = i*4, hb = fh[i], b0 = fb[o], b1 = fb[o+1], b2 = fb[o+2], b3 = fb[o+3];
      const hit = !hb || !(b2 < X0 || b0 > X1 || b3 < Y0 || b1 > Y1); if (hit) brute++;
      if (hit && !got.has(i)) missing++;
      if (!hit && got.has(i)) extra++; }
    res.vis = { returned: cnt, all, brute, missing, extra };
    res.viewFit = { ox: +view.ox.toFixed(2), oy: +view.oy.toFixed(2), s: +view.s.toFixed(6) };
    /* pick still works: hit at the centre of a few drawn entities */
    let picks = 0, pickErr = 0;
    for (let k = 0; k < 40; k++) { const i = Math.floor((k + 0.5) * _fc.n / 40), e = _fc.ents[i]; if (!e) continue;
      let p = null; if (e.t === "LINE") p = [(e.a[0]+e.b[0])/2, (e.a[1]+e.b[1])/2]; else if (e.t === "CIRCLE" || e.t === "ARC") p = [e.c[0]+e.r, e.c[1]]; else if (e.t === "TEXT") p = e.p; else if (e.pts && e.pts.length) p = e.pts[0];
      if (!p) continue; try { const h = hit(p, Math.max(view.s > 0 ? 6 / view.s : 1, 1e-6)); if (h) picks++; } catch (er) { pickErr++; } }
    res.pick = { tried: 40, found: picks, errors: pickErr };
    /* selection overlay pass (the loupe path) must not throw */
    try { drawLoupe(); res.loupe = "ok"; } catch (er) { res.loupe = "EXC:" + er.message; }
    /* drag frames */
    const rect = cv.getBoundingClientRect(); const cx = Math.round(rect.left + rect.width/2), cy = Math.round(rect.top + rect.height/2);
    const ev = (type, x, y, extra) => { const e = new PointerEvent(type, Object.assign({ clientX: x, clientY: y, bubbles: true, cancelable: true, pointerId: 1, isPrimary: true, pointerType: "touch", button: type === "pointerup" ? -1 : 0, buttons: type === "pointerup" ? 0 : 1 }, extra||{})); cv.dispatchEvent(e); };
    const fr = [];
    ev("pointerdown", cx, cy);
    for (let i = 0; i < 60; i++) { ev("pointermove", cx - i*3, cy - i*2); const t0 = performance.now(); await new Promise(r => requestAnimationFrame(r)); fr.push(performance.now() - t0); }
    ev("pointerup", cx - 180, cy - 120);
    const s = fr.slice().sort((a,b)=>a-b); const qq = p => s[Math.min(s.length-1, Math.round(p*(s.length-1)))];
    res.drag = { n: s.length, median: +qq(0.5).toFixed(1), p95: +qq(0.95).toFixed(1), max: +s[s.length-1].toFixed(1), over100: s.filter(x=>x>100).length };
    return JSON.stringify(res);
  } catch(e){ return 'ERR:'+e.message+' | '+(e.stack||'').slice(0,300); } })()`);
  console.log(String(out).slice(0, 4000));
  fs.writeFileSync("/tmp/hisrun/" + OUT + ".json", String(out));
  let bad = 1; try { const j = JSON.parse(String(out)); bad = (j.vis && j.vis.missing === 0 && j.vis.extra === 0) ? 0 : 1; console.log(bad ? "INDEX NOT EXACT" : "INDEX EXACT: " + j.vis.returned + " returned = " + j.vis.brute + " by brute force"); } catch (e) { console.log("INDEX NOT MEASURED"); }
  await shot(OUT + "-fit");
  await E(`(async()=>{ try { const r = cv.getBoundingClientRect(); for (let i=0;i<6;i++) cv.dispatchEvent(new WheelEvent("wheel",{deltaY:-120,clientX:Math.round(r.left+r.width/2),clientY:Math.round(r.top+r.height/2),bubbles:true,cancelable:true})); await new Promise(x=>setTimeout(x,500)); draw(); return 1; } catch(e){ return 'ERR:'+e.message; } })()`);
  await sleep(400); await shot(OUT + "-zoom");
  try { ws.close(); } catch (e) { } try { ch.kill(); } catch (e) { } try { srv.kill(); } catch (e) { }
  process.exit(bad);
})();
