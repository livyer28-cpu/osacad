// 0.31.201 (Osama): the survey screen draws its TIN and contours through a worker with a progress bar and a cancel
// button, on the replacement TIN engine. This test drives the real buttons and reads the real report.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const PORT = 21250, PROF = "/tmp/prof_tinb__" + process.pid, PAGE = process.env.CAD_PAGE || (__dirname + "/cad.html"), URL = "file://" + PAGE;
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || ""); return r.result.value; };
  let f = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) f++; };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 1, mobile: true });
  const go = async () => { await send("Page.navigate", { url: URL }); await sleep(1400); };
  await go(); await E("localStorage.clear();localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'civil'}));1");
  await go(); await E('setLang("ar")'); await sleep(600);
  const seed = "(()=>{doc.ents.length=0;var n=0;for(var i=0;i<12;i++)for(var j=0;j<12;j++){doc.add({t:'POINT',p:[i*10,j*10],z:((i*7+j*3)%97)/13});n++}draw();return n})()";
  ok("144 survey points with a level each", (await E(seed)) === 144);
  ok("the survey screen opens with both buttons", (await E("(()=>{openSurvey();return !!document.getElementById('sp_tin')&&!!document.getElementById('sp_cnt')&&!!document.getElementById('sp_rep')})()")) === true);
  ok("the progress bar and the cancel button exist and start hidden", (await E("(()=>{var w=document.getElementById('sp_pgw');return !!w&&!!document.getElementById('sp_pg')&&!!document.getElementById('sp_cancel')&&w.style.display==='none'})()")) === true);

  await E("document.getElementById('sp_tin').click();1");
  let rep = ""; for (let i = 0; i < 60; i++) { await sleep(200); rep = String(await E("(document.getElementById('sp_rep')||{}).textContent||''")); if (/مثلثات/.test(rep)) break; }
  ok("the TIN button draws the triangles and reports them (" + rep.split("\n")[0] + ")", /نقاط: 144/.test(rep) && (await E("doc.ents.filter(function(e){return e.layer==='TIN'}).length")) > 0);
  ok("the progress bar is hidden again when the worker finishes", (await E("document.getElementById('sp_pgw').style.display")) === "none");

  await E("document.getElementById('sp_cnt').click();1");
  rep = ""; for (let i = 0; i < 60; i++) { await sleep(200); rep = String(await E("(document.getElementById('sp_rep')||{}).textContent||''")); if (/خطوط كنتور/.test(rep)) break; }
  const plines = await E("doc.ents.filter(function(e){return e.layer==='CONTOUR'&&e.t==='PLINE'}).length");
  const texts = await E("doc.ents.filter(function(e){return e.layer==='CONTOUR'&&e.t==='TEXT'}).length");
  ok("the contour button draws PLINEs and labels (" + plines + " lines, " + texts + " labels)", plines > 0 && texts > 0 && /خطوط كنتور/.test(rep));

  /* cancel: start a long run and stop it before it finishes */
  const big = "(()=>{doc.ents.length=0;var n=0;for(var i=0;i<130;i++)for(var j=0;j<130;j++){doc.add({t:'POINT',p:[i*2,j*2],z:((i*13+j*7)%311)/7});n++}draw();return n})()";
  ok("16900 points for the cancel run", (await E(big)) === 16900);
  await E("(()=>{var iv=document.getElementById('sp_iv');iv.value='0.02';return 1})()");
  await E("document.getElementById('sp_tin').click();1");
  await sleep(60);
  await E("document.getElementById('sp_cancel').click();1");
  await sleep(400);
  const afterCancel = String(await E("(document.getElementById('sp_msg')||{}).textContent||''"));
  ok("cancel stops the run and says so (" + afterCancel.slice(0, 30) + ")", /اتلغى/.test(afterCancel));
  ok("cancel hides the progress bar", (await E("document.getElementById('sp_pgw').style.display")) === "none");

  /* the cap: more points than the limit must be refused with the expected time */
  const huge = "(()=>{doc.ents.length=0;for(var i=0;i<224;i++)for(var j=0;j<224;j++)doc.add({t:'POINT',p:[i*2,j*2],z:((i*13+j*7)%311)/7});return doc.ents.length})()";
  ok("50176 points for the cap check", (await E(huge)) === 50176);
  await E("document.getElementById('sp_tin').click();1"); await sleep(300);
  const capMsg = String(await E("(document.getElementById('sp_msg')||{}).textContent||''"));
  ok("over the limit the screen refuses with the expected time (" + capMsg.slice(0, 44) + ")", /أكبر من الحد/.test(capMsg) && /ثانية/.test(capMsg));
  ch.kill(); process.exit(f ? 1 : 0);
})();
