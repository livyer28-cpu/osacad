/* RC35: async native-DWG route (stubbed Android bridge, desktop only: proves the page logic, NOT the Java side) + startup marks */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_rc35_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21110", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21110/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (m2, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m2, params: p })) });
 const ev = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 506, deviceScaleFactor: 2.625, mobile: true });
 await send("Page.navigate", { url: URL }); await sleep(1200);
 await ev("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));1");
 await send("Page.navigate", { url: URL }); await sleep(1200);
 const DXF = "0\nSECTION\n2\nENTITIES\n0\nLINE\n8\n0\n10\n0\n20\n0\n30\n0\n11\n100\n21\n50\n31\n0\n0\nENDSEC\n0\nEOF\n";
 const setup = (mode) => `(()=>{ window.confirm=()=>true; window.__calls={sync:0,async:0}; window.__ticks=0; clearInterval(window.__tk); window.__tk=setInterval(()=>window.__ticks++,20);
  const J=JSON.stringify({err:0,nmsgs:0,dxf:${JSON.stringify(DXF)}});
  const b={dwgNative:()=> "1"};
  if(${JSON.stringify(mode)}==="sync"){ b.dwgToDxf=()=>{__calls.sync++;return J}; }
  else { b.dwgToDxf=()=>{__calls.sync++;return J};
    b.dwgToDxfAsync=(b64,cb)=>{ __calls.async++; if(${JSON.stringify(mode)}==="throw") throw new Error("boom"); setTimeout(()=>window.__dwgAsync(cb, ${JSON.stringify(mode)}==="workerfail"?JSON.stringify({err:-103,why:"async failed"}):J),600); }; }
  window.__NOSIGN=1;window.AndroidBridge=b; doc.ents.length=0; window.__fin=0; openDwgNative(new File([new Uint8Array([65,66,67])],"t.dwg"),()=>{window.__fin++}); return 1 })()`;
 const wait = async () => { for (let i = 0; i < 40; i++) { if (await ev("window.__fin>=1&&doc.ents.length>0")) return true; await sleep(100) } return false };
 // A: async path, page stays responsive while the worker runs, no blocking call used
 await ev(setup("async")); await sleep(300); const t1 = await ev("window.__ticks"); await sleep(250); const t2 = await ev("window.__ticks");
 ok("async: timers keep running while the conversion is pending (" + t1 + "->" + t2 + ")", t2 - t1 >= 5);
 ok("async: loaded after callback", await wait());
 ok("async: used async method only (calls " + JSON.stringify(await ev("__calls")) + ")", (await ev("__calls.async===1&&__calls.sync===0")) === true);
 ok("async: wall time recorded in perf sections", /dwgAsyncWall 1x/.test(String(await ev("perfText()"))));
 // B: no async method -> blocking route as before
 await ev(setup("sync")); ok("sync fallback (no async method): loaded", await wait()); ok("sync fallback: blocking call used once", (await ev("__calls.sync===1&&__calls.async===0")) === true);
 // C: async method throws -> blocking fallback
 await ev(setup("throw")); ok("async throws: falls back and loads", await wait()); ok("async throws: sync used once", (await ev("__calls.sync===1&&__calls.async===1")) === true);
 // D: shell reports worker failure -> blocking fallback
 await ev(setup("workerfail")); ok("worker failed: falls back and loads", await wait()); ok("worker failed: sync used once", (await ev("__calls.sync===1&&__calls.async===1")) === true);
 // E: stale/unknown callback id ignored, no crash
 ok("unknown callback id is ignored", (await ev("(()=>{try{window.__dwgAsync('nope','{}');return true}catch(e){return false}})()")) === true);
 // F: startup marks present and ordered
 const mk = String(await ev("JSON.stringify(PERFD.marks||{})")); let m = {}; try { m = JSON.parse(mk) } catch (e) { }
 ok("startup marks recorded " + mk, Number.isFinite(m.s) && Number.isFinite(m.e) && Number.isFinite(m.f) && m.s <= m.e && m.e <= m.f);
 ok("perf text shows marks line", /startup marks \(ms\): head script \d+, main script start \d+, main script end \d+, first frame after boot \d+/.test(String(await ev("perfText()"))));
 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
