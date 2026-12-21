// The layout board must persist with the drawing: pin a layout, save, close the page completely, reopen, and the
// board comes back the same. Also covers delete with undo and the explicit done control with its saved confirmation.
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900), HTTP = 8500 + (process.pid % 90);
(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(HTTP)], { cwd: __dirname, stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { const r = await fetch("http://127.0.0.1:" + HTTP + "/"); if (r.ok) break; } catch (e) { } await sleep(200); }
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-web-security", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profbp_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") { const x = d.params.exceptionDetails; errs.push(((x.exception && x.exception.description) || x.text || "").slice(0, 200)); } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 250); return r.result.value; };
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  const URL = "http://127.0.0.1:" + HTTP + "/cad.html?test=1&v=" + Date.now();
  await send("Page.navigate", { url: URL }); await sleep(2600);

  // open the layout board from the plot wizard
  const openR = await E("(()=>{try{openWizard();}catch(e){return 'OPEN:'+e.message}const b=document.getElementById('w_bd_open');if(!b)return 'NOBTN';try{b.click();}catch(e){return 'CLICK:'+e.message}return 'ok'})()"); await sleep(600);
  ok("the plot wizard opens the board (" + openR + ")", openR === "ok");
  const st0 = await E("(()=>{const F=window.__boardState();return F?{floors:F.floors.length,rooms:F.floors[0].rooms.length,svg:!!document.getElementById('w_bd_svg')}:null})()");
  ok("the board opens with its rooms (" + JSON.stringify(st0) + ")", st0 && typeof st0 === "object" && st0.svg && st0.rooms > 3);
  if (!st0 || typeof st0 !== "object") { console.log(log.join("\n")); ch.kill(); srv.kill(); process.exit(1); }

  // pin every room, then press the explicit done control
  await E("(()=>{document.getElementById('w_bd_lockall').click();return 1})()"); await sleep(400);
  const pinned = await E("(()=>{const F=window.__boardState();return F.floors[0].rooms.filter(q=>q.lock).length})()");
  ok("pinning marks every room on the floor (" + pinned + ")", pinned === st0.rooms);
  await E("(()=>{document.getElementById('w_bd_done').click();return 1})()"); await sleep(1800);
  const svl = await E("(()=>{const e=document.getElementById('w_bd_saved');return e?e.textContent:null})()");
  ok("done shows a confirmation with the time (" + svl + ")", !!svl && /✓/.test(svl) && /[0-9\u0660-\u0669]{1,2}:[0-9\u0660-\u0669]{2}/.test(svl));

  // what actually landed in the save slot
  const stored = await E("idbGet().then(r=>{const a=JSON.parse(r||'null');if(!a||!a.bd||!a.bd.fb)return {n:-1};const F=a.bd.fb;return {n:F.floors[0].rooms.length,locked:F.floors[0].rooms.filter(q=>q.lock).length,on:a.bd.on,where:'IndexedDB bldgen_cad a.bd.fb'}})");
  ok("the layout is in the saved drawing (" + JSON.stringify(stored) + ")", stored && stored.n === st0.rooms && stored.locked === st0.rooms && stored.on === true);

  const before = await E("JSON.stringify(window.__boardState().floors.map(f=>f.rooms.map(q=>[q.name,!!q.lock,+q.x.toFixed(2),+q.y.toFixed(2),+q.w.toFixed(2),+q.h.toFixed(2)])))");

  // close the page completely and open it again
  await send("Page.navigate", { url: "about:blank" }); await sleep(400);
  await send("Page.navigate", { url: URL }); await sleep(2800);
  await E("(()=>{openWizard();return 1})()"); await sleep(500);
  const after = await E("(()=>{const F=window.__boardState();return F?JSON.stringify(F.floors.map(f=>f.rooms.map(q=>[q.name,!!q.lock,+q.x.toFixed(2),+q.y.toFixed(2),+q.w.toFixed(2),+q.h.toFixed(2)]))):null})()");
  ok("after a full close and reopen the board comes back identical (" + (after && after.indexOf("EXC") !== 0 ? JSON.parse(after).reduce((n,f)=>n+f.length,0) : 0) + " rooms)", !!after && after === before);
  await E("(()=>{openWizard();return 1})()"); await sleep(500);
  ok("the board is already open on the restored layout", (await E("!!document.getElementById('w_bd_svg')")) === true);

  // delete the selected room, then undo it
  const n0 = await E("(()=>{const F=window.__boardState();F.sel=0;window.__boardRender();return F.floors[0].rooms.length})()");
  await sleep(300);
  await E("(()=>{document.getElementById('w_bd_del').click();return 1})()"); await sleep(400);
  const n1 = await E("window.__boardState().floors[0].rooms.length");
  ok("deleting the selected room removes it (" + n0 + " -> " + n1 + ")", n1 === n0 - 1);
  await E("(()=>{document.getElementById('w_bd_undo').click();return 1})()"); await sleep(400);
  const n2 = await E("window.__boardState().floors[0].rooms.length");
  ok("undo brings the room back (" + n2 + ")", n2 === n0);
  const stTxt = await E("(()=>{const e=document.getElementById('w_bd_st0');return e?e.textContent:null})()");
  ok("each room states what it is (" + stTxt + ")", !!stTxt && /مثبت|حر|محدد|متداخل|خارج/.test(stTxt));
  { const real = errs.filter(x => !/localStorage|Access is denied/.test(x)); ok("no page errors (" + real.slice(0,3).join(" | ").slice(0,300) + ")", real.length === 0); }
  console.log(log.join("\n"));
  ch.kill(); srv.kill(); process.exit(process.exitCode || 0);
})();
