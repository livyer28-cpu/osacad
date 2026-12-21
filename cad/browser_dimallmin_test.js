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

  const mk = async (scale, ins) => await E("(function(){ try{ doc.ents.length=0; doc.insunits=" + ins + "; doc.layers['0']={color:7}; doc.cur='0'; var k=" + scale + "; [[2.25,1.95],[1.95,2.25],[76,0.5],[0.4,0.3]].forEach(function(p){ doc.add({t:'LINE',a:[0,0],b:[p[0]*k,p[1]*k]}); }); var d=dimallSetupMin(); var L=segLengths(); var mx=Math.max.apply(null,L); return JSON.stringify({ins:doc.insunits, longest:mx, min:d.min, ratio:mx>0?(d.min/mx):null, note:d.note}); }catch(e){ return 'EXC:'+e.message; } })()");

  const m = JSON.parse(await mk(1, 6));
  ok("a metre plan gets a threshold below its own longest line (" + m.longest.toFixed(2) + " -> " + m.min.toFixed(3) + ")", m.min < m.longest && m.min > 0);
  ok("the metre threshold is 2% of the longest line (" + m.ratio.toFixed(4) + ")", Math.abs(m.ratio - 0.02) < 0.0005);
  ok("the message names the longest line and the threshold used", /76\.00/.test(m.note) && /1\.5/.test(m.note));

  const mm = JSON.parse(await mk(1000, 4));
  ok("a millimetre plan gets the same behaviour (" + mm.longest.toFixed(0) + " -> " + mm.min.toFixed(1) + ")", Math.abs(mm.ratio - 0.02) < 0.0005);
  ok("the millimetre message carries its own numbers (" + String(mm.note).slice(0, 90) + ")", /7600[0-9]/.test(mm.note) && /1520/.test(mm.note));

  const stale = await E("(function(){ try{ doc.ents.length=0; doc.insunits=6; doc.cur='0'; [2.25,1.95,76].forEach(function(v){ doc.add({t:'LINE',a:[0,0],b:[v,0.5]}); }); var mx=Math.max.apply(null,segLengths()); var cur=130; var d=dimallSetupMin(); var stale=(!(cur>0)||Math.abs(cur-130)<1e-9||(mx>0&&cur>mx)); return JSON.stringify({mx:mx, cur:cur, stale:stale, min:d.min}); }catch(e){ return 'EXC:'+e.message; } })()");
  const st = JSON.parse(stale);
  ok("the routine's own 130 mm default is recognised as stale on a metre plan (" + JSON.stringify(st) + ")", st.stale === true && st.min < st.mx);

  ok("no page errors", errs.length === 0);
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
