// 0.31.336: the frame-time readout. Seven taps on the version line turn it on, it shows the last second's median and
// worst frame plus the element count in large type, and it costs nothing while it is off - no rAF loop at all.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/fpsprof_" + process.pid, DL = "/tmp/fpsdl";
fs.rmSync(PROF, { recursive: true, force: true }); fs.mkdirSync(DL, { recursive: true });
const URL = "file://" + __dirname + "/../cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21266", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws;
  for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:21266/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(200); } }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text); return r.result && r.result.value; };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1024, height: 1600, deviceScaleFactor: 1, mobile: true });
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(DL + "/" + n, Buffer.from(r.result.data, "base64")); };
  let bad = 0, n = 0; const ok = (nm, c, extra) => { n++; if (!c) { bad++; console.log("FAIL " + nm + (extra ? " :: " + extra : "")); } };

  await send("Page.navigate", { url: URL }); await sleep(900);
  await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_coach_v1','done')");
  await send("Page.navigate", { url: URL }); await sleep(2600);
  await E("try{window.__splashSkip&&window.__splashSkip()}catch(e){}"); await sleep(1200);
  await E("try{doc.line([0,0],[400,0]);doc.line([400,0],[400,250]);doc.line([400,250],[0,250]);doc.line([0,250],[0,0]);draw();fit();}catch(e){}"); await sleep(300);

  ok("the strip is off to start with", (await E("!!document.getElementById('fpsstrip')")) === false);
  ok("nothing is scheduling frames while it is off", (await E("(function(){return typeof fpsRaf==='undefined'||fpsRaf===0})()")) === true);

  // seven taps on the version line in About
  await E("try{openAbout()}catch(e){}"); await sleep(400);
  const tapped = await E("(function(){ const hd=document.querySelector('#aboutp div'); if(!hd) return 'no header'; for(let i=0;i<7;i++) hd.onclick(); return 'tapped'; })()");
  ok("the version line takes seven taps", tapped === "tapped", String(tapped));
  await sleep(1500);
  ok("the strip appears", (await E("!!document.getElementById('fpsstrip')")) === true);
  const txt = await E("(function(){const e=document.getElementById('fpsstrip');return e?e.textContent:''})()");
  ok("it shows a median and a worst frame", /median [\d.]+ ms/.test(String(txt)) && /worst [\d.]+ ms/.test(String(txt)), String(txt));
  ok("it shows the element count", /4 elements/.test(String(txt)), String(txt));
  const fontPx = await E("(function(){const e=document.getElementById('fpsstrip');return e?parseFloat(getComputedStyle(e).fontSize):0})()");
  ok("the type is large enough to read in a screenshot", fontPx >= 18, String(fontPx));
  await shot("readout_on.png");

  // seven taps again turns it off, and the loop stops
  await E("(function(){ const hd=document.querySelector('#aboutp div'); for(let i=0;i<7;i++) hd.onclick(); return 1; })()"); await sleep(300);
  ok("seven taps again turns it off", (await E("(function(){const e=document.getElementById('fpsstrip');return !e||getComputedStyle(e).display==='none'})()")) === true);
  ok("and the frame loop stops", (await E("(function(){return fpsRaf===0})()")) === true, String(await E("fpsRaf")));

  // a burst of taps shorter than seven must not turn it on
  await E("(function(){ const hd=document.querySelector('#aboutp div'); for(let i=0;i<6;i++) hd.onclick(); return 1; })()"); await sleep(200);
  ok("six taps do nothing", (await E("(function(){const e=document.getElementById('fpsstrip');return !e||getComputedStyle(e).display==='none'})()")) === true);

  console.log(bad ? bad + " of " + n + " checks failed" : "all readout checks pass");
  console.log("screenshots in " + DL);
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(bad ? 1 : 0);
})();
