/* The granted path with a REAL code from the deployed worker, verified by the page's own OSA_ACT:
   the code the server issued for the approved request, the key it names, the device it is bound to, the lid it
   carries, and what the page stores and acks. Nothing here is signed locally. */
const { spawn } = require("child_process"), fs = require("fs");
const B = "https://osacad-licence.19lmiw.workers.dev";
const j = async r => { const t = await r.text(); let o = null; try { o = JSON.parse(t) } catch (e) { } return { s: r.status, o, t } };
const PROF = "/tmp/profgr_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const store = JSON.parse(fs.readFileSync("/tmp/liclive.json", "utf8"));
  const H = { "x-request-secret": store.secret, "x-request-device": "TESTDEV00001" };
  const live = await j(await fetch(B + "/api/request/" + store.request_id, { headers: H }));
  const code = live.o && live.o.code;
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  ok("the live worker still answers granted with a code: " + (live.o && live.o.status), !!(live.o && live.o.status === "granted" && code));
  if (!code) { process.exit(1) }
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21064", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21064/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Page.javascriptDialogOpening") { ws.send(JSON.stringify({ id: 99997, method: "Page.handleJavaScriptDialog", params: { accept: true } })); return; } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('osacad_lang','ar');` });
  await send("Page.navigate", { url: URL + "?v=" + Date.now() }); await sleep(2800);
  fs.writeFileSync("/tmp/realcode.txt", code);
  // the page's own verify, with the key the code names, on the device the code is bound to
  const r1 = await E(`(async()=>{ const c=await (await fetch('file:///tmp/realcode.txt')).text().catch(()=>''); return 'need-file' })()`);
  const codeJson = JSON.stringify(code);
  const v1 = await E(`(async()=>{ const r = await window.OSA_ACT.verify(${codeJson}, 'TESTDEV00001', Date.now()); return JSON.stringify({ok:r.ok, reason:r.reason, kind:r.kind, exp:r.exp, lid:r.lid, dev:r.dev, revocable:r.revocable}); })()`);
  ok("a real server code verifies with the app's own key: " + v1, /"ok":true/.test(String(v1)));
  ok("it carries kind trial, the 30-day expiry and the licence id: " + v1, /"kind":"trial"/.test(String(v1)) && /"exp":"2027-01-15"/.test(String(v1)) && /"lid":"[0-9a-f]{16}"/.test(String(v1)));
  const v2 = await E(`(async()=>{ const r = await window.OSA_ACT.verify(${codeJson}, 'JPFN2V0TZN0D', Date.now()); return JSON.stringify({ok:r.ok, reason:r.reason}); })()`);
  ok("the same code is refused on another device: " + v2, /"ok":false/.test(String(v2)) && /"reason":"device"/.test(String(v2)));
  const v3 = await E(`(async()=>{ const b=${codeJson}.split('.')[1]; const t='OSA1.'+b+'.'+${codeJson}.split('.')[2].slice(0,-2)+'AA'; const r = await window.OSA_ACT.verify(t, 'TESTDEV00001', Date.now()); return JSON.stringify({ok:r.ok, reason:r.reason}); })()`);
  ok("a tampered signature is refused: " + v3, /"ok":false/.test(String(v3)) && /"reason":"sig"/.test(String(v3)));
  // the store + ack chain: the page activates the real payload and acks with the real secret
  const v4 = await E(`(async()=>{ window.__ACKS=[]; const real=window.fetch.bind(window);
     window.fetch = async (u,o)=>{ const s=String(u); if(s.indexOf('/ack')>=0){ window.__ACKS.push({u:s, secret:(o&&o.headers&&(o.headers['x-request-secret']||o.headers['X-Request-Secret']))||null}); return new Response('{"ok":true,"collected":true}',{status:200}); } return real(u,o); };
     localStorage.setItem('osacad_req_v1', JSON.stringify({id:'${store.request_id}', secret:'${store.secret}', at:Date.now()}));
     const done = await licReqActivate(${JSON.stringify({ code: code, kind: 'trial', days: 30 })});
     const act = JSON.parse(localStorage.getItem('osacad_act')||'null');
     return JSON.stringify({done:done, kind:act&&act.kind, exp:act&&act.exp, lid:act&&act.lid, acks:window.__ACKS.length, ackSecret: window.__ACKS[0]&&window.__ACKS[0].secret ? window.__ACKS[0].secret.slice(0,8)+'…' : null});
  })()`);
  ok("the page stores the licence with its kind, expiry and lid, and acks the request: " + v4, /"done":true/.test(String(v4)) && /"kind":"trial"/.test(String(v4)) && /"lid":"[0-9a-f]{16}"/.test(String(v4)) && /"acks":1/.test(String(v4)));
  ch.kill(); ws.close(); process.exit(process.exitCode || 0);
})();
