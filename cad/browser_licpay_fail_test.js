/* The two licence failures a paying customer can actually meet, and what the screen must say.
   Rule: a 429 on the pickup means the server is pacing us, never "no licence" - the order is granted and the code
   is waiting, so the screen must not read like a failure and must keep checking. A 502 receipt_not_delivered must
   say plainly that the receipt did not reach the developer and hand back the retry, not a raw code.
   Run: node browser_licpay_fail_test.js */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/proflicpay_" + process.pid;
fs.rmSync(PROF, { recursive: true, force: true });
const PAGE = process.env.OSACAD_PAGE || (__dirname + "/cad.html");
const URL = "file://" + PAGE, sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21141", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:21141/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails).slice(0, 200); return r.result.value };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  let bad = 0; const ok = (n, c, d) => { console.log((c ? "PASS " : "FAIL ") + n + (d ? " :: " + d : "")); if (!c) bad++; };
  const pre = "localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');" +
    "window.__REC=null;window.AndroidBridge={edition:()=>'full',versionName:()=>'0.31.362',deviceId:()=>'AABCDEF123456789',licRead:()=>window.__REC?JSON.stringify(window.__REC):'',licWrite:function(j){try{window.__REC=JSON.parse(j)}catch(e){}},toast:()=>1,lang:()=>'ar',save:()=>'saved',saveB64:()=>'saved',trialSync:()=>1,trialIntegrity:()=>'1'};";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: URL }); await sleep(2500);

  // a fetch stub whose answer per route is set by the test
  await E("window.__ROUTE={get:null,post:null};window.fetch=function(u,o){var m=(o&&o.method||'GET').toUpperCase();var r=(u||'').indexOf('/receipt')>=0?window.__ROUTE.post:window.__ROUTE.get;" +
    "if(!r)r={status:500,body:{ok:false,code:'stub'}};return Promise.resolve({status:r.status,json:function(){return Promise.resolve(r.body)},text:function(){return Promise.resolve(JSON.stringify(r.body))}})};1");

  // ---- 1) the pickup answers 429 too_many_polls
  await E("window.__ROUTE.get={status:429,body:{ok:false,code:'too_many_polls'}};licPayScreen({amount:1200,currency:'EGP',account:'0100 000 0000',note_ar:''},'req-429');1");
  await sleep(900);
  const s1 = String(await E("(document.getElementById('licpay_status')||{}).textContent||''"));
  const busy = String(await E("t('licPayBusy')"));
  const errOne = String(await E("t('licPayErrOne','too_many_polls')"));
  ok("a 429 shows the pacing message, not a failure", s1 === busy, s1);
  ok("a 429 never reads like an error line", s1 !== errOne && !/too_many_polls|ما اتمش/.test(s1), s1);
  ok("a 429 keeps the screen open for the next check", !!(await E("!!document.getElementById('licpay_status')")), "screen present");
  const still = String(await E("JSON.stringify(window.__REC||null)"));
  ok("a 429 leaves the licence state untouched", still === "null", still);

  // ---- 2) the receipt post answers 502 receipt_not_delivered
  await E("window.__ROUTE.post={status:502,body:{ok:false,code:'receipt_not_delivered'}};1");
  await E("(function(){var fi=document.getElementById('licpay_file');var f=new File([new Uint8Array(64)],'r.png',{type:'image/png'});Object.defineProperty(fi,'files',{value:[f],configurable:true});fi.onchange();return 1})()");
  await sleep(1200);
  const s2 = String(await E("(document.getElementById('licpay_status')||{}).textContent||''"));
  const lost = String(await E("t('licReceiptLost')"));
  const btn = String(await E("(document.getElementById('licpay_receipt')||{}).textContent||''"));
  const again = String(await E("t('licReceiptAgain')"));
  ok("a 502 says the receipt did not reach the developer", s2 === lost, s2);
  ok("a 502 does not show a raw code", !/receipt_not_delivered|ما اتمش/.test(s2), s2);
  ok("a 502 turns the upload button into the retry", btn === again, btn);

  console.log(bad ? bad + " licence-failure check(s) failed" : "all licence-failure checks pass");
  try { ws.close(); } catch (e) { }
  try { ch.kill(); } catch (e) { }
  process.exit(bad ? 1 : 0);
})();
