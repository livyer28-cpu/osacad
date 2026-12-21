// RC87 point text: the shared parser wired into the command bar. Absolute 300,200; relative @10,20;
// polar @300<45; Arabic/Persian digits; the Arabic decimal mark; unit suffixes; Z; and the parser's own
// error codes shown instead of a silent nothing. Anything without a comma, a < or a leading @ keeps the
// old path, so a typed length behaves exactly as before.
const { spawn } = require("child_process");
const PROF = "/tmp/prof_pt_" + process.pid + Date.now(), URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  const pre = "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('bldgen_joy','0');";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: URL }); await sleep(2600);
  const close = async () => { try { ch.kill("SIGKILL"); } catch (e) { } try { require("fs").rmSync(PROF, { recursive: true, force: true }); } catch (e) { } };
  ok("the parser is in the page", (await E("typeof OsaPointParser === 'object' && typeof OsaPointParser.parseText === 'function'")) === true);

  const type = async t => { await E("(()=>{const i=document.getElementById('cmd');i.value=" + JSON.stringify(t) + ";document.getElementById('run').click();return 1})()"); await sleep(120); };
  const fresh = async () => { await E("(()=>{const d=APP.doc;while(d.ents.length>0)d.ents.pop();APP.setTool('LINE');APP.draw();return 1})()"); await sleep(100); };
  const pts = async () => E("pts.length");
  const lastPt = async () => E("pts.length ? pts[pts.length-1].slice() : null");
  const lastLine = async () => E("(()=>{const e=APP.doc.ents[APP.doc.ents.length-1];return e&&e.t==='LINE'?{a:e.a,b:e.b}:null})()");

  await E("(()=>{APP.doc.insunits = 6;return 1})()");
  await fresh(); await type("300,200");
  ok("absolute 300,200 places the first point exactly (" + JSON.stringify(await lastPt()) + ")", JSON.stringify(await lastPt()) === JSON.stringify([300, 200]));

  await type("350,200");
  const l1 = await lastLine();
  ok("a second absolute point draws the line at exactly those numbers", l1 && Math.abs(l1.a[0] - 300) < 1e-9 && Math.abs(l1.b[0] - 350) < 1e-9);

  await fresh(); await type("100,100"); await type("@10,20");
  ok("relative @10,20 lands 10,20 from the last point (" + JSON.stringify(await lastPt()) + ")", JSON.stringify(await lastPt()) === JSON.stringify([110, 120]));

  await fresh(); await type("0,0"); await type("@300<45");
  const pol = await lastPt(), ex = 300 * Math.SQRT1_2;
  ok("polar @300<45 lands 300 at 45 degrees (" + JSON.stringify(pol) + ")", pol && Math.abs(pol[0] - ex) < 1e-9 && Math.abs(pol[1] - ex) < 1e-9);

  await fresh(); await type("٣٠٠,٢٠٠");
  ok("Arabic digits ٣٠٠,٢٠٠ are read as 300,200 (" + JSON.stringify(await lastPt()) + ")", JSON.stringify(await lastPt()) === JSON.stringify([300, 200]));

  await fresh(); await type("12٫5,7٫25");
  ok("the Arabic decimal mark 12٫5,7٫25 is read as 12.5,7.25 (" + JSON.stringify(await lastPt()) + ")", JSON.stringify(await lastPt()) === JSON.stringify([12.5, 7.25]));

  await E("(()=>{APP.doc.insunits = 6;return 1})()");
  await fresh(); await type("3m,2m");
  ok("with the drawing in metres, 3m,2m is 3,2 (" + JSON.stringify(await lastPt()) + ")", JSON.stringify(await lastPt()) === JSON.stringify([3, 2]));
  await E("(()=>{APP.doc.insunits = 4;return 1})()");
  await fresh(); await type("3m,2m");
  ok("with the drawing in mm, 3m,2m is 3000,2000 (" + JSON.stringify(await lastPt()) + ")", JSON.stringify(await lastPt()) === JSON.stringify([3000, 2000]));

  await E("(()=>{APP.doc.insunits = 6;return 1})()");
  await fresh(); await type("1,2,3");
  const zmsg = await E("document.getElementById('msg').textContent");
  ok("an explicit Z is accepted and reported (" + JSON.stringify(await lastPt()) + ", msg " + JSON.stringify(zmsg) + ")", JSON.stringify(await lastPt()) === JSON.stringify([1, 2]) && /Z\s*3/.test(zmsg || ""));

  await fresh(); await type("1,2,3,4");
  const bad = await E("document.getElementById('msg').textContent");
  ok("four components are refused with the parser's code (" + JSON.stringify(bad) + ")", /TOO_MANY_COMPONENTS/.test(bad || "") && (await pts()) === 0);

  await fresh(); await type("@10,20");
  const nobase = await E("document.getElementById('msg').textContent");
  ok("a relative point with no base point says so (" + JSON.stringify(nobase) + ")", /BASE_POINT_REQUIRED/.test(nobase || "") && (await pts()) === 0);

  await fresh(); await type("3.5");
  const plain = await E("document.getElementById('msg').textContent");
  ok("a plain number keeps the old path: no point placed, no point error (" + JSON.stringify(plain) + ")", (await pts()) === 0 && !/TOO_MANY|BASE_POINT|ptBad|الصيغة/.test(plain || ""));

  await fresh(); await type("LINE");
  ok("a command name still runs as a command", /LINE|خط/i.test((await E("document.getElementById('msg').textContent")) || "") || (await E("APP.tool")) === "LINE");

  ok("no page errors during the run", errs.length === 0);
  await close();
  process.exit(process.exitCode || 0);
})();
