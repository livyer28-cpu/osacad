/* RC72p: does the page itself allow the licence call? The page carries a Content-Security-Policy meta with
   connect-src, and that policy is enforced inside the WebView exactly as it is in a desktop browser. If the two
   licence origins are not listed, fetch() is refused by the page before any Android setting matters. This test runs
   the real page with no fetch stub, listens for the browser's securitypolicyviolation event, and makes one real call
   to the service's /health endpoint. It needs the network; it never sends a licence code.
   Desktop Chrome only, not a phone. */
const { spawn } = require("child_process"), fs = require("fs");
const URL = "file://" + __dirname + "/cad.html";
const HEALTH = "https://osa-licence.netlify.app/health";
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log("PASS " + n); } else { fail++; console.log("FAIL " + n + (x ? " :: " + x : "")); } };
(async () => {
  const PROF = "/tmp/prof_csp_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=9361", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:9361/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; return r.exceptionDetails ? "EXC:" + ((r.exceptionDetails.exception || {}).description || "") : r.result.value; };
  await send("Page.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__csp=[];document.addEventListener('securitypolicyviolation',function(e){window.__csp.push({d:e.violatedDirective,b:e.blockedURI});});" });
  await send("Page.navigate", { url: URL }); await sleep(2200);

  const csp = await E("(document.querySelector('meta[http-equiv=\"Content-Security-Policy\"]')||{}).content||''");
  ok("the page carries a CSP with a connect-src list", /connect-src/.test(csp), csp.slice(0, 120));
  ok("connect-src names the primary licence host", /connect-src[^;]*https:\/\/osa-licence\.netlify\.app/.test(csp), (csp.match(/connect-src[^;]*/) || [""])[0]);
  ok("connect-src names the fallback licence host", /connect-src[^;]*https:\/\/mgkjynftnixgozjgxdzg\.supabase\.co/.test(csp), (csp.match(/connect-src[^;]*/) || [""])[0]);

  const r = await E("(async()=>{try{const res=await fetch('" + HEALTH + "',{method:'GET'});const t=await res.text();return {status:res.status,len:t.length};}catch(e){return {err:String(e&&e.message||e)};}})()");
  const vio = await E("JSON.stringify(window.__csp)");
  ok("no CSP violation when the page calls the licence service", vio === "[]", vio);
  ok("the call really reached the service", r && !r.err && r.status === 200 && r.len > 0, JSON.stringify(r));

  console.log("RESULT failed=" + fail + " total=" + (pass + fail));
  ch.kill(); try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
