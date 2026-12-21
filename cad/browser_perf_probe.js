// Baseline measurement for his report («زمن تأخير الأمر ٥ ثواني»): how long a full redraw, a pick (snap search) and a
// one-finger pan frame take on a drawing of 6944 entities, which is the size of the drawing on his phone.
// Prints one line per measurement; the numbers are the "before" for the optimisation work.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 29000 + (process.pid % 500);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profp_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);
  // a drawing the size of his: 6944 entities
  const built = await E(`(function(){try{
    doc.ents.length=0; doc.layers={0:{col:'#fff'},WALL:{col:'#9cf'},DIM:{col:'#fc9'}};
    for(let i=0;i<6944;i++){const x=(i%83)*12, y=Math.floor(i/83)*12; const L=i%3;
      if(L===0) doc.line([x,y],[x+10,y],'WALL'); else if(L===1) doc.line([x,y],[x,y+10],'WALL'); else doc.line([x,y],[x+10,y+10],'0');}
    fit(); draw(); return doc.ents.length}catch(e){return 'EXC:'+e.message}})()`);
  console.log("entities:", built);
  const bench = async (label, expr, n) => {
    const r = await E(`(function(){try{const t=[];for(let i=0;i<${n};i++){const a=performance.now();${expr};t.push(performance.now()-a)}t.sort((x,y)=>x-y);return JSON.stringify({med:+t[Math.floor(t.length/2)].toFixed(2),p90:+t[Math.floor(t.length*0.9)].toFixed(2),max:+t[t.length-1].toFixed(2)})}catch(e){return 'EXC:'+e.message}})()`);
    console.log(label.padEnd(34), r);
  };
  await bench("full redraw draw()", "draw()", 7);
  await bench("pick() one point", "pick([200,400])", 9);
  await bench("snap search at a point", "try{snapPt([200,400],null)}catch(e){}", 9);
  await bench("pan frame (view.ox+=6; draw())", "view.ox+=6;draw()", 9);
  await bench("add one line + draw", "doc.line([0,0],[5,5],'0');draw()", 5);
  await bench("selectWindow (box over all)", "doc.selectWindow([-1e6,-1e6],[1e6,1e6],'window')", 5);
  const mem = await E("JSON.stringify({heap:performance.memory?Math.round(performance.memory.usedJSHeapSize/1048576):null,nodes:document.getElementsByTagName('*').length})");
  console.log("memory:", mem);
  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1) });
