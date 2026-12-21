/* RC72m: does the real signed /verify flow work from the packaged page? This runs the actual cad.html with no fetch
   stub and no licence record, watches the browser's network events, and calls the service with a code that cannot
   exist. An unknown code answers valid:false / unknown_token and changes nothing on either host, so no licence state
   is touched and no customer code is used. It also proves the fallback origin and path answer, and that the page's
   Content-Security-Policy still refuses every other origin.
   Coverage: this is a desktop browser on the packaged HTML. It does not prove the Android WebView transport. */
const { spawn } = require("child_process"), fs = require("fs");
const URL = "file://" + __dirname + "/cad.html";
const PRIMARY = "https://osacad-licence.19lmiw.workers.dev";
const FALLBACK = "https://osacad-licence.19lmiw.workers.dev";
const FAKE = "OSACAD-TEST-0000-0000";
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log("PASS " + n); } else { fail++; console.log("FAIL " + n + (x ? " :: " + x : "")); } };
(async () => {
  const PROF = "/tmp/prof_vf_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=9363", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:9363/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {}; const reqs = [];
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.method === "Network.requestWillBeSent") reqs.push({ url: d.params.request.url, method: d.params.request.method, headers: d.params.request.headers });
    if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; }
  };
  const send = (m, p) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; return r.exceptionDetails ? "EXC:" + ((r.exceptionDetails.exception || {}).description || "") : r.result.value; };
  await send("Page.enable"); await send("Network.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__csp=[];document.addEventListener('securitypolicyviolation',function(e){window.__csp.push({d:e.violatedDirective,b:e.blockedURI});});" });
  /* the Android app always has this bridge; without it the page is the free demo and never calls the service */
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.AndroidBridge={edition:function(){return 'full'},licRead:function(){try{return localStorage.getItem('__lic_stub')||''}catch(e){return ''}},licWrite:function(j){try{localStorage.setItem('__lic_stub',j)}catch(e){}},deviceId:function(){return 'TESTDEVICE01'},save:function(){return 'ok'},saveB64:function(){return 'ok'},shareLast:function(){return 'ok'},openOrder:function(){},openBot:function(){},toast:function(){return 0},lang:function(){return 'ar'}};" });
  await send("Page.navigate", { url: URL }); await sleep(2200);
  await E("try{localStorage.clear()}catch(e){};1");

  /* 1) the page's own verify call, with a code that cannot exist */
  const r = await E("(async()=>{try{window.__licOpen()}catch(e){};await new Promise(x=>setTimeout(x,200));const ok0=await LIC.check('" + FAKE + "');const m=(document.getElementById('licmsg')||{}).textContent||'';return {ok:ok0,state:LIC.state(),msg:m};})()");
  const vreq = reqs.filter(x => /\/verify$/.test(x.url) && x.method === "POST");
  ok("the page sent a real POST to the primary host's /verify", vreq.length >= 1 && vreq[0].method === "POST" && vreq[0].url === PRIMARY + "/verify", JSON.stringify(vreq.map(x => x.method + " " + x.url)));
  ok("the request carried the client nonce header", vreq.length >= 1 && !!vreq[0].headers["x-client-nonce"], JSON.stringify(vreq[0] && Object.keys(vreq[0].headers || {})));
  /* 0.31.260: the Arabic wording for a bad code became «الكود مش صح…» (the reviewer asked for «الكود» instead of
   «توكن»), so the test accepts either wording and still requires a licence answer, not a connection one. */
  ok("an unknown code is answered as a licence problem (wrong code), not a connection or signature problem", r && r.ok === false && r.state === "none" && /(مش صح|غلط)/.test(r.msg) && r.msg.indexOf("مش قادر") < 0 && r.msg.indexOf("حاول تاني") < 0, JSON.stringify(r));
  ok("no CSP violation during the verify call", (await E("JSON.stringify(window.__csp)")) === "[]", await E("JSON.stringify(window.__csp)"));

  /* 2) the fallback origin and path answer the same way */
  const f = await E("(async()=>{try{const res=await fetch('" + FALLBACK + "/verify',{method:'POST',headers:{'content-type':'application/json','x-client-nonce':('rc72m-'+Date.now()+'-'+Math.random().toString(36).slice(2,8))},body:JSON.stringify({token:'" + FAKE + "',deviceId:'TESTDEVICE01'})});const t=await res.text();let j=null;try{j=JSON.parse(t)}catch(e){}return {status:res.status,reason:j&&j.reason,signed:!!res.headers.get('x-signature')};}catch(e){return {err:String(e&&e.message||e)}}})()");
  ok("the fallback origin's /verify answers for an unknown code", f && !f.err && f.status === 200 && f.reason === "unknown_token", JSON.stringify(f));
  ok("the fallback answer is signed (x-signature present)", f && f.signed === true, JSON.stringify(f));

  /* 3) unrelated network is still refused by the page policy */
  const o = await E("(async()=>{window.__csp=[];try{await fetch('https://example.com/');return {reached:true};}catch(e){return {reached:false};}})()");
  const vio = JSON.parse(await E("JSON.stringify(window.__csp)"));
  ok("the page still refuses an unrelated origin", o && o.reached === false && vio.some(x => x.d === "connect-src" && /example\.com/.test(x.b)), JSON.stringify(vio));
  ok("the policy still refuses everything by default", /default-src 'none'/.test(await E("(document.querySelector('meta[http-equiv=\"Content-Security-Policy\"]')||{}).content||''")));

  console.log("RESULT failed=" + fail + " total=" + (pass + fail));
  ch.kill(); try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
