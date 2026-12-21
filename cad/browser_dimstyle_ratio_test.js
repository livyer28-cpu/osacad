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
  const pre = "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');localStorage.removeItem('osacad_dimstyle');";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);

  // the three dimension styles measured from his own plan (plan-osama-ac1032.dwg)
  const styles = [
    { name: "MBS-25", txt: 190, scale: 0.25, asz: 190, gap: 100, exo: 50, exe: 50, want: 47.5 },
    { name: "Standard", txt: 50, scale: 1, asz: 0.18, gap: 0.09, exo: 0.0625, exe: 0.18, want: 50 },
    { name: "DIM 1-40", txt: 60, scale: 1, asz: 40, gap: 40, exo: 40, exe: 40, want: 60 }
  ];
  const out = JSON.parse(await E("(function(){ var res=[]; try{ " + JSON.stringify(styles) + ".forEach(function(s){ doc.xraw={blocks:[],dimstyles:[{name:s.name,pairs:[[140,String(s.txt)],[40,String(s.scale)],[41,String(s.asz)],[42,String(s.exo)],[44,String(s.exe)],[147,String(s.gap)]]}]}; var hs=[]; [0.1,0.4].forEach(function(z){ doc.ents.length=0; doc.layers['WALLS']={color:7}; doc.cur='WALLS'; doc.insunits=4; doc.add({t:'LINE',a:[0,0],b:[3300,0]}); view.s=z; var ids=doc.dimAligned([0,0],[3300,0],-400); var tid=ids[ids.length-1]; var e=doc.ents.find(function(x){return x.id===tid;}); hs.push(e.h); }); res.push({name:s.name, txt:s.txt, scale:s.scale, want:s.want, got:hs, same:hs[0]===hs[1]}); }); }catch(e){ return JSON.stringify({err:e.message}); } return JSON.stringify(res); })()"));
  let okAll = true;
  out.forEach(r => {
    const pass = Math.abs(r.got[0] - r.want) < 0.01 && r.same;
    if (!pass) okAll = false;
    ok(r.name + ": stored text height " + r.got.join("/") + " at zoom 0.1/0.4, want " + r.want + " (ratio " + (100 * r.want / 3300).toFixed(2) + "% of the 3300 room)", pass);
  });
  ok("every style: stored value x DIMSCALE applied exactly once, and identical at both zooms", okAll);
  ok("no page errors", errs.length === 0);
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
