// 0.31.253 measurement: where the frame time actually goes on the 6,944-entity drawing.
// Same page that ships in the APK, headless Chrome 412x915 @2x, CPU throttled 6x (same method as docs/perf-baseline-0.31.246.md).
// Per interaction: draw() count, frame ms (median / max), and the time spent inside each canvas op plus getBoundingClientRect.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 25900 + (process.pid % 300);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profph_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || ""); return r.result ? r.result.value : undefined; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Emulation.setCPUThrottlingRate", { rate: 6 });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(3000);

  // the 6,944-entity drawing: built with doc.add (doc.line snapshots undo and would hang the probe)
  console.log(await E(`(function(){ doc.ents.length=0; doc.undoS=[]; doc.layers={'0':{color:7}}; doc.cur='0';
    for (let i=0;i<3000;i++){ const x=(i%60)*120, y=Math.floor(i/60)*90; doc.add({t:'LINE',a:[x,y],b:[x+100,y],layer:'0'});
      if(i%3===0){ doc.add({t:'CIRCLE',c:[x+50,y+30],r:12,layer:'0'}); }
      if(i%6===0){ doc.add({t:'TEXT',p:[x+10,y+20],h:2.5,s:'R'+(i%20),layer:'0'}); } }
    let k=0; while(doc.ents.length<6944){ const x=(k%40)*180, y=Math.floor(k/40)*140; doc.add({t:'LINE',a:[x,y],b:[x+140,y+90],layer:'0'}); k++; }
    doc._v=(doc._v||0)+1; fit(1); draw(true);
    return JSON.stringify({entities:doc.ents.length}); })()`));

  // instrument draw() and the canvas ops it spends time in
  console.log(await E(`(function(){
    window.__P = null; const Z = () => { window.__P = { draw:0, ms:[], clear:[0,0], img:[0,0], stroke:[0,0], fill:[0,0], text:[0,0], path:[0,0], bcr:[0,0], bands:0, full:0, same:0 }; };
    Z(); window.__reset = Z;
    const wrap = (obj, name, key) => { const o = obj[name].bind(obj); obj[name] = function(){ const t=performance.now(); const r=o.apply(obj, arguments); const P=window.__P; if(P){ P[key][0]++; P[key][1]+=performance.now()-t; } return r; }; };
    wrap(cx,'clearRect','clear'); wrap(cx,'drawImage','img'); wrap(cx,'stroke','stroke'); wrap(cx,'fill','fill'); wrap(cx,'fillText','text'); wrap(cx,'beginPath','path');
    const ob = cv.getBoundingClientRect.bind(cv); cv.getBoundingClientRect = function(){ const t=performance.now(); const r=ob(); const P=window.__P; if(P){ P.bcr[0]++; P.bcr[1]+=performance.now()-t; } return r; };
    const od = draw; window.draw = function(f){ const t0=performance.now(); const r=od(f); const P=window.__P;
      if(P){ P.draw++; P.ms.push(+(performance.now()-t0).toFixed(2));
        try{ if(drawStat.bands>0)P.bands++; else if(drawStat.n===0&&drawStat.cull===0)P.same++; else P.full++; }catch(e){} }
      return r; };
    return "instrumented"; })()`));

  const stats = () => `(function(){const P=window.__P;const s=P.ms.slice().sort((a,b)=>a-b);const md=s.length?s[Math.floor(s.length/2)]:0;
    return JSON.stringify({draw:P.draw, median:md, max:s.length?s[s.length-1]:0, total:+P.ms.reduce((a,b)=>a+b,0).toFixed(1),
      clear:P.clear[0]+'/'+P.clear[1].toFixed(1)+'ms', img:P.img[0]+'/'+P.img[1].toFixed(1)+'ms', stroke:P.stroke[0]+'/'+P.stroke[1].toFixed(1)+'ms',
      fill:P.fill[0]+'/'+P.fill[1].toFixed(1)+'ms', fillText:P.text[0]+'/'+P.text[1].toFixed(1)+'ms', beginPath:P.path[0]+'/'+P.path[1].toFixed(1)+'ms',
      getBCR:P.bcr[0]+'/'+P.bcr[1].toFixed(1)+'ms', branch:'same:'+P.same+' band:'+P.bands+' full:'+P.full});})()`;
  const step = async (name, js, waitMs) => {
    await E("__reset();1");
    await E(js);
    await sleep(waitMs || 150);
    console.log(name.padEnd(26), await E(stats()));
  };

  await step("tap empty area", "tap([30,700]);1");
  await step("tap on an object", "tap([W2S(doc.ents[0].a)[0], W2S(doc.ents[0].a)[1]]);1");
  await step("pan: 10 frames", `(function(){ for(let i=0;i<10;i++){ view.ox -= 6; draw(); } return 1; })()`);
  await step("zoom: 3 frames", `(function(){ for(let i=0;i<3;i++){ view.s *= 1.2; draw(); } return 1; })()`);
  await step("redraw, nothing changed", `(function(){ draw(); return 1; })()`);
  await step("full redraw (force)", `(function(){ draw(true); return 1; })()`);

  // a real touch drag through the input pipeline, so frame coalescing counts too
  await E("__reset();1");
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 200, y: 500 }] });
  for (let i = 0; i < 24; i++) { await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: 200 - i * 3, y: 500 - i * 2 }] }); await sleep(16); }
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  await sleep(250);
  console.log("touch drag: 24 moves".padEnd(26), await E(stats()));

  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
