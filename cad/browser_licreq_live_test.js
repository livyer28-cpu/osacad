/* 0.31.279 — the request path, against the DEPLOYED worker (no mock). The browser runs with web security
   disabled because the worker sends no CORS headers; that is the same wall the WebView hits, and it is why the
   phone needs either CORS on the worker or a headers parameter on the native bridge. Everything above the
   transport is the app's own code: the bodies, the headers, the 5 s pace, the parsing and the storage. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/proflr_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
const W = "https://osacad-licence.19lmiw.workers.dev";
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-web-security", "--remote-debugging-port=21062", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21062/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Page.javascriptDialogOpening") { ws.send(JSON.stringify({ id: 99997, method: "Page.handleJavaScriptDialog", params: { accept: true } })); return; } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable"); await send("Runtime.enable");
  const pre = "localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('osacad_lang','ar');";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: URL + "?v=" + Date.now() }); await sleep(2600);
  /* the transport shim: the page keeps calling fetch, the request is carried out in node and handed back.
     This is exactly the seat the native bridge fills on the phone. */
  await E(`(()=>{ window.__bridge={seq:0,pend:{},waits:{}};
    window.fetch = (url, opt) => new Promise((resolve) => {
      const id='b'+(++window.__bridge.seq);
      window.__bridge.pend[id]={url:String(url),method:(opt&&opt.method)||'GET',headers:(opt&&opt.headers)||{},body:(opt&&opt.body)||''};
      window.__bridge.waits[id]=(status,text)=>resolve({ok:status>=200&&status<300,status:status,headers:{get:()=>''},text:async()=>text,json:async()=>{try{return JSON.parse(text)}catch(e){return null}}});
    }); return 1 })()`);
  /* a continuous pump: while the page is waiting on fetch, this carries each request out in node and hands the
     answer back, which is exactly what the native bridge does on the phone. */
  let pumping = true;
  const pumpLoop = (async () => {
    while (pumping) {
      let ids = [];
      try { ids = JSON.parse(await E("JSON.stringify(Object.keys(window.__bridge.pend))")); } catch (e) { ids = []; }
      if (!ids.length) { await sleep(60); continue; }
      for (const id of ids) {
        let spec = null;
        try { spec = JSON.parse(await E("JSON.stringify(window.__bridge.pend[" + JSON.stringify(id) + "])")); } catch (e) { spec = null; }
        if (!spec) continue;
        let status = 0, text = "";
        try {
          const r = await fetch(spec.url, { method: spec.method, headers: spec.headers, body: (spec.method === "GET" || spec.method === "HEAD") ? undefined : spec.body });
          status = r.status; text = await r.text();
        } catch (e) { status = 0; text = ""; }
        try {
          await E("delete window.__bridge.pend[" + JSON.stringify(id) + "]");
          await E("window.__bridge.waits[" + JSON.stringify(id) + "](" + status + "," + JSON.stringify(text) + ")");
        } catch (e) { }
        console.log("WIRE " + spec.method + " " + spec.url.replace(W, "") + " -> " + status + " " + text.slice(0, 120));
      }
    }
  })();

  // the live endpoints, through the app's own transport
  const keys = await E(`(async()=>{ const r = await licFetch(${JSON.stringify(W + "/api/keys")}, {method:"GET"}); const j = await r.json(); return JSON.stringify({s:r.status, keys:j&&j.keys}); })()`);

  ok("the app's transport reaches /api/keys: " + keys, /"kid":"k1"/.test(String(keys)));

  // the request button exists on the activation card and creates a real request
  await E("(()=>{ try{ licShow(''); }catch(e){} return 1 })()"); await sleep(600);
  const hasBtn = await E("!!document.getElementById('licreq')");
  ok("the activation card carries the request button", hasBtn === true);
  await E("(()=>{ const b=document.getElementById('licreq'); b.click(); return 1 })()");
  let stored = null, status = "";
  for (let i = 0; i < 40; i++) {
    await sleep(400);
    stored = await E("localStorage.getItem('osacad_req_v1')");
    status = String(await E("(document.getElementById('licreqst')||{}).textContent||''"));
    if (stored && stored !== "null") break;
  }
  const q = stored && stored !== "null" ? JSON.parse(stored) : null;
  ok("a real request was created and kept: " + (q ? q.id + " / secret " + String(q.secret).slice(0, 8) + "..." : String(stored)), !!(q && /^[0-9a-f]{16}$/.test(q.id) && /^[0-9a-f]{64}$/.test(q.secret)));
  ok("the screen says it is waiting: " + status, /المراجعة|تحت/.test(status));

  // the request really exists on the server, and answers only with the right secret + device
  if (q) {
    const live = await E(`(async()=>{ const r = await licFetch(${JSON.stringify(W)} + "/api/request/" + ${JSON.stringify(q.id)}, {method:"GET", headers:{"x-request-secret":${JSON.stringify(q.secret)},"x-request-device":licDevPlain()}}); const j = await r.json(); return JSON.stringify({s:r.status, st:j&&j.status, err:j&&j.error}); })()`);
    ok("the live server knows the request: " + live, /"s":200/.test(String(live)) && /pending|granted|granting/.test(String(live)));
    const bad = await E(`(async()=>{ const r = await licFetch(${JSON.stringify(W)} + "/api/request/" + ${JSON.stringify(q.id)}, {method:"GET", headers:{"x-request-secret":"${"0".repeat(64)}","x-request-device":licDevPlain()}}); const j = await r.json(); return JSON.stringify({s:r.status, err:j&&j.error}); })()`);
    ok("a wrong secret answers a bare not_found: " + bad, /"s":404/.test(String(bad)) && /not_found/.test(String(bad)));
  }

  // the revocation list verifies against the key its kid names, over the base64url TEXT
  const rev = await E(`(async()=>{ const rec = await licRevFetch(); if(!rec) return 'null'; return JSON.stringify({kid:rec.kid, lids:rec.lids.length, exp:rec.exp, stored:!!localStorage.getItem('osacad_rev_v1')}); })()`);
  ok("the signed revocation list verifies and is stored: " + rev, /"kid":"k1"/.test(String(rev)) && /"stored":true/.test(String(rev)));
  const revBad = await E(`(async()=>{ const rec = await licRevFetch(); const tampered = rec ? JSON.parse(JSON.stringify(rec)) : null; if(!tampered) return 'skip';
     const alt = btoa(JSON.stringify({v:1,iat:1,exp:'2026-12-16',lids:['deadbeefdeadbeef']})).replace(/[+]/g,'-').replace(/[/]/g,'_').replace(/=+$/,'');
     const good = await OSA_ED.verifyAsync(b64uToBytesLocal(tampered.sig), new TextEncoder().encode(alt), b64uToBytesLocal((await licKeyFor(tampered.kid))||''));
     return JSON.stringify({sigOverOtherText: good}); })()`);
  ok("a signature does not verify over different text: " + revBad, /"sigOverOtherText":false/.test(String(revBad)));

  // the live direct check answers, and a fake lid is not revoked
  const rc = await E(`(async()=>{ localStorage.setItem('osacad_act', JSON.stringify({code:'x', lid:'0000000000000000', at:Date.now()})); const r = await licRevCheck(); localStorage.removeItem('osacad_act'); return JSON.stringify(r); })()`);
  ok("the live revoke-check answers and does not call a clean licence revoked: " + rc, /"revoked":false/.test(String(rc)));
  pumping = false; await pumpLoop;
  ch.kill(); ws.close(); process.exit(process.exitCode || 0);
})();
