// 0.31.251: the licence call leaves the WebView. A file:// page has a null Origin and the licence hosts refuse a null
// origin in CORS, so opening file-URL access would widen the WebView and still fail. MainActivity.licenceFetch does the
// request in Java and answers through window.__licNative; the page must use that path whenever the bridge is there, and
// must still fall back to fetch() where it is not (the desktop and these suites).
// What this file proves: the seam. It stubs AndroidBridge.licenceFetch, so it proves the page hands the request to the
// bridge, parses what comes back, and does not throw when the bridge reports a transport failure. The real endpoint is
// not called from here - that needs the app on a device, and it is reported as not done until it is.
const { spawn } = require("child_process"); const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 24900 + (process.pid % 300);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/proflic_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || ""); return r.result ? r.result.value : undefined; };
  const ok = (n, c, x) => { console.log((c ? "PASS " : "FAIL ") + n + (x ? " :: " + String(x).slice(0, 200) : "")); if (!c) process.exitCode = 1; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);

  ok("the page has the native callback", (await E("typeof window.__licNative")) === "function");

  await E("window.__calls=0; window.__last=null; window.AndroidBridge={licenceFetch:function(id,method,url,body){window.__calls++; window.__last={method:method,url:url,body:body}; setTimeout(function(){window.__licNative(id,200,'{\"ok\":true,\"service\":\"osa-licence\"}')},10);}};1");
  const good = await E("(async()=>{const r=await licFetch('https://osa-licence.netlify.app/health',{method:'GET'});const j=await r.json();return JSON.stringify({status:r.status,ok:r.ok,calls:window.__calls,health:j&&j.ok,method:window.__last&&window.__last.method});})()");
  ok("a licence request goes through the bridge and its answer is parsed", /"status":200/.test(good) && /"calls":1/.test(good) && /"health":true/.test(good) && /"method":"GET"/.test(good), good);

  await E("window.__calls=0; window.AndroidBridge={licenceFetch:function(id,method,url,body){window.__calls++; setTimeout(function(){window.__licNative(id,401,'{\"ok\":false,\"why\":\"token\"}')},10);}};1");
  const denied = await E("(async()=>{const r=await licFetch('https://osa-licence.netlify.app/verify',{method:'POST',body:'{\"token\":\"x\"}'});const raw=await r.text();return JSON.stringify({status:r.status,ok:r.ok,calls:window.__calls,raw:raw});})()");
  ok("a refused answer keeps its status and body", /"status":401/.test(denied) && /"ok":false/.test(denied) && /token/.test(denied), denied);

  await E("window.AndroidBridge={licenceFetch:function(id,method,url,body){setTimeout(function(){window.__licNative(id,0,'')},10);}};1");
  const dead = await E("(async()=>{const r=await licFetch('https://osa-licence.netlify.app/health',{method:'GET'});return JSON.stringify({status:r.status,ok:r.ok,txt:await r.text()});})()");
  ok("a transport failure comes back as status 0 without throwing", /"status":0/.test(dead) && /"ok":false/.test(dead), dead);

  ch.kill(); process.exit(process.exitCode || 0);
})().catch(e => { console.error(e); process.exit(1); });
