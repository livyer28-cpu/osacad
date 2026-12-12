/* RC72j: licence gate. Contract osa-licence v2 (Ed25519 signed answers). Runs headless Chrome on the
   built cad.html. The page is given a throwaway Ed25519 keypair generated here, so the real service key
   is never needed and the app cannot forge an answer. */
const { spawn } = require("child_process");
const fs = require("fs");
const crypto = require("crypto");

const PAGE = process.env.LIC_PAGE || "file:///tmp/r92/cad/cad.html";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
const PUB = publicKey.export({ type: "spki", format: "der" }).toString("base64");
let pass = 0, fail = 0;
const ck = (name, cond, extra) => { if (cond) { pass++; console.log("PASS " + name); } else { fail++; console.log("FAIL " + name + (extra ? " :: " + extra : "")); } };

/* a signed answer exactly as the service sends it */
function resp(o, opt) {
  opt = opt || {};
  const ts = Date.now() + (opt.tsShift || 0);
  const nonce = opt.nonce || crypto.randomBytes(12).toString("hex");
  const raw = JSON.stringify(Object.assign({}, o, { nonce: nonce, ts: ts }));
  let sig = "";
  if (opt.sign !== false) {
    const signed = opt.tamper ? Object.assign({}, o, { valid: !o.valid }) : o;
    sig = crypto.sign(null, Buffer.from(JSON.stringify(signed) + "." + nonce + "." + ts), privateKey).toString("base64");
  }
  return { status: opt.status || 200, text: raw, headers: { "x-signature": sig, "x-nonce": nonce, "x-ts": String(ts) } };
}

(async () => {
  const PROF = "/tmp/prof_lic_" + process.pid;
  fs.rmSync(PROF, { recursive: true, force: true });
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=9355", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws;
  for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:9355/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; return r.exceptionDetails ? "EXC:" + ((r.exceptionDetails.exception || {}).description || "") : r.result.value; };

  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 860, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: [
    'window.__NOSIGN=1;',
    'window.__calls=[];window.__next=null;window.__next2=undefined;window.__health=false;window.__w=[];window.__rec="";',
    'window.AndroidBridge={edition:()=>"full",versionName:()=>"0.31.102",save:()=>"ok",saveB64:()=>"ok",shareLast:()=>"ok",trialIntegrity:()=>"1",trialSync:()=>{},openOrder:()=>{},toast:()=>0,lang:()=>"ar",',
    '  licRead:()=>window.__rec,licWrite:(j)=>{window.__rec=j;window.__w.push(j);},deviceId:()=>"ADEVICE123456"};',
    'window.fetch=async function(u,o){const url=String(u),op=o||{};window.__calls.push({url:url,headers:op.headers||{},body:op.body||""});',
    '  if(/health$/.test(url)){if(window.__health==="throw")throw new Error("net");return{status:200,ok:true,text:async()=>JSON.stringify({ok:!!window.__health}),json:async()=>({ok:!!window.__health}),headers:{get:()=>null}};}',
    '  const isFb=/supabase\.co/.test(url);const r=isFb?(window.__next2===undefined?window.__next:window.__next2):window.__next;if(!r||r==="throw")throw new Error("net");',
    '  return{status:r.status||200,ok:(r.status||200)===200,text:async()=>r.text,json:async()=>JSON.parse(r.text),headers:{get:(k)=>{const h=r.headers||{};const kk=String(k).toLowerCase();for(const key in h)if(key.toLowerCase()===kk)return h[key];return null;}}};};'
  ].join("\n") });

  const fresh = async () => {
    await send("Page.navigate", { url: PAGE }); await sleep(1200);
    await E("try{localStorage.clear()}catch(e){};1");
    await send("Page.navigate", { url: PAGE }); await sleep(2000);
  };
  const call = async js => E("(async()=>{LIC.cfg.pub=" + JSON.stringify(PUB) + ";" + js + "})()");
  /* RC72m: the activation window no longer opens by itself at boot (a fresh copy runs, and the window opens from a locked tool or the menu entry). These checks are about the message shown inside the window, so they open it first. */
  const callG = (e) => call("try{window.__licOpen()}catch(x){};" + e);
  const snap = "return {state:LIC.state(),msg:(document.getElementById('licmsg')||{}).textContent||'',gate:!!document.getElementById('licp'),rec:LIC.rec(),calls:window.__calls.slice()};";

  await fresh();

  ck("RC72m: a fresh install does not open the gate by itself", (await E("!!document.getElementById('licp')")) === false);
  await E("window.__licOpen();1"); await sleep(150);
  ck("RC72m: the activation entry opens the window", await E("!!document.getElementById('licp')"));
  ck("the gate shows the device code", (await E("(document.querySelector('#licp div[dir=ltr]')||{}).textContent||''")) === "ADEVICE123456");

  let r = await call("window.__TRIAL=1;window.__calls=[];const ok=await LIC.check('OSA-X');return {ok:ok,state:LIC.state(),n:window.__calls.length};");
  ck("the trial build is never gated", r && r.ok === true && r.state === "ok" && r.n === 0, JSON.stringify(r));
  r = await call("window.__TRIAL=0;window.__FAST=1;window.__calls=[];const ok=await LIC.check('OSA-X');return {ok:ok,state:LIC.state(),n:window.__calls.length};");
  ck("the Fast build is never gated", r && r.ok === true && r.state === "ok" && r.n === 0, JSON.stringify(r));

  r = await callG("window.__FAST=0;window.__next=" + JSON.stringify(resp({ valid: false, reason: "unknown_token" })) + ";await LIC.check(' osa-aaaaa-aaaaa-aaaaa ');" + snap);
  ck("a typed code is normalised before sending", r && JSON.parse(r.calls[r.calls.filter(c=>/verify$/.test(c.url)).length - 1].body).token === "OSA-AAAAA-AAAAA-AAAAA", r && r.calls[r.calls.filter(c=>/verify$/.test(c.url)).length - 1].body);
  ck("the request carries the device id", r && JSON.parse(r.calls[r.calls.filter(c=>/verify$/.test(c.url)).length - 1].body).deviceId === "ADEVICE123456", r && r.calls[r.calls.filter(c=>/verify$/.test(c.url)).length - 1].body);
  ck("an unknown token keeps the gate and says the code is wrong", r && r.gate === true && r.state === "none" && r.msg.indexOf("غلط") >= 0, r && r.msg);

  r = await call("window.__next=" + JSON.stringify(resp({ valid: false, reason: "unknown_token" })) + ";window.__calls=[];await LIC.check('OSA-B');await LIC.check('OSA-C');return window.__calls.filter(c=>/verify$/.test(c.url)).map(c=>c.headers['x-client-nonce']);");
  ck("every request sends a fresh x-client-nonce", Array.isArray(r) && r.length === 2 && r[0] && r[1] && r[0] !== r[1] && /^[0-9a-f]{24}$/.test(r[0]), JSON.stringify(r));

  r = await call("window.__next=" + JSON.stringify(resp({ valid: true, reason: "activated", devicesUsed: 1, deviceLimit: 2 })) + ";window.__w=[];await LIC.check('OSA-GOOD-1');" + snap);
  ck("a signed valid answer closes the gate", r && r.state === "ok" && r.gate === false && r.rec && r.rec.ok === 1, JSON.stringify(r && { state: r.state, gate: r.gate, rec: r.rec }));
  ck("the record goes through the Keystore bridge, not localStorage", (await E("(window.__w.length>0)&&(localStorage.getItem('osacad_lic_v1')===null)")) === true);

  await fresh();
  r = await call("window.__next=" + JSON.stringify(resp({ valid: true, reason: "activated" }, { sign: false })) + ";await LIC.check('OSA-NOSIG');" + snap);
  ck("an unsigned answer is refused", r && r.state === "none" && r.gate === true && !r.rec, JSON.stringify(r && { state: r.state, rec: r.rec }));

  r = await call("window.__next=" + JSON.stringify(resp({ valid: true, reason: "activated" }, { tamper: true })) + ";await LIC.check('OSA-TAMPER');" + snap);
  ck("a tampered body is refused", r && r.state === "none" && r.gate === true, JSON.stringify(r && { state: r.state }));

  r = await call("window.__next=" + JSON.stringify(resp({ valid: true, reason: "activated" }, { tsShift: -180000 })) + ";await LIC.check('OSA-OLD');" + snap);
  ck("an answer more than two minutes off is refused", r && r.state === "none" && r.gate === true, JSON.stringify(r && { state: r.state }));

  const one = JSON.stringify(resp({ valid: true, reason: "activated" }));
  r = await call("window.__next=" + one + ";const a=await LIC.check('OSA-REP');const s1=LIC.state();const b=await LIC.check('OSA-REP');return {s1:s1,b:b,state:LIC.state(),gate:!!document.getElementById('licp')};");
  ck("the same signed answer is refused the second time", r && r.s1 === "ok" && r.b === false && r.state === "none" && r.gate === true, JSON.stringify(r));

  await fresh();
  r = await callG("window.__next=" + JSON.stringify(resp({ valid: false, reason: "slow_down" }, { status: 429 })) + ";await LIC.check('OSA-RATE');" + snap);
  ck("rate limited shows try later, not invalid", r && r.state === "busy" && r.msg.indexOf("حاول تاني") >= 0 && r.msg.indexOf("غلط") < 0, r && r.msg);

  r = await call("window.__next=" + JSON.stringify(resp({ valid: false, reason: "revoked" })) + ";await LIC.check('OSA-REV');" + snap);
  ck("a revoked code says it was stopped", r && r.msg.indexOf("موقوف") >= 0 && r.gate === true, r && r.msg);
  r = await call("window.__next=" + JSON.stringify(resp({ valid: false, reason: "device_limit_reached", devicesUsed: 2, deviceLimit: 2 })) + ";await LIC.check('OSA-LIMIT');" + snap);
  ck("a full token says it reached the device limit", r && r.msg.indexOf("الأجهزة") >= 0, r && r.msg);

  await fresh();
  r = await call("window.__rec=JSON.stringify({token:'OSA-GOOD-1',at:Date.now(),ok:1});window.__next='throw';const ok=await LIC.check('OSA-GOOD-1');return {ok:ok,state:LIC.state(),gate:!!document.getElementById('licp')};");
  ck("a validated copy keeps working with the service down", r && r.ok === true && r.state === "offline" && r.gate === false, JSON.stringify(r));

  await fresh();
  r = await callG("window.__next='throw';window.__health=true;await LIC.check('OSA-NO1');" + snap);
  ck("service up but the check failed says try later", r && r.state === "offline" && r.msg.indexOf("حاول تاني") >= 0, r && r.msg);
  r = await call("window.__next='throw';window.__health=false;await LIC.check('OSA-NO2');" + snap);
  ck("service down says it cannot reach the licence service", r && r.state === "offline" && r.msg.indexOf("مش قادر") >= 0, r && r.msg);

  await fresh();
  r = await call("window.__rec=JSON.stringify({token:'OSA-GOOD-1',at:Date.now(),ok:1});window.__calls=[];LIC.boot();return {state:LIC.state(),gate:!!document.getElementById('licp'),n:window.__calls.filter(c=>!/heartbeat$/.test(c.url)).length};");
  ck("a fresh record boots with no network call", r && r.state === "ok" && r.gate === false && r.n === 0, JSON.stringify(r));

  await fresh();
  r = await call("window.__rec='';localStorage.setItem('osacad_demo_done','1');window.__calls=[];LIC.boot();return {state:LIC.state(),gate:!!document.getElementById('licp'),rec:LIC.rec(),n:window.__calls.length};");
  ck("RC72m: grandfathering is gone, an old install gets no free record", r && r.rec === null && !(r.state === "ok" && r.rec && r.rec.grand === 1), JSON.stringify(r && { state: r.state, gate: r.gate, rec: r.rec }));

  await fresh();
  r = await callG("window.__next=" + JSON.stringify(resp({ valid: false, reason: "expired", expires: "2026-12-01T00:00:00.000Z", daysLeft: 0, message: "\u0627\u0644\u062a\u0631\u062e\u064a\u0635 \u0645\u0646\u062a\u0647\u064a. \u062c\u062f\u062f \u0627\u0644\u062a\u0631\u062e\u064a\u0635 \u0639\u0634\u0627\u0646 \u062a\u0643\u0645\u0644." })) + ";await LIC.check('OSA-EXP');" + snap);
  ck("an expired licence says so and points to renewal", r && r.gate === true && r.msg.indexOf("\u0645\u0646\u062a\u0647\u064a") >= 0 && r.msg.indexOf("\u0645\u0634 \u0642\u0627\u062f\u0631") < 0 && r.msg.indexOf("\u062d\u0627\u0648\u0644") < 0, r && r.msg);

  await fresh();
  r = await call("window.__rec=JSON.stringify({token:'OSA-GOOD-1',at:Date.now(),ok:1,exp:Date.now()-3600000});window.__next='throw';window.__health=false;const ok=await LIC.check('OSA-GOOD-1');return {ok:ok,state:LIC.state(),gate:!!document.getElementById('licp')};");
  ck("an expired record gets no offline grace", r && r.ok === false && r.gate === true, JSON.stringify(r));

  await fresh();
  r = await call("window.__next=" + JSON.stringify(resp({ valid: true, reason: "activated", expires: "2027-12-09T00:00:00.000Z", daysLeft: 365 })) + ";await LIC.check('OSA-YEAR');const rec=LIC.rec();window.__calls=[];window.__next='throw';LIC.boot();return {exp:rec&&rec.exp,state:LIC.state(),gate:!!document.getElementById('licp'),n:window.__calls.length};");
  ck("a one-year licence is stored with its expiry and works offline", r && r.exp > 0 && r.state === "ok" && r.gate === false && r.n === 0, JSON.stringify(r));

  await fresh();
  r = await call("window.__next='throw';window.__next2=" + JSON.stringify(resp({ valid: true, reason: "known_device" })) + ";await LIC.check('OSA-FB1');" + snap);
  ck("a dead primary host falls through to the fallback", r && r.state === "ok" && r.gate === false && r.calls.filter(c=>/verify$/.test(c.url)).length === 2, JSON.stringify(r && { state: r.state, n: r.calls.filter(c=>/verify$/.test(c.url)).length }));

  await fresh();
  r = await call("window.__next=" + JSON.stringify(resp({ valid: false, reason: "expired", expires: "2026-12-01T00:00:00.000Z", daysLeft: 0 })) + ";window.__next2=" + JSON.stringify(resp({ valid: true, reason: "activated" })) + ";await LIC.check('OSA-FB2');" + snap);
  ck("a signed refusal never falls back to the other host", r && r.gate === true && r.state === "none" && r.calls.filter(c=>/verify$/.test(c.url)).length === 1, JSON.stringify(r && { state: r.state, n: r.calls.filter(c=>/verify$/.test(c.url)).length }));

  await fresh();
  r = await call("window.__next=" + JSON.stringify({ status: 503, text: "upstream down", headers: {} }) + ";window.__next2=" + JSON.stringify(resp({ valid: true, reason: "activated" })) + ";await LIC.check('OSA-FB3');" + snap);
  ck("a 5xx from the primary falls through to the fallback", r && r.state === "ok" && r.gate === false && r.calls.filter(c=>/verify$/.test(c.url)).length === 2, JSON.stringify(r && { state: r.state, n: r.calls.filter(c=>/verify$/.test(c.url)).length }));

  await fresh();
  r = await callG("window.__next='throw';window.__next2='throw';window.__health=false;await LIC.check('OSA-FB4');" + snap);
  ck("both hosts down says cannot reach, not a licence problem", r && r.gate === true && r.msg.indexOf("مش قادر") >= 0 && r.msg.indexOf("مشكلة في الترخيص") < 0, r && r.msg);

  console.log("RESULT failed=" + fail + " total=" + (pass + fail));
  try { ch.kill(); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
