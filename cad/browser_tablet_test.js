// Tablet layout + presentation mode: the rail on a 10-13 inch screen, the chrome hidden while presenting,
// temporary ink on its own layer, and a palm ignored while the pen is down.
const { spawn } = require("child_process"); const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21900 + (process.pid % 300);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/proftb_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(((d.params.exceptionDetails.exception && d.params.exceptionDetails.exception.description) || d.params.exceptionDetails.text || '').split('\n')[0]); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  const ok = (n, c, x) => { console.log((c ? "PASS " : "FAIL ") + n + (x ? " :: " + String(x).slice(0, 300) : "")); if (!c) process.exitCode = 1; };
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/downloads/" + n, Buffer.from(r.result.data, "base64")); };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1024, height: 800, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);
  await E("(function(){const b=[...document.querySelectorAll('*')].filter(e=>/^(تمام|بعدين|تم)$/.test((e.textContent||'').trim())&&e.children.length===0&&e.getBoundingClientRect().width>0);b.forEach(t=>{try{(t.closest('button,.btn')||t).click()}catch(e){}});return 1})()"); await sleep(300);

  const rail = await E("JSON.stringify({sr:document.body.classList.contains('sr'),side:document.body.classList.contains('sr-r')?'r':'l',w:Math.round(document.getElementById('dock').getBoundingClientRect().width)})");
  const R = JSON.parse(String(rail));
  ok("a 1024-wide screen uses the side rail", R.sr && R.w >= 70, rail);

  await E("window.osacadPresent(true);1"); await sleep(600);
  const pres = await E("JSON.stringify({bar:getComputedStyle(document.getElementById('bar')).display,dock:getComputedStyle(document.getElementById('dock')).display,bot:getComputedStyle(document.getElementById('botwrap')).display,exit:!!document.getElementById('presentexit'),wrap:document.getElementById('cvwrap').getBoundingClientRect().width,cvh:document.getElementById('cv').height})");
  const P = JSON.parse(String(pres));
  ok("present mode hides the bar, the rail and the bottom strip", P.bar === 'none' && P.dock === 'none' && P.bot === 'none', pres);
  ok("the drawing takes the whole screen while presenting", P.wrap >= 1000 && P.exit, JSON.stringify({ wrap: P.wrap, exit: P.exit }));
  await shot("tablet-present.png");

  await E("window.osacadInk(true);1"); await sleep(300);
  const ink = await E(`(async function(){
    const l=document.getElementById('inkcv'); const r=l.getBoundingClientRect();
    const fire=(t,x,y)=>{const e=new PointerEvent(t,{pointerId:7,pointerType:'pen',clientX:r.left+x,clientY:r.top+y,bubbles:true,cancelable:true,isPrimary:true});l.dispatchEvent(e);};
    fire('pointerdown',100,100); fire('pointermove',160,140); fire('pointermove',220,180); fire('pointerup',220,180);
    await new Promise(r=>setTimeout(r,150));
    const c=l.getContext('2d'); const d=c.getImageData(0,0,l.width,l.height).data; let painted=0;
    for(let i=3;i<d.length;i+=4) if(d[i]>0) painted++;
    return JSON.stringify({strokes:window.osacadPen.strokes(),painted:painted,pe:getComputedStyle(l).pointerEvents});
  })()`);
  const I = JSON.parse(String(ink));
  ok("a pen stroke lands on the temporary ink layer", I.strokes === 1 && I.painted > 50, ink);

  const palm = await E(`(async function(){
    const cv=document.getElementById('cv'); let seen=0;
    const probe=(e)=>{if(e.pointerType==='touch')seen++;}; cv.addEventListener('pointerdown',probe,true);
    const mk=(pt)=>new PointerEvent('pointerdown',{pointerId:11,pointerType:pt,clientX:200,clientY:200,bubbles:true,cancelable:true});
    cv.dispatchEvent(mk('pen')); await new Promise(r=>setTimeout(r,50));
    cv.dispatchEvent(mk('touch')); await new Promise(r=>setTimeout(r,50));
    const duringPalm=seen;
    await new Promise(r=>setTimeout(r,600));
    cv.dispatchEvent(mk('touch')); await new Promise(r=>setTimeout(r,50));
    const afterWait=seen; cv.removeEventListener('pointerdown',probe,true);
    return JSON.stringify({duringPalm:duringPalm,afterWait:afterWait});
  })()`);
  const PM = JSON.parse(String(palm));
  ok("a palm touching while the pen is down never reaches the drawing", PM.duringPalm === 0, palm);
  ok("a finger touch after the pen lifts is handled normally", PM.afterWait === 1, palm);

  const wipe = await E(`(function(){window.osacadInkClear();const l=document.getElementById('inkcv');const c=l.getContext('2d');const d=c.getImageData(0,0,l.width,l.height).data;let painted=0;for(let i=3;i<d.length;i+=4) if(d[i]>0) painted++;return JSON.stringify({strokes:window.osacadPen.strokes(),painted:painted})})()`);
  const W = JSON.parse(String(wipe));
  ok("the ink wipes clean and leaves the drawing untouched", W.strokes === 0 && W.painted === 0, wipe);

  const ents = await E("APP.doc.ents.length");
  await E("window.osacadPresent(false);1"); await sleep(500);
  const back = await E("JSON.stringify({bar:getComputedStyle(document.getElementById('bar')).display,dock:getComputedStyle(document.getElementById('dock')).display,exit:!!document.getElementById('presentexit'),ents:APP.doc.ents.length})");
  const B = JSON.parse(String(back));
  ok("leaving present mode brings the chrome back", B.bar !== 'none' && B.dock !== 'none' && !B.exit, back);
  ok("the ink never becomes a drawing entity", B.ents === ents && ents === 0, String(ents));
  await shot("tablet-rail.png");

  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true }); await sleep(600);
  await E("window.osacadPresent(true);1"); await sleep(400);
  const phone = await E("JSON.stringify({dock:getComputedStyle(document.getElementById('dock')).display,exit:!!document.getElementById('presentexit'),w:document.getElementById('cvwrap').getBoundingClientRect().width})");
  const PH = JSON.parse(String(phone));
  ok("present mode works on a phone as well", PH.dock === 'none' && PH.exit && PH.w >= 400, phone);
  await E("window.osacadPresent(false);1"); await sleep(300);
  /* the synthetic PointerEvents this test dispatches have no active pointer, so the app's own setPointerCapture
     throws NotFoundError; that is the harness, not the page. Anything else still fails the check. */
  const real = errs.filter(x => !/setPointerCapture/.test(String(x)));
  ok("no page errors", real.length === 0, real.slice(0, 2).join(" | "));
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
