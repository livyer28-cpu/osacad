/* PLAN: the view turns so the drawing's own axis comes up straight; the drawing itself does not move.
   Fails on the code before 0.31.367, where view.rot does not exist and planToggle is undefined.
   Usage: node browser_plan_test.js */
const { spawn } = require("child_process"), fs = require("fs"), path = require("path");
const PAGE = process.env.OSACAD_PAGE || (__dirname + "/cad.html");
const SHOT = process.env.SHOT || "";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 22600 + (process.pid % 300), HTTP = 9080 + (process.pid % 40);
(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(HTTP)], { cwd: path.dirname(PAGE), stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { const r = await fetch("http://127.0.0.1:" + HTTP + "/"); if (r.ok) break; } catch (e) { } await sleep(200); }
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-web-security", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profplan_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 300); return r.result.value; };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.AndroidBridge={edition:()=>"full",deviceId:()=>"a1b2c3d4e5f60718",dwgNative:()=>"0",licRead:()=>"",licWrite:()=>1,save:()=>"ok"};localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');` });
  await send("Page.navigate", { url: "http://127.0.0.1:" + HTTP + "/" + path.basename(PAGE) }); await sleep(2600);
  let bad = 0; const ok = (n, c, d) => { console.log((c ? "PASS " : "FAIL ") + n + (d ? " :: " + d : "")); if (!c) bad++; };

  // a rectangle whose sides run at 20 degrees, plus one marker exactly at the edge of the fitted view
  const setup = `(function(){ try {
    doc.ents = []; doc.layers = { "0": { color: 7 } }; doc.cur = "0"; doc.nid = 1; doc._v = (doc._v||0)+1;
    var a = 20 * Math.PI / 180, c = Math.cos(a), s = Math.sin(a);
    var P = function (x, y) { return [x * c - y * s, x * s + y * c]; };
    doc.line(P(0,0), P(1000,0)); doc.line(P(1000,0), P(1000,600)); doc.line(P(1000,600), P(0,600)); doc.line(P(0,600), P(0,0));
    for (var i = 1; i < 9; i++) { doc.line(P(i*100,0), P(i*100,600)); doc.line(P(0,i*75), P(1000,i*75)); }
    fit(1); return JSON.stringify({rot: (typeof view.rot === 'number' ? view.rot : 'none'), ents: doc.ents.length});
  } catch(e){ return 'ERR:'+e.message; } })()`;
  const before = JSON.parse(String(await E(setup)));
  ok("the view starts unrotated", before.rot === 0 || before.rot === "none", JSON.stringify(before));

  const angle = await E("(function(){ try { return typeof planAngle === 'function' ? planAngle() : 'none'; } catch(e){ return 'ERR:'+e.message; } })()");
  ok("the dominant axis is found (20 degrees)", String(angle) !== "none" && Math.abs(Number(angle) - 20) < 1.5, "planAngle = " + angle);

  const drawnBefore = await E("(function(){ _sceneCache.valid=false; draw(true); var q=[S2W([0,0]),S2W([412,915])]; return JSON.stringify({n: drawStat.n, cull: drawStat.cull, s: view.s, w:[q[0][0],q[0][1],q[1][0],q[1][1]], sp: spatialVisible(Math.min(q[0][0],q[1][0]),Math.max(q[0][0],q[1][0]),Math.min(q[0][1],q[1][1]),Math.max(q[0][1],q[1][1])).length, flat: flatCache().length}); })()");
  const turned = await E("(function(){ try { return typeof planToggle === 'function' ? planToggle() : 'none'; } catch(e){ return 'ERR:'+e.message; } })()");
  ok("PLAN turns the view", turned === "turned", String(turned));
  const rot = await E("(function(){ return view.rot || 0; })()");
  ok("the view is rotated by the drawing's own angle", Math.abs(Number(rot) - 20 * Math.PI / 180) < 0.03, "rot = " + rot);
  const coords = await E(`(function(){ try { var a = S2W([100,100]), b = W2S([0,0]);
      return JSON.stringify({same: Math.abs(b[0]-view.ox)<1e-6 && Math.abs(b[1]-view.oy)<1e-6, s2w: a}); } catch(e){ return 'ERR:'+e.message; } })()`);
  ok("screen and world still map exactly onto each other", /"same":true/.test(String(coords)), String(coords));
  const drawnAfter = await E("(function(){ _sceneCache.valid=false; draw(true); return JSON.stringify({n: drawStat.n, cull: drawStat.cull, s: view.s}); })()");
  const A = JSON.parse(String(drawnBefore)), B = JSON.parse(String(drawnAfter));
  ok("every entity is still drawn after the turn (nothing culled away)", B.n >= A.n && B.n >= 20, "before " + JSON.stringify(A) + " after " + JSON.stringify(B));
  const back = await E("(function(){ try { var r = planToggle(); return JSON.stringify({r: r, rot: view.rot || 0}); } catch(e){ return 'ERR:'+e.message; } })()");
  ok("one tap returns to world orientation", /"rot":0/.test(String(back)), String(back));

  await E("(function(){ try { [].forEach.call(document.querySelectorAll('button'), function(b){ if (/لاحق/.test(b.textContent||'')) b.click(); }); [].forEach.call(document.querySelectorAll('body > div'), function(e){ var t=(e.textContent||''); if (e.offsetWidth>300 && e.offsetHeight>300 && /OSACAD/.test(t) && t.length<400) e.remove(); }); return 1; } catch(e){ return 'ERR'; } })()");
  await sleep(600);
  if (SHOT) {
    await E("(function(){ try { _sceneCache.valid=false; draw(true); } catch(e){} return 1; })()");
    await sleep(400);
    const r0 = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(SHOT.replace(/\.png$/, "-world.png"), Buffer.from(r0.result.data, "base64"));
    await E("(function(){ try { planToggle(); _sceneCache.valid=false; draw(true); return 1; } catch(e){ return 'ERR'; } })()");
    await sleep(500);
    const r = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(SHOT, Buffer.from(r.result.data, "base64"));
    console.log("shots " + SHOT + " and " + SHOT.replace(/\.png$/, "-world.png"));
  }
  console.log(bad ? bad + " PLAN check(s) failed" : "all PLAN checks pass");
  try { ws.close(); } catch (e) { } try { ch.kill(); } catch (e) { } try { srv.kill(); } catch (e) { }
  process.exit(bad ? 1 : 0);
})();
