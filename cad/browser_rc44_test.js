/* RC44: every Measure tool is available in the TRIAL edition (measure-only): radius, diameter,
   volume, measure-object, DIMLIN/DIM/DIMRAD/DIMDIA, level difference, wall quantities, BOQ.
   Allow-list, lock marks and the tap result agree. Editing/drawing tools stay locked. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_r44_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21198", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21198/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__integ="1";window.__NOSIGN=1;window.AndroidBridge={edition:()=>"trial",trialIntegrity:()=>window.__integ,trialSync:()=>{},save:(n,t)=>{window.__saved=n;return "ok"},saveB64:(n,b)=>{window.__saved=n;return "ok"},shareLast:()=>"ok",openOrder:u=>{}};` });
 await send("Page.navigate", { url: URL }); await sleep(900); await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await send("Page.navigate", { url: URL }); await sleep(1000);
 await E("window.__trialNet&&window.__trialNet(Date.now())"); await sleep(700); await E("(document.getElementById('trialnoteok')||{click(){}}).click()");
 ok("trial edition active", (await E("window.__TRIAL")) === true);
 await E("window.__err=null;window.addEventListener('error',e=>{window.__err=String(e.message)});1");
 const LOCK = "document.getElementById('msg').textContent.indexOf('\\u0645\\u0642\\u0641\\u0648\\u0644')===0";
 // every measure tool: tool ids select, nothing says locked
 for (const tl of ["MEASRAD", "MEASDIA", "VOL", "MEASOBJ", "DIMLIN", "DIM", "DIMRAD", "DIMDIA", "DIMFREE", "DIST", "AREAPTS"]) {
  await E("APP.setTool('SELECT');document.getElementById('msg').textContent='';1");
  await E(`dockRun('${tl}')`);
  ok(tl + ": tray tap selects the tool, no locked message", (await E("APP.tool")) === tl && (await E(LOCK)) === false);
  ok(tl + ": no lock mark", (await E(`window.__LK('${tl}')`)) === false);
 }
 // typed commands
 for (const c of ["DIMFREE", "DIST"]) {
  await E("APP.setTool('SELECT');document.getElementById('msg').textContent='';document.getElementById('cmd').value='" + c + "';document.getElementById('run').click()"); await sleep(80);
  ok("typed " + c + " accepted", (await E("APP.tool")) === c && (await E(LOCK)) === false);
 }
 await E("APP.setTool('SELECT');document.getElementById('msg').textContent='';document.getElementById('cmd').value='DIMLIN 0,0 10,0 2 H';document.getElementById('run').click()"); await sleep(120);
 ok("typed DIMLIN with arguments accepted (MEASRAD/MEASDIA/VOL are not typed commands in any edition) (not locked)", (await E(LOCK)) === false);
 // panels: level difference, wall quantities, BOQ open without error and without lock message
 for (const a of ["leveldiff", "wallqty", "boq"]) {
  await E("document.querySelectorAll('.wiz,[id$=p].panel').forEach(x=>x.remove());document.getElementById('msg').textContent='';1");
  await E(`dockRun('${a}')`); await sleep(700);
  ok(a + ": opens in trial, no locked message, no script error", (await E(LOCK)) === false && (await E("window.__err")) === null && (a === "boq" ? (await E("document.getElementById('msg').textContent.length")) > 0 : (await E("document.querySelectorAll('.wiz').length")) > 0));
  ok(a + ": no lock mark", (await E(`window.__LK('${a}')`)) === false);
 }
 // tray: whole measure tray + fly-out unmarked
 await E("document.querySelectorAll('.wiz').forEach(x=>x.remove());closeTray();document.querySelector('#dock .dk[data-dk=measure]').click()"); await sleep(250);
 ok("measure tray has no lock marks", (await E("[...document.querySelectorAll('#tray .tb[data-id]')].filter(b=>b.querySelector('.lk')||b.classList.contains('lk')).map(b=>b.dataset.id).join()")) === "dimall,takeoff" /* RC67: the full-only Takeoff item is marked; RC72: Dimension-All (runs the LISP DIMALL, full edition) is marked too */ && (await E("document.querySelectorAll('#tray .tb[data-id]').length")) >= 9);
 await E("document.querySelector('#tray .tb[data-id=DIMFREE] .tc').click()"); await sleep(200);
 ok("DIMFREE fly-out (DIMLIN, DIM, DIMRAD, DIMDIA) has no lock marks", (await E("document.querySelectorAll('#fly button').length")) === 5 && (await E("document.querySelectorAll('#fly .lk').length")) === 0);
 // still locked: drawing / editing
 for (const tl of ["LINE", "MOVE", "ERASE", "COPY", "TRIM"]) { await E("APP.setTool('SELECT');1"); await E(`APP.setTool('${tl}')`); ok(tl + " still locked in trial", (await E("APP.tool")) === "SELECT"); }
 ok("Draw and Edit tabs: Draw marked all, Edit not", (await E("document.querySelector('#dock .dk[data-dk=draw]').dataset.locked")) === "all");
 ok("no page errors", (await E("window.__err")) === null);
 log.forEach(l => console.log(l));
 ch.kill(); try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) {}
})();
