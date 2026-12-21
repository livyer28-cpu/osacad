// Window / crossing selection: a visible box while the finger drags, window for left-to-right (everything inside),
// crossing for right-to-left (anything touched), ESC cancels, the count reaches the status line.
const { spawn } = require("child_process"); const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21900 + (process.pid % 300);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profbs_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(((d.params.exceptionDetails.exception && d.params.exceptionDetails.exception.description) || d.params.exceptionDetails.text || "").split("\n")[0]); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text).slice(0, 300); return r.result ? r.result.value : undefined; };
  const ok = (n, c, x) => { console.log((c ? "PASS " : "FAIL ") + n + (x ? " :: " + String(x).slice(0, 300) : "")); if (!c) process.exitCode = 1; };
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/downloads/" + n, Buffer.from(r.result.data, "base64")); };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);
  await E("(function(){const b=[...document.querySelectorAll('*')].filter(e=>/^(تمام|بعدين|تم)$/.test((e.textContent||'').trim())&&e.children.length===0&&e.getBoundingClientRect().width>0);b.forEach(t=>{try{(t.closest('button,.btn')||t).click()}catch(e){}});return 1})()"); await sleep(300);

  await E("(function(){APP.doc.ents.length=0;\n    const add=(t,o)=>APP.doc.add(Object.assign({t:t,layer:'0'},o));\n    add('LINE',{a:[0,0],b:[20,0]}); add('LINE',{a:[0,10],b:[20,10]}); add('LINE',{a:[0,20],b:[20,20]});\n    add('CIRCLE',{c:[60,10],r:15}); add('TEXT',{p:[5,30],h:3,s:'SITE'});\n    APP.ACT.fit(); return APP.doc.ents.length})()");
  await sleep(500);

  const drag = async (x0, y0, x1, y1, esc, hold) => {
    await E("window.__d=" + JSON.stringify({ x0, y0, x1, y1, esc: !!esc, hold: !!hold }));
    return await E(`(async function(){
      const D=window.__d, cv=document.getElementById('cv'), r=cv.getBoundingClientRect();
      /* 0.31.201 (his instruction): a bare one-finger drag pans the drawing; the box only starts after «تحديد» is pressed,
         so every box in this test arms the mode first and the mode clears itself once a selection is made. */
      /* 0.31.249: the «تحديد» button and its armed mode were removed in 0.31.211 (his instruction), so the box is opened by
         double tap now. The test arms it through the current entry point: boxOpen(), read back by window.__boxLiveState(). */
      if(!window.__boxLiveState()) boxOpen();
      const ev=(t,x,y)=>cv.dispatchEvent(new PointerEvent(t,{pointerId:3,pointerType:'touch',clientX:r.left+x,clientY:r.top+y,bubbles:true,cancelable:true,isPrimary:true}));
      ev('pointerdown',D.x0,D.y0); await new Promise(r=>setTimeout(r,40));
      for(let i=1;i<=6;i++){ ev('pointermove',D.x0+(D.x1-D.x0)*i/6,D.y0+(D.y1-D.y0)*i/6); await new Promise(r=>setTimeout(r,25)); }
      await new Promise(r=>setTimeout(r,60));
      const mid={sel:APP.sel.size,msg:document.getElementById('msg').textContent};
      if(D.esc){ window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true})); await new Promise(r=>setTimeout(r,80)); }
      if(D.hold){ window.__held={x:D.x1,y:D.y1}; return JSON.stringify({held:true,sel:APP.sel.size}); }
      ev('pointerup',D.x1,D.y1); await new Promise(r=>setTimeout(r,150));
      return JSON.stringify({mid:mid,sel:APP.sel.size,msg:document.getElementById('msg').textContent});
    })()`);
  };
  const toS = async (x, y) => await E(`(function(){const p=W2S([${x},${y}]);return p?JSON.stringify([p[0],p[1]]):'none'})()`);
  const p1 = JSON.parse(String(await toS(-10, -10))), p2 = JSON.parse(String(await toS(40, 40)));
  await E("APP.setTool('SELECT');1"); await sleep(200);
  await drag(p1[0], p1[1], p2[0], p2[1], false, true); await sleep(250);
  await shot("box-window-drag.png");
  await E("(function(){const cv=document.getElementById('cv'),r=cv.getBoundingClientRect();const h=window.__held;cv.dispatchEvent(new PointerEvent('pointerup',{pointerId:3,pointerType:'touch',clientX:r.left+h.x,clientY:r.top+h.y,bubbles:true,cancelable:true}));return 1})()");
  await sleep(250);
  const win = { sel: await E("APP.sel.size"), msg: await E("document.getElementById('msg').textContent") };
  await shot("box-window.png");
  ok("left-to-right selects only what is fully inside", win.sel === 4, JSON.stringify(win));
  ok("the status line reports the count and the kind", /تم تحديد 4/.test(win.msg), win.msg);

  await E("APP.sel.clear();APP.draw();1"); await sleep(150);
  await drag(p2[0], p2[1], p1[0], p1[1], false, true); await sleep(250);
  await shot("box-crossing-drag.png");
  await E("(function(){const cv=document.getElementById('cv'),r=cv.getBoundingClientRect();const h=window.__held;cv.dispatchEvent(new PointerEvent('pointerup',{pointerId:3,pointerType:'touch',clientX:r.left+h.x,clientY:r.top+h.y,bubbles:true,cancelable:true}));return 1})()");
  await sleep(250);
  const cross = { sel: await E("APP.sel.size"), msg: await E("document.getElementById('msg').textContent") };
  await shot("box-crossing.png");
  ok("right-to-left also catches what the box only touches", cross.sel >= 4, JSON.stringify(cross));

  await E("APP.sel.clear();APP.draw();1"); await sleep(150);
  const esc = JSON.parse(String(await drag(p1[0], p1[1], p2[0], p2[1], true)));
  ok("ESC cancels the box without selecting", esc.sel === 0, JSON.stringify(esc));

  const big = await E(`(async function(){APP.doc.ents.length=0;
    for(let i=0;i<50000;i++){const x=(i%500)*10,y=Math.floor(i/500)*10;APP.doc.add({t:'LINE',a:[x,y],b:[x+8,y+8],layer:'0'});}
    APP.ACT.fit(); await new Promise(r=>setTimeout(r,300)); const cv=document.getElementById('cv'), r=cv.getBoundingClientRect();
    const ev=(t,x,y)=>cv.dispatchEvent(new PointerEvent(t,{pointerId:5,pointerType:'touch',clientX:r.left+x,clientY:r.top+y,bubbles:true,cancelable:true,isPrimary:true}));
    APP.setTool('SELECT'); await new Promise(r=>setTimeout(r,200));
    const t0=performance.now(); ev('pointerdown',40,60); ev('pointermove',120,160); ev('pointermove',300,420); await new Promise(r=>setTimeout(r,60));
    const midMs=Math.round(performance.now()-t0);
    const t1=performance.now(); ev('pointerup',300,420); await new Promise(r=>setTimeout(r,120));
    return JSON.stringify({midMs:midMs,releaseMs:Math.round(performance.now()-t1),sel:APP.sel.size,msg:document.getElementById('msg').textContent.slice(0,60)});
  })()`);
  const BIG = JSON.parse(String(big));
  ok("with 50k objects the box release still selects quickly", BIG.releaseMs < 400 && BIG.sel > 0, big);
  console.log("MEASURE box with 50k: drag=" + BIG.midMs + "ms release=" + BIG.releaseMs + "ms selected=" + BIG.sel);
  ok("no page errors", errs.filter(x => !/setPointerCapture/.test(String(x))).length === 0, errs.slice(0, 2).join(" | "));
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
