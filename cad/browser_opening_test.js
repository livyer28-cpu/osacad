// 0.31.350: the five-second opening - the mark assembles on a transparent ground, a touch ends it from the first frame,
// it plays once per launch, the sound respects the device and his own switch, and the row's edge fades when there is more.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/profo_" + process.pid, PORT = 21950 + (process.pid % 40); fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  if (!ws) { console.log("chrome did not come up"); process.exit(2); }
  if (ws.readyState !== 1) await new Promise(r => { ws.onopen = r; setTimeout(r, 3000); });
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (me, pa = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: me, params: pa })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; return r.exceptionDetails ? ("EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description)) : (r.result && r.result.value) };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 900, deviceScaleFactor: 2, mobile: true });
  let bad = 0, n = 0; const ok = (nm, c, extra) => { n++; if (!c) { bad++; console.log("FAIL " + nm + (extra ? " :: " + extra : "")); } };
  const stub = `window.__splashCalls=[];window.AndroidBridge={versionCode:function(){return 391;},versionName:function(){return "0.31.349";},
    splashMute:function(){return window.__mute?"1":"0";},setSplashMute:function(v){window.__splashCalls.push("mute:"+v);window.__mute=(v==="1");},
    playSplash:function(){window.__splashCalls.push("play");return "ok";},stopSplash:function(){window.__splashCalls.push("stop");}};`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: stub });

  /* 1. the full five seconds, the mark, the sound */
  const t0 = Date.now();
  await send("Page.navigate", { url: URL });
  await sleep(700);
  await E("localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_coach_v1','done')");
  const hasCv = await E("!!document.getElementById('bootcv')");
  ok("the opening shows a canvas for the mark, not a spinner", hasCv === true, String(hasCv));
  ok("the spinner is gone", (await E("!!document.querySelector('#bootov .b2')")) === false, String(await E("!!document.querySelector('#bootov .b2')")));
  const alpha = await E("new Promise(r=>{const im=new Image();im.onload=()=>{const c=document.createElement('canvas');c.width=im.width;c.height=im.height;const g=c.getContext('2d');g.drawImage(im,0,0);const d=g.getImageData(0,0,1,1).data;r(JSON.stringify({a:d[3],rgba:[d[0],d[1],d[2],d[3]],w:im.width}));};im.onerror=()=>r('ERR');im.src=window.OSACAD_MARK;})");
  const al = JSON.parse(String(alpha));
  await sleep(900);
  const drawn = await E("(()=>{const c=document.getElementById('bootcv');if(!c)return -1;const d=c.getContext('2d').getImageData(0,0,320,320).data;let n=0;for(let i=3;i<d.length;i+=4)if(d[i])n++;return n})()");
  ok("the mark is actually painted on the opening canvas", typeof drawn === "number" && drawn > 5000, "pixels=" + drawn);
  ok("the mark is a real image with a transparent ground", al.a === 0, String(alpha));
  ok("the opening asks for its sound once", /"play"/.test(await E("JSON.stringify(window.__splashCalls||[])")) , String(await E("JSON.stringify(window.__splashCalls||[])")));
  /* wait for the overlay to go by itself */
  let gone = false, waited = 0;
  while (waited < 9000) { await sleep(250); waited += 250; gone = (await E("!document.getElementById('bootov')")) === true; if (gone) break; }
  const held = Date.now() - t0;
  ok("the opening ends by itself after about five seconds", gone && held > 4200 && held < 7000, "held=" + held + " gone=" + gone);
  ok("it is once per launch: the overlay does not come back", (await E("setTimeout(()=>{},0), !!document.getElementById('bootov')")) === false, "present again");

  /* 2. a touch ends it from the first frame */
  const t1 = Date.now();
  await send("Page.navigate", { url: URL });
  await sleep(260);
  await E("(function(){const e=document.getElementById('bootov');if(e){e.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true,pointerType:'touch',pointerId:5}));}return 1})()");
  await sleep(500);
  const skipped = await E("!document.getElementById('bootov')");
  ok("a touch ends the opening at once, from the first frame", skipped === true, "after " + (Date.now() - t1) + "ms");
  ok("the touch also stops the sound", /"stop"/.test(await E("JSON.stringify(window.__splashCalls||[])")) , String(await E("JSON.stringify(window.__splashCalls||[])")));

  /* 3. his switch, and the row's fading edge */
  await sleep(5200);
  await E("openSettings();1"); await sleep(500);
  const hasRow = await E("!!document.getElementById('set_splashsnd')");
  ok("settings carry an opening-sound switch", hasRow === true, String(hasRow));
  await E("(()=>{const f=document.getElementById('set_splashsnd');const b=[...f.querySelectorAll('button')].find(x=>/مكتوم|Muted|Coup/.test(x.textContent));if(b)b.click();return 1})()"); await sleep(200);
  ok("switching it off is written to the device", /mute:1/.test(await E("JSON.stringify(window.__splashCalls||[])")) , String(await E("JSON.stringify(window.__splashCalls||[])")));
  await E("document.getElementById('setp').remove();1");
  const fade = await E("(()=>{const b=document.getElementById('qbar');if(!b)return 'no row';if(window.__qbarFade)window.__qbarFade();const cs=getComputedStyle(b);return JSON.stringify({more:b.classList.contains('more'),overflow:b.scrollWidth>b.clientWidth+1,mask:(cs.maskImage||cs.webkitMaskImage||'none').slice(0,30)})})()");
  const fd = JSON.parse(String(fade));
  ok("the row fades at the edge only while there is more to scroll", fd.overflow ? (fd.more === true && fd.mask !== "none") : (fd.more === false), String(fade));
  /* the four fixes the photographs asked for */
  await send("Page.navigate", { url: URL }); await sleep(1200);
  const imgOk = await E("new Promise(r=>{const i=new Image();i.onload=()=>r(JSON.stringify({w:i.width,h:i.height}));i.onerror=()=>r('ERR');i.src=window.OSACAD_MARK;})");
  ok("the mark is 320px, the same as the canvas, so all six bands exist", String(imgOk).indexOf('"w":320') >= 0, String(imgOk));
  const bot = await E("new Promise(r=>{const i=new Image();i.onload=()=>{const c=document.createElement('canvas');c.width=320;c.height=320;const g=c.getContext('2d');g.drawImage(i,0,0);r(g.getImageData(0,319,320,1).data.filter((v,k)=>k%4===3).reduce((a,b)=>a+b,0));};i.onerror=()=>r(-1);i.src=window.OSACAD_MARK;})");
  ok("the bottom of the mark fades to nothing instead of being cut", bot === 0, "bottom alpha sum=" + bot);
  const tourOver = await E("(()=>{const t=document.getElementById('tourcard'),b=document.getElementById('bootov');return JSON.stringify({tour:!!t,boot:!!b})})()");
  const to = JSON.parse(String(tourOver));
  ok("the tour card does not float over the opening", !(to.tour && to.boot), String(tourOver));
  await sleep(5000);
  const after = await E("(()=>{const t=document.getElementById('tourcard'),b=document.getElementById('bootov');return JSON.stringify({tour:!!t,boot:!!b})})()");
  ok("the tour card arrives once the opening is gone", JSON.parse(String(after)).tour === true, String(after));

  console.log(bad ? "FAILED " + bad + " of " + n : "PASS " + n + " checks");
  process.exit(bad ? 1 : 0);
})();
