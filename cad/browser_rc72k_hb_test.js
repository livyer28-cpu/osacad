/* RC72k introduced a usage heartbeat so the licence panel could show which devices were online.
   RC72m: the owner does not want device-activity tracking (he wants subscription counts), so the beat is switched off
   by LIC_HB_ON = false. This file now proves three things: no heartbeat is ever sent (open, return to the app, timer,
   or a direct call), the licence itself still opens the app, and verification still calls the service when the stored
   record is stale. The service endpoint and body checks moved out with the beat: nothing is sent to it any more.
   Desktop Chrome only. */
const { spawn } = require("child_process"), fs = require("fs");
const URL = "file://" + __dirname + "/cad.html";
const HB = "https://mgkjynftnixgozjgxdzg.supabase.co/functions/v1/licence/heartbeat";
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log("PASS " + n); } else { fail++; console.log("FAIL " + n + (x ? " :: " + x : "")); } };
(async () => {
  const PROF = "/tmp/prof_hb_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=9359", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:9359/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; return r.exceptionDetails ? "EXC:" + ((r.exceptionDetails.exception || {}).description || "") : r.result.value; };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 860, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: [
    'window.__NOSIGN=1;',
    'window.__calls=[];window.__rec="";',
    'window.AndroidBridge={edition:()=>"full",versionName:()=>"0.31.106",save:()=>"ok",saveB64:()=>"ok",shareLast:()=>"ok",trialIntegrity:()=>"1",trialSync:()=>{},openOrder:()=>{},toast:()=>0,lang:()=>"ar",',
    '  licRead:()=>window.__rec,licWrite:(j)=>{window.__rec=j;},deviceId:()=>"ADEVICE123456"};',
    'window.fetch=async function(u,o){const url=String(u),op=o||{};window.__calls.push({url:url,body:op.body||""});',
    '  if(/heartbeat$/.test(url)){return{status:200,ok:true,text:async()=>JSON.stringify({ok:true}),json:async()=>({ok:true}),headers:{get:()=>null}};}',
    '  if(/health$/.test(url)){return{status:200,ok:true,text:async()=>JSON.stringify({ok:true}),json:async()=>({ok:true}),headers:{get:()=>null}};}',
    '  return{status:200,ok:true,text:async()=>JSON.stringify({valid:false,reason:"unknown_token"}),json:async()=>({valid:false,reason:"unknown_token"}),headers:{get:()=>null}};};'
  ].join("\n") });
  const nav = async () => { await send("Page.navigate", { url: URL }); await sleep(1900); };
  const hbCalls = "window.__calls.filter(c=>/heartbeat$/.test(c.url))";
  const vfCalls = "window.__calls.filter(c=>/\\/verify$/.test(c.url))";

  await nav(); await E("try{localStorage.clear()}catch(e){};1"); await nav();

  ok("RC72m: the heartbeat switch is off in this build", (await E("LIC.hbOn")) === false);

  let r = await E("(async()=>{window.__rec=JSON.stringify({token:'OSA-AAAAA-AAAAA-AAAAA',at:Date.now(),ok:1});window.__calls=[];LIC.boot();await new Promise(x=>setTimeout(x,400));return {hb:" + hbCalls + ".length,vf:" + vfCalls + ".length,state:LIC.state(),gate:!!document.getElementById('licp')};})()");
  ok("a stored licence opens the app with no network call at all", r && r.state === "ok" && r.gate === false && r.hb === 0 && r.vf === 0, JSON.stringify(r));

  r = await E("(async()=>{window.__calls=[];const v=await LIC.beat();await new Promise(x=>setTimeout(x,200));return {v:v,hb:" + hbCalls + ".length,state:LIC.state()};})()");
  ok("a direct beat call sends nothing and leaves the licence alone", r && r.v === false && r.hb === 0 && r.state === "ok", JSON.stringify(r));

  r = await E("(async()=>{window.__calls=[];const a=LIC.beatStart();await new Promise(x=>setTimeout(x,300));return {a:a,hb:" + hbCalls + ".length};})()");
  ok("starting the beat starts nothing (no timer, no call)", r && r.a === false && r.hb === 0, JSON.stringify(r));

  r = await E("(async()=>{window.__calls=[];document.dispatchEvent(new Event('visibilitychange'));await new Promise(x=>setTimeout(x,300));return {hb:" + hbCalls + ".length,state:LIC.state()};})()");
  ok("returning to the app sends nothing", r && r.hb === 0 && r.state === "ok", JSON.stringify(r));

  ok("nothing is ever sent to the heartbeat endpoint", (await E(hbCalls + ".length")) === 0, "endpoint " + HB);

  r = await E("(async()=>{window.__rec=JSON.stringify({token:'OSA-AAAAA-AAAAA-AAAAA',at:Date.now()-20*86400000,ok:1});window.__calls=[];LIC.boot();await new Promise(x=>setTimeout(x,600));return {vf:" + vfCalls + ".length,hb:" + hbCalls + ".length,url:(window.__calls[0]||{}).url||''};})()");
  ok("verification still runs when the stored record is stale (expiry path untouched)", r && r.vf === 1 && r.hb === 0, JSON.stringify(r));
  ok("the verify call still goes to the licence service", r && /^https:\/\/(osa-licence\.netlify\.app|mgkjynftnixgozjgxdzg\.supabase\.co\/functions\/v1\/licence)\/verify$/.test(r.url), r && r.url);

  r = await E("(async()=>{window.__rec='';window.__calls=[];LIC.boot();await new Promise(x=>setTimeout(x,300));return {hb:" + hbCalls + ".length,gate:!!document.getElementById('licp')};})()");
  ok("no licence at all still shows the activation window and sends nothing", r && r.gate === true && r.hb === 0, JSON.stringify(r));

  ok("no page errors", (await E("window.__errs?window.__errs.length:0")) === 0);

  console.log("RESULT failed=" + fail + " total=" + (pass + fail));
  ch.kill(); try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
