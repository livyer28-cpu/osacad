/* 0.31.360: an entity that came off a tilted plane keeps its plane for export, and an edit drops it - the edit is
   never refused - with one short status line. This probe fails on 0.31.359 (no n/ocs at all, no message). */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_pl_" + process.pid, sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21151", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21151/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value; };
  const J = async e => { const v = await E("JSON.stringify(" + e + ")"); try { return JSON.parse(v); } catch (e2) { return null; } };
  let fail = 0, pass = 0; const ok = (c, n) => { console.log((c ? "PASS " : "FAIL ") + n); if (c) pass++; else fail++; };
  setTimeout(() => { console.log("FAIL timeout"); process.exit(1); }, 90000);
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/../cad.html?v=" + Date.now() }); await sleep(3400);
  for (let i = 0; i < 40 && (await E("!!document.getElementById('bootov')")); i++) await sleep(250);
  const built = await E("(function(){ try{ APP.doc.ents.length=0; }catch(e){} var d=APP.doc; var e=d.add({t:'ELLIPSE',c:[0,0],m:[2,0],ratio:0.8,p0:0,p1:Math.PI*2,n:[0,0.6,0.8],ocs:{t:'CIRCLE',c:[0,0,0],r:2}}); APP.draw(); return e.id; })()");
  ok(built != null, "an entity carrying a plane and its source shape is in the drawing");
  const before = await J("(function(){ var e=doc.ents[0]; var dxf=CAD.toDXF(doc,{allowLoss:true}); return { n:!!e.n, ocs:!!e.ocs, isCircle:/^CIRCLE$/m.test(dxf), plane:/230\\n0\\.8/.test(dxf) }; })()");
  ok(before && before.isCircle && before.plane, "before any edit the export writes it back as the CIRCLE it was, on its own plane (210 = 0,0.6,0.8)");
  await E("(function(){ var e=doc.ents[0]; doc.move([e.id], 5, 5); drawSoon(); return 1; })()");
  await sleep(600);
  const after = await J("(function(){ var e=doc.ents[0]; var dxf=CAD.toDXF(doc,{allowLoss:true}); var m=document.getElementById('msg'); return { n:!!e.n, ocs:!!e.ocs, dropped:doc.planeDropped||0, isEllipse:/^ELLIPSE$/m.test(dxf), flat:/210\\n0\\n220\\n0\\n230\\n1/.test(dxf), msg:String(m.textContent), sw:m.scrollWidth, cw:m.clientWidth, x:e.c[0] }; })()");
  ok(after && !after.n && !after.ocs && after.dropped === 1, "the edit went through and dropped the plane (count " + (after && after.dropped) + ")");
  ok(after && Math.abs(after.x - 5) < 1e-9, "the entity actually moved to where the edit put it (x = " + (after && after.x) + ")");
  ok(after && after.isEllipse && after.flat, "after the edit it exports as a plain flat ELLIPSE, which is what the screen shows");
  ok(after && after.msg && after.sw <= after.cw + 1, "the status line says so in one line that fits its card: " + JSON.stringify(after && after.msg) + " (" + (after && after.sw) + "px in " + (after && after.cw) + "px)");
  const shot = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/plane_edit.png", Buffer.from(shot.result.data, "base64"));
  console.log("---- " + pass + " pass, " + fail + " fail");
  try { ws.close(); } catch (e) { } try { ch.kill(); } catch (e) { }
  try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
