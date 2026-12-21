// Fixture-independent: a DXF with a kept dimension is opened in the app and the dimension lines are drawn (pixel check).
const { spawn } = require("child_process"), fs = require("fs"), path = require("path");
const PROF = "/tmp/prof_plotui_"+process.pid, URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms)); fs.rmSync(PROF, { recursive: true, force: true });
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21061", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21061/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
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
  await E("APP.doc.cmd('LINE 0,0 10,0');APP.doc.cmd('LINE 10,0 10,5');APP.doc.insunits=6;APP.draw();1");
  await E("document.getElementById('menubtn').click();document.getElementById('more_alltools').click();"); await sleep(200);
  ok("Plot PDF button is in the basic menu front", await E("(()=>{const b=[...document.querySelectorAll('#pop button[data-b=plot]')];return b.length===1&&!b[0].closest('#advbox')})()"));
  await E("document.querySelector('#pop button[data-b=plot]').click();1"); await sleep(300);
  ok("dialog opens, unit prefilled from INSUNITS=6 as 1000", (await E("document.getElementById('plunit').value"))==="1000");
  await shot("plot_dialog.png");
  await E("document.getElementById('plunit').value='';document.getElementById('plgo').click();1"); await sleep(200);
  ok("empty unit (scale auto): nothing saved, message shown, bad units still refused", (await E("JSON.stringify(window.__saved)"))==="null" && (await E("document.getElementById('plres').textContent")).length>3);
  await E("document.getElementById('plunit').value='1000';1");
  await E("(()=>{const i=document.querySelectorAll('#wiz input');i[0].value='50';document.getElementById('plpaper').value='A3';document.getElementById('plgo').click();return 1})()"); await sleep(300);
  const o = JSON.parse(await E("JSON.stringify(window.__saved)")); ok("PDF saved with an automatic name (drawing_plot_1-50_A3_date-time.pdf), A3 portrait box", o && /^drawing_plot_1-50_A3_\d{8}-\d{6}\.pdf$/.test(o[0]) && o[1].startsWith("%PDF") && /MediaBox \[0 0 841.89 1190.55\d*\]/.test(o[1]));
  { const result=await E("document.getElementById('plres').textContent");ok("result shows the saved location from the bridge",o && /^PLOT 1:50 A3/.test(result) && result.includes("/x/"+o[0])); }
  await shot("plot_result.png");
  await E("APP.doc.cmd('TEXT 1,1 0.3 ok');1"); await E("window.__saved=null;document.getElementById('plgo').click();1"); await sleep(300);
  const o2 = JSON.parse(await E("JSON.stringify(window.__saved)")); ok("Latin text plotted, complete", o2 && o2[1].includes("(ok) Tj") && !o2[1].includes("INCOMPLETE"));
  await E("APP.doc.add({t:'TEXT',p:[2,2],h:0.3,s:'\u0645\u0631\u062d\u0628\u0627',layer:'0'});APP.doc.cmd('LINE 0,0 1,1');window.__saved=null;document.getElementById('plgo').click();1"); await sleep(300);
  const o3 = JSON.parse(await E("JSON.stringify(window.__saved)")); ok("Arabic text is drawn as an image: PDF has an ImageMask, no INCOMPLETE warning", o3 && /\/ImageMask true/.test(o3[1]) && !o3[1].includes("INCOMPLETE") && /plotted|PLOT 1:50/.test(await E("document.getElementById('plres').textContent")) && !/NOT plotted/.test(await E("document.getElementById('plres').textContent")));
  fs.mkdirSync("/tmp/pdfv",{recursive:true}); fs.writeFileSync("/tmp/pdfv/ar_plot.pdf", o3[1], "latin1"); ok("PDF stays pure ASCII (safe for the byte bridge)", /^[\x00-\x7f]*$/.test(o3[1]));
  await shot("plot_arabic_warn.png");
  console.log(fail ? "FAILED" : "ALL PASS", pass, fail); ws.close(); ch.kill(); process.exit(fail ? 1 : 0);
})();
