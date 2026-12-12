// Fixture-independent: a DXF with a kept dimension is opened in the app and the dimension lines are drawn (pixel check).
const { spawn } = require("child_process"), fs = require("fs"), path = require("path");
const PROF = "/tmp/prof_plot_"+process.pid, URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms)); fs.rmSync(PROF, { recursive: true, force: true });
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21059", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21059/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value; };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync((process.env.SHOTDIR || "/tmp/") + n, Buffer.from(r.result.data, "base64")); };
  let fail = 0, pass = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (c) pass++; else fail++; };
  const prof = "localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))";
  await send("Page.navigate", { url: URL }); await sleep(800); await E(prof); await send("Page.navigate", { url: URL }); await sleep(800); await E(prof); await send("Page.navigate", { url: URL }); await sleep(800); await E('setLang("en")');
  await E("window.confirm=()=>true;1"); setTimeout(() => { console.log("FAIL timeout"); process.exit(1); }, 60000);
  await E("window.__saved=null;window.__NOSIGN=1;window.AndroidBridge={save:(n,t)=>{window.__saved=[n,t];return 'saved to /x/'+n}};1");
  await E("APP.doc.cmd('LINE 0,0 10,0');APP.doc.cmd('LINE 10,0 10,5');APP.draw();1");
  const run = async c => { await E("document.getElementById('cmd').value=" + JSON.stringify(c) + ";document.getElementById('run').click();1"); await sleep(200); return E("document.getElementById('msg').textContent"); };
  await run("PLOT 1:50 1000 A4"); const sv = await E("JSON.stringify(window.__saved)"); const o = JSON.parse(sv);
  ok("PLOT saved a .pdf", o && /^drawing_plot_1-50_A4_\d{8}-\d{6}\.pdf$/.test(o[0]) && o[1].startsWith("%PDF-1.4") && /\/MediaBox \[0 0 841.89 595.276\]/.test(o[1]));
  ok("complete drawing: no warning on sheet", !o[1].includes("INCOMPLETE"));
  await E("APP.doc.add({t:\"TEXT\",p:[1,1],h:0.5,s:\"\\u0645\\u0631\",layer:\"0\"});1"); await E("window.__saved=null;1"); const msg = await run("PLOT 1:50 1000 A4"); const o2 = JSON.parse(await E("JSON.stringify(window.__saved)"));
  ok("drawing with Arabic TEXT: drawn as image, no warning", o2 && /\/ImageMask true/.test(o2[1]) && !o2[1].includes("INCOMPLETE") && !/NOT plotted/.test(msg)); await E("APP.doc.raw=[{type:\"LEADER\",pairs:[]}];window.__saved=null;1"); const msg2 = await run("PLOT 1:50 1000 A4"); const o2b = JSON.parse(await E("JSON.stringify(window.__saved)")); ok("kept LEADER: warning on the PDF itself and in status", o2b && o2b[1].includes("INCOMPLETE PLOT - NOT SHOWN: kept LEADER x1") && /NOT plotted: kept LEADER/.test(msg2)); fs.writeFileSync("/tmp/ui_plot_warn.pdf", o2b[1], "latin1");
  await E("window.__saved=null;1"); await run("PLOT 50 A4");
  ok("PLOT with missing unit saves nothing", (await E("JSON.stringify(window.__saved)")) === "null");
  fs.writeFileSync("/tmp/ui_plot.pdf", o[1], "latin1");
  console.log(fail ? "FAILED" : "ALL PASS", pass, fail); ws.close(); ch.kill(); process.exit(fail ? 1 : 0);
})();
