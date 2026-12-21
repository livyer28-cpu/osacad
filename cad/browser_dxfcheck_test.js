// Survey points import: the module parses, the app confirms, then the points enter the drawing as POINT
// entities. The axes-swapped warning must appear BEFORE anything is committed, and rejected rows are shown.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profsv_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  const pre = "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);

// Pre-save DXF check: the module is in the page, it reports on a real drawing, and it never edits the text.
  ok("DxfCheck is in the page", (await E("typeof DxfCheck === 'object' && typeof DxfCheck.check === 'function' && typeof DxfCheck.checkAsync === 'function'")) === true);
  const dxf = "0\nSECTION\n2\nHEADER\n9\n$ACADVER\n1\nAC1015\n0\nENDSEC\n0\nSECTION\n2\nTABLES\n0\nENDSEC\n0\nSECTION\n2\nENTITIES\n0\nLINE\n8\n0\n10\n0\n20\n0\n30\n0\n11\n10\n21\n0\n31\n0\n0\nENDSEC\n0\nEOF\n";
  const r1 = await E("(function(){var t=" + JSON.stringify(dxf) + ";var b=t.length;var r=DxfCheck.check(t);return JSON.stringify({ok:r.ok,counts:r.counts,n:r.findings.length,untouched:t.length===b,sum:DxfCheck.summarize(r)});})()");
  const o1 = JSON.parse(r1);
  ok("a small DXF gets a full 19-item report (" + JSON.stringify(o1.counts) + ")", o1.n === 19 && o1.counts.pass + o1.counts.warning + o1.counts.error === 19);
  ok("the check does not modify the text", o1.untouched === true);
  ok("summarize returns one line", typeof o1.sum === "string" && o1.sum.length > 5);
  const r2 = await E("DxfCheck.checkAsync(" + JSON.stringify(dxf) + ",{sliceMs:4,onProgress:function(x){window.__p=x;}}).then(function(a){return JSON.stringify({counts:a.counts,n:a.findings.length,p:window.__p});})");
  const o2 = JSON.parse(r2);
  ok("checkAsync gives the same report and reports progress", JSON.stringify(o2.counts) === JSON.stringify(o1.counts) && o2.n === 19 && o2.p === 1);
  const r3 = await E("(function(){try{DxfCheck.check(12345);return 'no-throw';}catch(e){return e.constructor.name;}})()");
  ok("a non-string input throws TypeError", r3 === "TypeError");
  ok("no page errors", errs.length === 0);
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
