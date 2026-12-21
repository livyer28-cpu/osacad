/* RC110: what the licence gate does in each failure case. Owner's rule: a network failure, 429, 409, 5xx or a timeout
   is "cannot verify", never "not activated", and a copy that was already validated keeps working on its last signed
   answer. Only a properly signed refusal takes features away. No client nonce is sent any more (409 replay). */
const { spawn } = require("child_process"), fs = require("fs");
const DL = "/tmp/dlic", PROF = "/tmp/proflic_" + process.pid;
fs.rmSync(DL, { recursive: true, force: true }); fs.rmSync(PROF, { recursive: true, force: true }); fs.mkdirSync(DL, { recursive: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21099", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21099/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails).slice(0, 160); return r.result.value };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  const pre = "localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" +
    "window.__REC=null;window.__LASTOPT=null;" +
    "window.AndroidBridge={edition:()=>'full',versionName:()=>'0.31.158',deviceId:()=>'AABCDEF123456789',licRead:()=>window.__REC?JSON.stringify(window.__REC):'',licWrite:function(j){try{window.__REC=JSON.parse(j)}catch(e){}},toast:()=>1,lang:()=>'ar',save:()=>'saved',saveB64:()=>'saved',trialSync:()=>1,trialIntegrity:()=>'1'};";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: URL }); await sleep(2200);
  const setRec = async (r) => E("window.__REC=" + JSON.stringify(r) + ";1");
  const setFetch = async (js) => E("window.fetch=function(u,o){window.__LASTOPT=o||{};" + js + "};1");
  const state = async () => String(await E("JSON.stringify({s:LIC_STATE,deny:window.__LK?window.__LK('takeoff'):null,msg:(document.getElementById('msg').textContent||'').slice(0,60)})"));
  const paid = { token: "ABC123", ok: 1, at: Date.now(), kind: "paid" };
  // 1) network down, copy already validated
  await setRec(paid);
  await setFetch("return Promise.reject(new Error('offline'))");
  await E("licCheck('ABC123').then(function(v){window.__r=v});1"); await sleep(700);
  let st = await state();
  ok("a network failure keeps a validated copy working: " + st, /"s":"offline"/.test(st) && /"deny":false/.test(st));
  ok("no x-client-nonce header is sent", (await E("JSON.stringify((window.__LASTOPT&&window.__LASTOPT.headers)||{})")) === '{"content-type":"application/json"}');
  // 2) 429
  await setFetch("return Promise.resolve({ok:false,status:429,text:function(){return Promise.resolve('{\"reason\":\"slow_down\"}')}})")
  await E("licCheck('ABC123');1"); await sleep(700); st = await state();
  ok("a 429 keeps a validated copy working: " + st, /"s":"offline"/.test(st) && /"deny":false/.test(st));
  // 3) 409 replay
  await setFetch("return Promise.resolve({ok:false,status:409,text:function(){return Promise.resolve('{\"reason\":\"replay\"}')}})")
  await E("licCheck('ABC123');1"); await sleep(900); st = await state();
  ok("a 409 replay keeps a validated copy working: " + st, /"s":"offline"/.test(st) && /"deny":false/.test(st));
  // 4) 500
  await setFetch("return Promise.resolve({ok:false,status:500,text:function(){return Promise.resolve('oops')}})")
  await E("licCheck('ABC123');1"); await sleep(900); st = await state();
  ok("a 5xx keeps a validated copy working: " + st, /"s":"offline"/.test(st) && /"deny":false/.test(st));
  // 5) an unsigned refusal is not a verdict
  await setFetch("return Promise.resolve({ok:true,status:200,text:function(){return Promise.resolve('{\"valid\":false,\"reason\":\"expired\"}')}})")
  await E("licCheck('ABC123');1"); await sleep(900); st = await state();
  ok("an unsigned refusal does not take features away: " + st, /"deny":false/.test(st));
  // 6) a fresh copy with no record and a busy server is told to retry, not silently locked
  await setRec(null);
  await setFetch("return Promise.resolve({ok:false,status:429,text:function(){return Promise.resolve('{\"reason\":\"slow_down\"}')}})")
  await E("licCheck('ABC123');1"); await sleep(800); st = await state();
  ok("a fresh copy on a busy server is not given features: " + st, /"deny":true/.test(st) && /"s":"(none|busy)"/.test(st));
  // 7) the device id is the Android one, unchanged by a reinstall
  ok("the device id comes from ANDROID_ID with an A prefix", (await E("licDev()")) === "AABCDEF123456789");
  ok("the seat-limit message exists in the three languages", (await E("['ar','en','fr'].every(function(l){return !!(I18N[l]&&I18N[l].licLimit)})")) === true);
  console.log(log.join("\n"));
  console.log("passed " + log.filter(x => x.startsWith("PASS")).length + " failed " + log.filter(x => x.startsWith("FAIL")).length);
  try { ch.kill("SIGKILL") } catch (e) { }
  try { fs.rmSync(PROF, { recursive: true, force: true }) } catch (e) { }
  process.exit(process.exitCode || 0);
})();
