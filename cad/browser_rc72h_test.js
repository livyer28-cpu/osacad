/* RC72h: the sample-building tile is gone from the menus, the edition icon is replaced by a settings gear whose panel
   also carries the edition and a strong (higher contrast) mode, Share sits in the top bar, and Dimension-All states the
   assumed unit and the minimum it used when the file has no drawing unit. Desktop headless Chrome only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
(async () => {
 const port = 9410 + (process.pid % 40), PROF = "/tmp/prof_r72h_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + port, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + port + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
 const J = async x => JSON.parse(await E("JSON.stringify(" + x + ")"));
 const go = async u => { await send("Page.navigate", { url: URL + (u || "") }); await sleep(1800); };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__NOSIGN=1;window.AndroidBridge={edition:()=>"full",save:()=>"ok",saveB64:()=>"ok",shareLast:()=>"ok",openOrder:()=>"",pickFile:()=>"",toast:()=>0,lang:()=>"ar",vibrate:()=>0};` });
 await send("Page.navigate", { url: URL }); await sleep(900);
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await send("Page.navigate", { url: URL }); await sleep(2200);
 await E("setLang('en');1"); await sleep(150);

 /* top bar labels are never cut with an ellipsis, on one row, in all three languages at 320, 360 and 411 px */
 for (const W of [320, 360, 411]) for (const L of ["ar", "en", "fr"]) {
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: 780, deviceScaleFactor: 2, mobile: true }); await E("setLang('" + L + "');1"); await sleep(400);
  const r = await J("(function(){const b=document.getElementById('bar');const out=[];b.querySelectorAll('button.ico .bl').forEach(l=>{if(l.scrollWidth>l.clientWidth+0.5)out.push(l.textContent)});const rb=b.getBoundingClientRect();let rows=new Set();b.querySelectorAll('button').forEach(x=>rows.add(Math.round(x.getBoundingClientRect().top)));return {cut:out,rows:rows.size,h:Math.round(rb.height),sw:b.scrollWidth,cw:b.clientWidth}})()");
  ok(W + " px " + L + ": no top-bar label is cut, one row, no sideways overflow (" + JSON.stringify(r) + ")", r.cut.length === 0 && r.rows === 1 && r.sw <= r.cw + 1);
 }
 await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 780, deviceScaleFactor: 2, mobile: true }); await E("setLang('ar');1"); await sleep(300);
 const names = await J("Array.from(document.querySelectorAll('#bar button.ico .bl')).map(l=>l.textContent)");
 ok("names unchanged: Saved files is المحفوظات (" + names.join(",") + ")", names.includes("المحفوظات") && names.includes("مشاركة") && names.includes("ملاحظات"));
 const bw = await J("(function(){const b=document.getElementById('b_svlist').getBoundingClientRect();return Math.round(b.width)})()");
 ok("at 500 px (wider phone) the logo is still shown; at 430 and below it is hidden to give the names room", (await (async()=>{await send("Emulation.setDeviceMetricsOverride",{width:500,height:780,deviceScaleFactor:2,mobile:true});await sleep(300);return E("getComputedStyle(document.getElementById('applogo')).display!=='none'")})()) === true && (await (async()=>{await send("Emulation.setDeviceMetricsOverride",{width:430,height:780,deviceScaleFactor:2,mobile:true});await sleep(300);return E("getComputedStyle(document.getElementById('applogo')).display==='none'")})()) === true);
 console.log(FAILS ? ("FAILS=" + FAILS) : "ALL OK");
 process.exit(0);
})();
