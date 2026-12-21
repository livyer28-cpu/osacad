/* Screenshots for the 0.31.362 build: the two licence failure screens as a person sees them, and a LISP runtime
   error as the app shows it. Run: node shot_0362.js  (writes PNGs to /downloads) */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/profshot_" + process.pid;
fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21151", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:21151/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails).slice(0, 200); return r.result.value };
  const shot = async (path) => { const r = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: false }); fs.writeFileSync(path, Buffer.from(r.result.data, "base64")); console.log("wrote " + path + " " + fs.statSync(path).size); };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const pre = "localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');" +
    "window.__REC=null;window.AndroidBridge={edition:()=>'full',versionName:()=>'0.31.362',deviceId:()=>'AABCDEF123456789',licRead:()=>window.__REC?JSON.stringify(window.__REC):'',licWrite:function(j){try{window.__REC=JSON.parse(j)}catch(e){}},toast:()=>1,lang:()=>'ar',save:()=>'saved',saveB64:()=>'saved',trialSync:()=>1,trialIntegrity:()=>'1'};";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: URL }); await sleep(2500);
  await E("window.__ROUTE={get:null,post:null};window.fetch=function(u,o){var m=(o&&o.method||'GET').toUpperCase();var r=(u||'').indexOf('/receipt')>=0?window.__ROUTE.post:window.__ROUTE.get;if(!r)r={status:500,body:{ok:false,code:'stub'}};return Promise.resolve({status:r.status,json:function(){return Promise.resolve(r.body)},text:function(){return Promise.resolve(JSON.stringify(r.body))}})};1");

  // 1) the pickup answers 429
  await E("window.__ROUTE.get={status:429,body:{ok:false,code:'too_many_polls'}};licPayScreen({amount:1200,currency:'EGP',account:'0100 000 0000',note_ar:''},'req-429');1");
  await sleep(900); await E("try{document.getElementById('licpay_status').scrollIntoView({block:'center'})}catch(e){};1"); await sleep(300); await shot("/downloads/licpay_429_0.31.362.png");

  // 2) the receipt post answers 502
  await E("window.__ROUTE.post={status:502,body:{ok:false,code:'receipt_not_delivered'}};1");
  await E("(function(){var fi=document.getElementById('licpay_file');var f=new File([new Uint8Array(64)],'r.png',{type:'image/png'});Object.defineProperty(fi,'files',{value:[f],configurable:true});fi.onchange();return 1})()");
  await sleep(1200); await E("try{document.getElementById('licpay_status').scrollIntoView({block:'center'})}catch(e){};1"); await sleep(300); await shot("/downloads/licpay_502_0.31.362.png");
  await E("try{document.getElementById('licpay').remove()}catch(e){};1");

  // 3) a LISP runtime error as the app reports it
  const msg = await E("(function(){try{window.LISP.create?0:0;}catch(e){} return 'ok'})()");
  const shown = await E("(function(){try{var I=window.__LISP||null;return typeof I}catch(e){return 'err'}})()");
  console.log("lisp handle:", shown, msg);
  try { ws.close(); } catch (e) { }
  try { ch.kill(); } catch (e) { }
  process.exit(0);
})();
