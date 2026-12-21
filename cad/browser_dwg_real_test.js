// RC90: the public (lite) edition opens DWG again through acad-ts, with no GPL code anywhere. This runs the
// real AutoCAD file he sent, in the lite edition, and checks the drawing actually arrives.
const { spawn } = require("child_process"), fs = require("fs");
const SRC = "/downloads/OSACAD-test-files/dwg/plan-osama-ac1032.dwg";
if (!fs.existsSync(SRC)) { console.log("SKIP browser_dwg_real_test (no real DWG on this machine)"); process.exit(0); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900), HTTP = 8700 + (process.pid % 90);
(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(HTTP)], { cwd: __dirname, stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { const r = await fetch("http://127.0.0.1:" + HTTP + "/"); if (r.ok) break; } catch (e) { } await sleep(200); }
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-web-security", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profdwgr_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 250); return r.result.value; };
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable"); await send("Runtime.enable");
  const b64 = fs.readFileSync(SRC).toString("base64");
  const pre = `window.__b64="${b64}";window.AndroidBridge={edition:()=>"lite",deviceId:()=>"a1b2c3d4e5f60718",dwgNative:()=>"0",licRead:()=>localStorage.getItem("__lic")||"",licWrite:(j)=>localStorage.setItem("__lic",j),save:()=>"ok"};` +
    `localStorage.setItem('__lic',JSON.stringify({token:"X",at:Date.now(),ok:1,kind:"paid"}));localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','en');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "http://127.0.0.1:" + HTTP + "/cad.html" }); await sleep(2600);
  ok("the lite edition boots", (await E("String(AndroidBridge.edition())")) === "lite");
  const t0 = Date.now();
  const res = await E(`(async()=>{ try {
      const bin = atob(window.__b64); const u8 = new Uint8Array(bin.length);
      for (let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
      openPicked(new File([u8], "plan-osama-ac1032.dwg", {type:"application/acad"}));
      for (let i=0;i<300;i++){ await new Promise(r=>setTimeout(r,100)); if (!dwgBusy && doc.ents.length) break; }
      await new Promise(r=>setTimeout(r,500));
      const db = window.__lastDb||{};
      return JSON.stringify({ents:doc.ents.length, db:(db.entities||[]).length, layers:(db.tables&&db.tables.LAYER&&db.tables.LAYER.entries||[]).length, notCarried:(window.__lastRep&&window.__lastRep.notCarriedTotal)||0, msg:(document.getElementById('msg')||{}).textContent||''});
    } catch(e){ return 'ERR:'+e.message; } })()`);
  const r = JSON.parse(String(res).startsWith("{") ? res : "{}");
  ok("his real DWG opens in the lite edition (" + (r.ents||0) + " entities, " + ((Date.now()-t0)/1000).toFixed(1) + "s)", (r.ents || 0) > 8000);
  ok("the drawing carries its layers (" + r.layers + ")", r.layers >= 80);
  ok("what could not be carried is reported (" + r.notCarried + ")", r.notCarried > 0);
  ok("no page errors", errs.length === 0);
  console.log(log.join("\n"));
  ch.kill(); srv.kill(); process.exit(process.exitCode || 0);
})();
