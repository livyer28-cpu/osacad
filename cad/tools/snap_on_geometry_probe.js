/* On-geometry snap probe: 200 entities at a fixed stride from the flat cache, each asked at its own start, middle
   and end point. Every one of those positions is on the entity, so the engine must answer, and the answer must not
   move when the scan is refactored. Record a baseline, then check later pages against it.
   Usage: node snap_ongeom.js <page.html> record|check <baseline.json>     (exit 1 on any changed or lost answer)
   Needs acadts-bundle.js beside the page and his.dwg. */
const { spawn } = require("child_process"), fs = require("fs");
const PAGE = process.argv[2], MODE = process.argv[3] || "record", BASE = process.argv[4] || "/tmp/hisrun/snapgeom_base.json";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 24400 + (process.pid % 100), HTTP = 9740 + (process.pid % 9);
(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(HTTP)], { cwd: "/tmp/hisrun", stdio: "ignore" });
  await sleep(700);
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-web-security", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/sg_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(300); } }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "?"); return r.result ? r.result.value : undefined; };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  const b64 = fs.readFileSync("/tmp/hisrun/his.dwg").toString("base64");
  const pre = `window.__b64=${JSON.stringify(b64)};window.AndroidBridge={edition:()=>"full",deviceId:()=>"a1b2c3d4e5f60718",dwgNative:()=>"0",licRead:()=>localStorage.getItem("__lic")||"",licWrite:(j)=>{localStorage.setItem("__lic",j)},versionName:()=>"0.31.375",versionCode:()=>418};`
    + `localStorage.setItem('__lic',JSON.stringify({token:"X",at:Date.now(),ok:1,kind:"paid"}));localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'civil'}));localStorage.setItem('osacad_tour','1');localStorage.setItem('osacad_lang','ar');window.__zoom=+(new URLSearchParams(location.search).get('zoom')||1);window.__cost=+(new URLSearchParams(location.search).get('cost')||0);`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "http://127.0.0.1:" + HTTP + "/" + PAGE + "?cost=" + (process.env.COST||0) + "&zoom=" + (process.env.ZOOM||1) }); await sleep(3200);
  const out = await E(`(async()=>{ try {
    const bin = atob(window.__b64); const u8 = new Uint8Array(bin.length); for (let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
    openPicked(new File([u8.buffer], "his.dwg", {type:"application/acad"}));
    for (let i=0;i<450;i++){ await new Promise(r=>setTimeout(r,100)); if (!dwgBusy && doc.ents.length) break; }
    await new Promise(r=>setTimeout(r,2500));
    for (const b of document.querySelectorAll("button")) { if (/^(إغلاق|لاحقاً|لاحقًا|تم)$/.test((b.textContent||"").trim())) { try { b.click(); } catch (e) { } } }
    await new Promise(r=>setTimeout(r,2500));
    if (window.__zoom) { view.s *= window.__zoom; try { draw(true); } catch (e) { } }
    const fz = flatCache(), fe = fz.ents, fbx = fz.box, fhs = fz.has, N = 50;
    if (window.__cost) { const types0 = Array.from(snapTypes), bc0 = pickBc(), tt = 14 / view.s, res = {};
      for (const zoom of [1, 4]) { const sc = view.s * zoom, tolz = 14 / sc, t = [];
        for (let k = 0; k < 10; k++) { const i = Math.floor((k + 0.5) * fz.n / 10), e = fe[i]; if (!e) continue;
          const p = e.t === "LINE" ? e.a : (e.pts && e.pts.length ? e.pts[0] : (e.c ? [e.c[0]+e.r, e.c[1]] : [0,0]));
          const t0 = performance.now(); CAD.snapExt(doc, p, tolz, { types: types0, from: null, bc: bc0 }); t.push(performance.now() - t0); }
        t.sort((a,b)=>a-b); res['zoom' + zoom] = { tol: +tolz.toFixed(3), median: +t[Math.round((t.length-1)/2)].toFixed(1), max: +t[t.length-1].toFixed(1) }; }
      return JSON.stringify({ page: window.OSACAD_VER, cost: res }); }
    const tol = 14 / view.s, types = Array.from(snapTypes), bc = pickBc(), out = [];
    const pts = (e, i) => {
      if (e.t === "LINE") return [e.a, [(e.a[0]+e.b[0])/2, (e.a[1]+e.b[1])/2], e.b];
      if (e.t === "CIRCLE" || e.t === "ARC") { const a0 = e.t === "ARC" ? e.a0*Math.PI/180 : 0.0, a1 = e.t === "ARC" ? e.a1*Math.PI/180 : Math.PI;
        return [[e.c[0]+e.r*Math.cos(a0), e.c[1]+e.r*Math.sin(a0)], [e.c[0]+e.r*Math.cos((a0+a1)/2), e.c[1]+e.r*Math.sin((a0+a1)/2)], [e.c[0]+e.r*Math.cos(a1), e.c[1]+e.r*Math.sin(a1)]]; }
      if (e.t === "TEXT") return [e.p, [e.p[0]+e.h*0.3, e.p[1]], [e.p[0], e.p[1]+e.h]];
      if (e.pts && e.pts.length) return [e.pts[0], e.pts[Math.floor(e.pts.length/2)], e.pts[e.pts.length-1]];
      if (fhs[i]) { const o = i*4; return [[fbx[o], fbx[o+1]], [(fbx[o]+fbx[o+2])/2, (fbx[o+1]+fbx[o+3])/2], [fbx[o+2], fbx[o+3]]]; }
      return null; };
    for (let k = 0; k < N; k++) { const i = Math.floor((k + 0.5) * fz.n / N), e = fe[i]; if (!e) continue;
      const P = pts(e, i); if (!P) continue;
      for (let j = 0; j < 3; j++) { const p = P[j]; if (!p) continue;
        const s = CAD.snapExt(doc, p, tol, { types, from: null, bc });
        out.push({ e: i, t: e.t, j, p: [+p[0].toFixed(6), +p[1].toFixed(6)], k: s ? s.k : null, sp: s ? [+s.p[0].toFixed(6), +s.p[1].toFixed(6)] : null, id: s ? String(s.id) : null }); } }
    return JSON.stringify({ page: window.OSACAD_VER, zoom: window.__zoom, s: +view.s.toFixed(6), tol: +tol.toFixed(6), n: out.length, answered: out.filter(o=>o.k).length, out });
  } catch(e){ return 'ERR:'+e.message+' | '+(e.stack||'').slice(0,200); } })()`);
  if (String(out).startsWith("ERR") || String(out).startsWith("EXC")) { console.log(String(out)); process.exit(2); }
  const now = JSON.parse(out);
  let code = 0;
  if (MODE === "record") { fs.writeFileSync(BASE, JSON.stringify(now)); console.log("recorded " + now.n + " on-geometry positions, " + now.answered + " answered, tol " + now.tol); }
  else {
    const base = JSON.parse(fs.readFileSync(BASE, "utf8"));
    let moved = 0, lost = 0, idOnly = 0;
    for (let i = 0; i < Math.min(base.out.length, now.out.length); i++) {
      const a = base.out[i], b = now.out[i];
      if (a.k && !b.k) { lost++; if (lost <= 8) console.log("LOST at " + JSON.stringify(a.p) + " (entity " + a.t + ") was " + a.k + JSON.stringify(a.sp)); continue; }
      if (JSON.stringify(a.sp) !== JSON.stringify(b.sp) || a.k !== b.k) { moved++; if (moved <= 8) console.log("MOVED at " + JSON.stringify(a.p) + " base " + a.k + JSON.stringify(a.sp) + " now " + b.k + JSON.stringify(b.sp)); }
      else if (a.id !== b.id) idOnly++;
    }
    console.log("positions " + now.n + " (baseline " + base.n + "), answered " + now.answered + "/" + base.answered + ", moved " + moved + ", lost " + lost + ", same point different id " + idOnly);
    code = (moved || lost) ? 1 : 0;
  }
  try { ws.close(); } catch (e) { } try { ch.kill(); } catch (e) { } try { srv.kill(); } catch (e) { }
  process.exit(code);
})();
