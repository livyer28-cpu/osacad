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
  const pre = "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('bldgen_joy','1');";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);
  ok("the joystick is gone, so nothing can force the row on", (await E("typeof joyAngleMode")) === "undefined");

  const ask = async kind => {
    const r = await E("(function(){ try{ if(typeof lispPend!=='undefined'&&lispPend){lispAnswer({cancel:true});} }catch(e){} window.__pr=lispAsk({kind:'" + kind + "',msg:'Enter a value:'}); window.__pr.catch(function(){}); try{draw();}catch(e){} var el=document.getElementById('joyp'); var vis=el?el.style.display:''; var L=el?el.querySelector('#joylen'):null; var m=el?el.querySelector('#joym'):null; var p1=el?el.querySelector('#joyp1'):null; var av=el?el.querySelector('#joyangv'):null; return JSON.stringify({vis:vis,L:L?L.style.display:'',m:m?m.style.display:'',p1:p1?p1.style.display:'',av:av?av.style.display:'',am:(typeof joyAngleMode==='function'?!!joyAngleMode():false),bar:!!document.getElementById('lispbar')}); })()");
    return JSON.parse(r);
  };

  let o = await ask("real");
  ok("a getreal prompt hides the length/angle row (" + JSON.stringify(o) + ")", o.vis === "none" && o.am === false);
  ok("the LISP prompt bar itself is shown instead", o.bar === true);

  o = await ask("kword");
  ok("a getkword prompt hides the row too", o.vis === "none" && o.am === false);

  o = await ask("entsel");
  ok("an entsel prompt hides the row", o.vis === "none");

  o = await ask("dist");
  ok("a distance prompt keeps the length box only, no degrees (" + JSON.stringify(o) + ")", o.vis === "flex" && o.L !== "none" && o.m === "none" && o.p1 === "none" && o.av === "none");

  o = await ask("angle");
  ok("an angle prompt keeps the degrees and drops L (" + JSON.stringify(o) + ")", o.vis === "flex" && o.L === "none" && o.m !== "none" && o.p1 !== "none");

  const back = await E("(function(){ try{lispAnswer({cancel:true});}catch(e){} try{setTool('LINE');}catch(e){} try{draw();}catch(e){} var el=document.getElementById('joyp'); return JSON.stringify({vis:el?el.style.display:'',L:el&&el.querySelector('#joylen')?el.querySelector('#joylen').style.display:'',m:el&&el.querySelector('#joym')?el.querySelector('#joym').style.display:''}); })()");
  const ob = JSON.parse(back);
  ok("after the prompt with LINE running and no base point: length box only, no degrees (" + JSON.stringify(ob) + ")", ob.vis === "flex" && ob.L !== "none" && ob.m === "none");


  // his rule, four states: distance, orienting, step ended, panel open, command completed
  const st = async (fn) => JSON.parse(await E(`(function(){ try{ ${fn} }catch(e){} var el=document.getElementById('joyp'); return JSON.stringify({vis:el?el.style.display:'', L:el&&el.querySelector('#joylen')?el.querySelector('#joylen').style.display:'', m:el&&el.querySelector('#joym')?el.querySelector('#joym').style.display:''}); })()`));
  await E("try{lispAnswer({cancel:true});}catch(e){} setTool('LINE'); pts=[]; draw(); 1");
  const a1 = await st("draw();");
  ok("drawing a distance: the length box shows, no degrees (" + JSON.stringify(a1) + ")", a1.vis === "flex" && a1.L !== "none" && a1.m === "none");
  const a2 = await st("pts=[[0,0],[1,1]]; draw();");
  ok("while orienting: the angle appears with the length (" + JSON.stringify(a2) + ")", a2.vis === "flex" && a2.L !== "none" && a2.m !== "none");
  const a3 = await st("pts=[]; draw();");
  ok("when that step ends the angle is gone, length stays for the running command (" + JSON.stringify(a3) + ")", a3.vis === "flex" && a3.L !== "none" && a3.m === "none");
  const a4 = await st("APP.ACT.boq(); draw();");
  ok("a panel takes the screen: nothing of the row shows (" + JSON.stringify(a4) + ")", a4.vis === "none");
  await E("try{document.getElementById('tkp').remove();}catch(e){} 1");
  const a5 = await st("setTool('SELECT'); pts=[]; draw();");
  ok("the command is over: the row is gone with no tap (" + JSON.stringify(a5) + ")", a5.vis === "none");

  ok("no page errors", errs.length === 0);
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
