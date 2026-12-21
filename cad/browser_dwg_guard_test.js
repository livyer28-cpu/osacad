// RC91: a heavy DWG must never freeze the app. acad-ts parses synchronously on the UI thread, so the guards are a
// size gate before the work and a time budget before the result is applied. This checks both, on the lite edition.
const { spawn } = require("child_process"), fs = require("fs");
const SRC = "/downloads/OSACAD-test-files/dwg/plan-osama-ac1032.dwg";
if (!fs.existsSync(SRC)) { console.log("SKIP browser_dwg_guard_test (no real DWG on this machine)"); process.exit(0); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900), HTTP = 8500 + (process.pid % 90);
(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(HTTP)], { cwd: __dirname, stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { const r = await fetch("http://127.0.0.1:" + HTTP + "/"); if (r.ok) break; } catch (e) { } await sleep(200); }
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-web-security", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profguard_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 250); return r.result.value; };
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable"); await send("Runtime.enable");
  const raw = fs.readFileSync(SRC);
  const padded = Buffer.concat([raw, Buffer.alloc(Math.max(0, 7 * 1024 * 1024 - raw.length))]);
  const pre = `window.__small="${raw.toString("base64")}";window.__big="${padded.toString("base64")}";` +
    `window.AndroidBridge={edition:()=>"lite",deviceId:()=>"a1b2c3d4e5f60718",dwgNative:()=>"0",licRead:()=>localStorage.getItem("__lic")||"",licWrite:(j)=>localStorage.setItem("__lic",j),save:()=>"ok"};` +
    `localStorage.setItem('__lic',JSON.stringify({token:"X",at:Date.now(),ok:1,kind:"paid"}));localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "http://127.0.0.1:" + HTTP + "/cad.html" }); await sleep(2600);
  const mk = 'function(b64,name){ const s=atob(b64); const u=new Uint8Array(s.length); for(let i=0;i<s.length;i++) u[i]=s.charCodeAt(i); return new File([u],name,{type:"application/acad"}); }';

  // a file over the size gate is refused before any parsing
  const heavy = await E(`(async()=>{ const mk=${mk}; const before=doc.ents.length;
     openPicked(mk(window.__big,"heavy.dwg")); await new Promise(r=>setTimeout(r,800));
     return JSON.stringify({msg:(document.getElementById('msg')||{}).textContent||'', before:before, after:doc.ents.length}); })()`);
  const h = JSON.parse(heavy);
  ok("a DWG over the size gate is refused with the real reason (" + String(h.msg).slice(0, 60) + ")", /أكبر من الحد اللي النسخة دي تقدر تفتحه/.test(h.msg)); /* The native fallback is gone from all editions. */
  ok("the drawing is untouched by the refusal", h.before === h.after);

  // the file he actually uses still opens
  const real = await E(`(async()=>{ const mk=${mk};
     openPicked(mk(window.__small,"plan-osama-ac1032.dwg"));
     for(let i=0;i<300;i++){ await new Promise(r=>setTimeout(r,100)); if(!dwgBusy && doc.ents.length) break; }
     await new Promise(r=>setTimeout(r,400));
     return JSON.stringify({ents:doc.ents.length}); })()`);
  const r = JSON.parse(real);
  ok("his real file still opens past the gate (" + r.ents + " entities)", r.ents > 8000);
{ const g = await E("(()=>{const m=(+navigator.deviceMemory>0)?+navigator.deviceMemory*1024:2048;return {b:DWG_MAX_BYTES,ms:DWG_MAX_MS,want:Math.min(6*1024*1024,Math.round(Math.max(96,Math.round(m*0.15))*1048576/66))}})()");
  ok("the gate is the measured 66x ratio applied to this device's memory (" + g.b + " bytes, formula " + g.want + ", cap 6 MB)", g && g.b === g.want && g.ms === 20000 && g.b <= 6291456 && g.b > 1000000); }
  ok("no page errors", errs.length === 0);
  console.log(log.join("\n"));
  ch.kill(); srv.kill(); process.exit(process.exitCode || 0);
})();
