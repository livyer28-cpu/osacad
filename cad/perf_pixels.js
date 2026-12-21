// 0.31.253: pixel proof that a drawing-code change paints exactly the same thing.
// Builds one deterministic drawing (lines, circles, text, a dimension, a block), then hashes the canvas after each of
// five draw paths. Run before and after the change; the five hashes must be identical.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 26200 + (process.pid % 200);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/px_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || ""); return r.result ? r.result.value : undefined; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(3000);

  console.log(await E(`(function(){
    doc.ents.length=0; doc.undoS=[]; doc.layers={'0':{color:7}}; doc.cur='0';
    for(let i=0;i<400;i++){ const x=(i%20)*160, y=Math.floor(i/20)*120;
      doc.add({t:'LINE',a:[x,y],b:[x+120,y],layer:'0'});
      if(i%2===0) doc.add({t:'CIRCLE',c:[x+60,y+40],r:18,layer:'0'});
      if(i%5===0) doc.add({t:'TEXT',p:[x+8,y+28],h:2.5,s:'R'+i,layer:'0'}); }

    doc._v=(doc._v||0)+1; fit(1);
    // 64-bit FNV-1a over the canvas pixels: equal hash + equal length = the same picture
    window.__hash = function(){ const u=cv.toDataURL(); let h=0xcbf29ce484222325n; const P=0x100000001b3n, M=(1n<<64n)-1n;
      for(let i=0;i<u.length;i++){ h=(h^BigInt(u.charCodeAt(i)))*P & M; } return u.length+':'+h.toString(16); };
    return 'built '+doc.ents.length; })()`));

  const cases = [
    ["full redraw (fit)", `(function(){ fit(1); drawBaseScene(); return __hash(); })()`],
    ["same-view blit", `(function(){ draw(); return __hash(); })()`],
    ["pan band frame", `(function(){ view.ox-=24; draw(); return __hash(); })()`],
    ["pan band frame 2", `(function(){ view.ox-=24; view.oy-=18; draw(); return __hash(); })()`],
    ["zoom step", `(function(){ view.s*=1.35; draw(); return __hash(); })()`],
    ["full redraw again", `(function(){ fit(1); drawBaseScene(); return __hash(); })()`]
  ];
  for (const [n, js] of cases) console.log(n.padEnd(20), await E(js));
  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
