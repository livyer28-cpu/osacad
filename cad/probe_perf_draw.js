// 0.31.253 measurement: what actually runs per interaction on the big drawing. Counts, not opinions.
// Per interaction it reports: how many times draw() runs, how many full clearRect calls, how many measureText calls, and
// how long the drawing work took. Same page that goes in the APK.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 25800 + (process.pid % 300);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profperf_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || ""); return r.result ? r.result.value : undefined; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);

  // the 6,944-entity drawing, built with doc.add directly (doc.line snapshots undo and would hang the probe)
  console.log(await E(`(function(){ doc.ents.length=0; doc.undoS=[]; doc.layers={'0':{color:7}}; doc.cur='0';
    let n=0; for (let i=0;i<3000;i++){ const x=(i%60)*120, y=Math.floor(i/60)*90; doc.add({t:'LINE',a:[x,y],b:[x+100,y],layer:'0'}); n++;
      if(i%3===0){ doc.add({t:'CIRCLE',c:[x+50,y+30],r:12,layer:'0'}); n++; }
      if(i%6===0){ doc.add({t:'TEXT',p:[x+10,y+20],h:2.5,s:'R'+(i%20),layer:'0'}); n++; } }
    doc._v=(doc._v||0)+1; fit(1); draw(true);
    return JSON.stringify({entities:doc.ents.length, build:n}); })()`));

  // instrument: count draw(), clearRect and measureText, and time the drawing work
  console.log(await E(`(function(){
    window.__M = { draw:0, clear:0, measure:0, t:0 };
    const od = draw; window.draw = function(f){ const t0=performance.now(); const r=od(f); window.__M.draw++; window.__M.t += performance.now()-t0; return r; };
    const oc = cx.clearRect.bind(cx); cx.clearRect = function(a,b,c,d){ window.__M.clear++; return oc(a,b,c,d); };
    const om = cx.measureText.bind(cx); cx.measureText = function(s){ window.__M.measure++; return om(s); };
    const reset = () => { window.__M = { draw:0, clear:0, measure:0, t:0 }; };
    window.__reset = reset;
    return "instrumented"; })()`));

  const step = async (name, js, waitMs) => {
    await E("__reset();1");
    const r = await E(js);
    await sleep(waitMs || 120);
    const m = await E("JSON.stringify(window.__M)");
    console.log(name.padEnd(22), m, r && String(r).slice(0, 80) !== "undefined" ? "" : "");
  };

  await step("one tap (empty)", "tap([30,700]);1");
  await step("one tap (on an object)", "tap([W2S(doc.ents[0].a)[0], W2S(doc.ents[0].a)[1]]);1");
  await step("pan: 10 moves", `(function(){ for(let i=0;i<10;i++){ view.ox -= 6; draw(); } return 1; })()`);
  await step("zoom: 3 steps", `(function(){ for(let i=0;i<3;i++){ view.s *= 1.2; draw(); } return 1; })()`);
  await step("redraw, nothing changed", `(function(){ draw(); return 1; })()`);
  await step("open the More sheet", "openMoreMenu();1", 250);
  await step("close it", "(window.__back&&window.__back());1", 250);

  console.log("drawStat after a pan frame:", await E("JSON.stringify(drawStat)"));
  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
