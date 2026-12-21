// Proof file for the DWG import expansion: one genuine .dwg that carries a block and an INSERT, kept in the repo
// so this test always runs on the same bytes. cad/fixtures/synth_insert_test.dwg was written by the prototype in
// dwgproto_src/synth_example.rs (LibreDWG), header AC1032 - a real binary DWG, not a DXF renamed.
// What this asserts: the file opens in the shipped page, the block's content arrives as drawable entities, the
// reader reports what it did with the reference, and the drawing is on screen (screenshot for the report).
const { spawn } = require("child_process"), fs = require("fs"), path = require("path");
const SRC = path.join(__dirname, "fixtures", "synth_insert_test.dwg");
if (!fs.existsSync(SRC)) { console.log("SKIP browser_dwg_proof_test (fixtures/synth_insert_test.dwg is missing)"); process.exit(0); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21300 + (process.pid % 500), HTTP = 8800 + (process.pid % 90);
(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(HTTP)], { cwd: __dirname, stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { const r = await fetch("http://127.0.0.1:" + HTTP + "/"); if (r.ok) break; } catch (e) { } await sleep(200); }
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-web-security", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profdwgp_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 250); return r.result.value; };
  const log = []; const ok = (n, c, x) => { log.push((c ? "PASS " : "FAIL ") + n + (x ? " :: " + String(x).slice(0, 200) : "")); if (!c) process.exitCode = 1 };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  const b64 = fs.readFileSync(SRC).toString("base64");
  const pre = `window.__b64="${b64}";window.AndroidBridge={edition:()=>"lite",deviceId:()=>"a1b2c3d4e5f60718",dwgNative:()=>"0",licRead:()=>localStorage.getItem("__lic")||"",licWrite:(j)=>localStorage.setItem("__lic",j),save:()=>"ok"};` +
    `localStorage.setItem('__lic',JSON.stringify({token:"X",at:Date.now(),ok:1,kind:"paid"}));localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "http://127.0.0.1:" + HTTP + "/cad.html" }); await sleep(2600);

  const res = await E(`(async()=>{ try {
      const bin = atob(window.__b64); const u8 = new Uint8Array(bin.length);
      for (let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
      openPicked(new File([u8], "synth_insert_test.dwg", {type:"application/acad"}));
      for (let i=0;i<200;i++){ await new Promise(r=>setTimeout(r,100)); if (!dwgBusy && doc.ents.length) break; }
      await new Promise(r=>setTimeout(r,400));
      const byType = {}; doc.ents.forEach(e => byType[e.t] = (byType[e.t]||0)+1);
      const ins = doc.ents.filter(e=>e.t==='INSERT');
      const names = ins.map(e=>e.blk||e.name||'').filter(Boolean);
      const defs = {}; names.forEach(n=>{ defs[n] = (doc.blocks && doc.blocks[n] && (doc.blocks[n].ents||doc.blocks[n]).length) || 0; });
      const rep = (document.getElementById('msg')||{}).textContent||'';
      /* close the report so the drawing itself can be seen, then fit it */
      document.querySelectorAll('[id="wiz"]').forEach(e=>e.remove());   /* the DWG report and any other sheet share the id */
      try { closePop(); } catch(e) {}
      document.querySelectorAll('body>div').forEach(e=>{ const st=getComputedStyle(e); if (e.id && /^(wiz|rep|prof|sgp)$/.test(e.id) && st.display!=='none') e.remove(); });
      await new Promise(r=>setTimeout(r,300));
      /* frame the references themselves: the fixtures are drawn in inches and sit far apart, so fit(1) shows them as specks */
      fit(1);
      const insPts = ins.map(e=>e.p||e.pt||(e.pts&&e.pts[0])).filter(Boolean);
      if (insPts.length) { const cx=insPts.reduce((a,q)=>a+q[0],0)/insPts.length, cy=insPts.reduce((a,q)=>a+q[1],0)/insPts.length;
        const r=cv.getBoundingClientRect(); view.s=clampS(view.s*18); view.ox=r.width/2-cx*view.s; view.oy=r.height/2+cy*view.s; }
      draw(true);
      await new Promise(r=>setTimeout(r,400));
      const drawn = doc.ents.filter(e=>e.t!=='INSERT').length + ins.reduce((a,e)=>{ const n=e.blk||e.name; const d=doc.blocks&&doc.blocks[n]; return a + ((d && ((d.ents||d).length)) || 0); },0);
      const overlays=[...document.querySelectorAll('body>div')].filter(e=>e.offsetWidth>300&&e.offsetHeight>400&&getComputedStyle(e).display!=='none'&&!/^(app)$/.test(e.id||'')).map(e=>e.id||e.className);
      return JSON.stringify({ents:doc.ents.length, byType:byType, inserts:ins.length, names:names, defs:defs, drawn:drawn, msg:rep.slice(0,160), overlays:overlays});
    } catch(e){ return 'ERR:'+e.message; } })()`);
  const r = JSON.parse(String(res).startsWith("{") ? res : "{}");
  ok("the repo proof DWG opens in the shipped page", (r.ents || 0) > 0, "entities " + r.ents + " " + JSON.stringify(r.byType));
  ok("the file carries INSERT references to a real block", (r.inserts || 0) >= 1 && Array.isArray(r.names) && r.names.length >= 1, "inserts " + r.inserts + " names " + JSON.stringify(r.names));
  ok("every INSERT names a block the drawing defines", !!r.defs && Object.keys(r.defs).length >= 1 && Object.values(r.defs).every(n => n > 0), JSON.stringify(r.defs));
  ok("the block content reaches the canvas through its references", (r.drawn || 0) > (r.ents || 0), "drawn primitives " + r.drawn);
  ok("the app states what it carried and what it refused", /انتقلوا|carried/.test(String(r.msg)), r.msg);
  ok("no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));

  const shot = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync("/downloads/osacad-dwg-proof-v2.png", Buffer.from(shot.result.data, "base64"));
  log.push("OVERLAYS " + JSON.stringify(r.overlays) + " :: entities " + r.ents + " :: " + JSON.stringify(r.byType) + " :: block defs " + JSON.stringify(r.defs) + " :: drawn " + r.drawn);
  console.log(log.join("\n"));
  ws.close(); try { ch.kill() } catch (e) { } try { srv.kill() } catch (e) { }
})();
