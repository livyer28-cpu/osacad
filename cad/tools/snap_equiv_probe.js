/* Snap equivalence probe: the snap answers on a fixed grid of pointer positions over his file must not change when
   the snap scan is refactored. Record a baseline, then check any later page against it.
   Usage: node snap_equiv.js <page.html> record <baseline.json>
          node snap_equiv.js <page.html> check  <baseline.json>     (exit 1 on any changed answer)
   Needs acadts-bundle.js beside the page and his.dwg.
   The 240-position grid over the fit view is the default and is fast. GEOM=N adds N positions on the geometry itself
   (an on-entity point plus a fixed jitter); that family is slow because the snap tolerance is 50 world units on a dense
   drawing, so it needs its own tuning before it can gate a build. */
const { spawn } = require("child_process"), fs = require("fs");
const PAGE = process.argv[2], MODE = process.argv[3] || "record", BASE = process.argv[4] || "/tmp/hisrun/snap_base.json";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 24200 + (process.pid % 100), HTTP = 9700 + (process.pid % 9);
(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(HTTP)], { cwd: "/tmp/hisrun", stdio: "ignore" });
  await sleep(700);
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-web-security", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/sq_" + Date.now(), "about:blank"], { stdio: "ignore" });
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
    + `localStorage.setItem('__lic',JSON.stringify({token:"X",at:Date.now(),ok:1,kind:"paid"}));localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'civil'}));localStorage.setItem('osacad_tour','1');localStorage.setItem('osacad_lang','ar');window.__geom=+(new URLSearchParams(location.search).get('geom')||0);`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "http://127.0.0.1:" + HTTP + "/" + PAGE + "?geom=" + (process.env.GEOM||0) }); await sleep(3200);
  const out = await E(`(async()=>{ try {
    const bin = atob(window.__b64); const u8 = new Uint8Array(bin.length); for (let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
    openPicked(new File([u8.buffer], "his.dwg", {type:"application/acad"}));
    for (let i=0;i<450;i++){ await new Promise(r=>setTimeout(r,100)); if (!dwgBusy && doc.ents.length) break; }
    await new Promise(r=>setTimeout(r,2500));
    for (const b of document.querySelectorAll("button")) { if (/^(إغلاق|لاحقاً|لاحقًا|تم)$/.test((b.textContent||"").trim())) { try { b.click(); } catch (e) { } } }
    await new Promise(r=>setTimeout(r,2500));
    /* the grid is fixed by the fit view, not by the drawing, so the same positions are used on every build */
    const w0 = S2W([0,0]), w1 = S2W([cv.width/(devicePixelRatio||1), cv.height/(devicePixelRatio||1)]);
    const x0 = Math.min(w0[0],w1[0]), x1 = Math.max(w0[0],w1[0]), y0 = Math.min(w0[1],w1[1]), y1 = Math.max(w0[1],w1[1]);
    const tol = 14 / view.s, out = [];
    const types = Array.from(snapTypes);
    const ask = p => { const s = CAD.snapExt(doc, p, tol, { types, from: null, bc: pickBc() });
      out.push({ p: [+p[0].toFixed(6), +p[1].toFixed(6)], k: s ? s.k : null, sp: s ? [+s.p[0].toFixed(6), +s.p[1].toFixed(6)] : null, id: s ? String(s.id) : null, n: s ? s.n : 0 }); };
    for (let i = 0; i < 20; i++) for (let j = 0; j < 12; j++) ask([x0 + (x1-x0)*(i+0.5)/20, y0 + (y1-y0)*(j+0.5)/12]);
    /* the second family sits on the geometry itself, where a snap must answer: an on-entity point plus a fixed jitter,
       so a reuse bug in a buffer shows up as a wrong vertex rather than as no answer */
    const fz = flatCache(), fe = fz.ents, fbx = fz.box, fhs = fz.has;
    for (let k = 0; k < (window.__geom||0); k++) {
      const i = Math.floor((k + 0.5) * fz.n / (window.__geom||1)), e = fe[i]; if (!e) continue;
      let q = null;
      if (e.t === "LINE") q = [(e.a[0]+e.b[0])/2, (e.a[1]+e.b[1])/2];
      else if (e.t === "CIRCLE" || e.t === "ARC") q = [e.c[0]+e.r*Math.cos(0.7), e.c[1]+e.r*Math.sin(0.7)];
      else if (e.t === "TEXT") q = e.p;
      else if (e.pts && e.pts.length) q = e.pts[0];
      else if (fhs[i]) { const o = i*4; q = [(fbx[o]+fbx[o+2])/2, (fbx[o+1]+fbx[o+3])/2]; }
      if (!q) continue;
      const jx = ((k % 7) - 3) * tol * 0.05, jy = ((k % 5) - 2) * tol * 0.05;
      ask([q[0] + jx, q[1] + jy]);
    }
    return JSON.stringify({ page: window.OSACAD_VER, tol: +tol.toFixed(6), n: out.length, hits: out.filter(o=>o.k).length, out });
  } catch(e){ return 'ERR:'+e.message; } })()`);
  let code = 0;
  if (String(out).startsWith("ERR") || String(out).startsWith("EXC")) { console.log(String(out)); process.exit(2); }
  const now = JSON.parse(out);
  if (MODE === "record") { fs.writeFileSync(BASE, JSON.stringify(now)); console.log("recorded " + now.n + " positions, " + now.hits + " snapped, tol " + now.tol + " -> " + BASE); }
  else {
    const base = JSON.parse(fs.readFileSync(BASE, "utf8"));
    let diff = 0, idOnly = 0;
    for (let i = 0; i < Math.min(base.out.length, now.out.length); i++) {
      const a = base.out[i], b = now.out[i];
      const samePt = a.k === b.k && JSON.stringify(a.sp) === JSON.stringify(b.sp);
      if (!samePt) { diff++; if (diff <= 10) console.log("DIFF at " + JSON.stringify(a.p) + " base " + a.k + JSON.stringify(a.sp) + " now " + b.k + JSON.stringify(b.sp)); }
      else if (a.id !== b.id) idOnly++;
    }
    console.log("positions " + now.n + " (baseline " + base.n + "), changed answers " + diff + ", same point different id " + idOnly);
    code = diff ? 1 : 0;
  }
  try { ws.close(); } catch (e) { } try { ch.kill(); } catch (e) { } try { srv.kill(); } catch (e) { }
  process.exit(code);
})();
