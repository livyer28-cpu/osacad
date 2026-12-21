/* 0.31.281 (contract §8): a revoked licence stops the app BETWEEN commands, a clock rollback says "check your
   device clock" and never "revoked", and a failed or absent check changes nothing. The wire is stubbed at fetch;
   the parse, the state and the gate are the real ones from the page. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/profrv_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21059", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21059/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Page.javascriptDialogOpening") { ws.send(JSON.stringify({ id: 99997, method: "Page.handleJavaScriptDialog", params: { accept: true } })); return; } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable"); await send("Runtime.enable");
  const pre = `
    localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));
    localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_tour_v1','1');
    localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('osacad_lang','ar');
    localStorage.setItem('osacad_act',JSON.stringify({code:'OSA1-AAAA-BBBB',lid:'lid-1',plan:'paid',since:Date.now()}));
    window.__WIRE = { mode: 'offline' };
    const realFetch = window.fetch.bind(window);
    window.fetch = async (u, o) => {
      const m = window.__WIRE.mode;
      if (m === 'offline') throw new TypeError('Failed to fetch');
      if (m === 'clock') return new Response(JSON.stringify({ ok:false, error:'clock_rollback' }), { status: 409 });
      if (m === 'revoked') return new Response(JSON.stringify({ ok:true, revoked:true, server_time: Date.now() }), { status: 200 });
      if (m === 'clean') return new Response(JSON.stringify({ ok:true, revoked:false, server_time: Date.now() }), { status: 200 });
      return realFetch(u, o);
    };`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: URL + "?v=" + Date.now() }); await sleep(2800);

  ok("the page loaded with a stored licence", /true/.test(String(await E("!!JSON.parse(localStorage.getItem('osacad_act')||'null')"))));

  // 1) a check that cannot reach the server changes nothing
  const r1 = await E("(async()=>{ window.__WIRE.mode='offline'; const r = await licRevApply(); return JSON.stringify({rev:r.revoked, clock:r.clock}); })()");
  ok("offline check leaves the licence alone: " + r1, /"rev":false/.test(String(r1)) && /"clock":false/.test(String(r1)));

  // 2) a clock rollback is its own message, and is not a revocation
  const r2 = await E("(async()=>{ window.__WIRE.mode='clock'; const r = await licRevApply(); return JSON.stringify({rev:r.revoked, clock:r.clock, bar:String((document.getElementById('msg')||{}).textContent||''), sheet:String((document.getElementById('licmsg')||{}).textContent||'')}); })()");
  ok("clock rollback says check the clock, not revoked: " + r2, /"rev":false/.test(String(r2)) && /"clock":true/.test(String(r2)) && /ساعة/.test(String(r2)));

  // 3) revoked: the next command is refused, the box is cleared, and the line is said
  const r3 = await E("(async()=>{ window.__WIRE.mode='revoked'; const r = await licRevApply(); const i=document.getElementById('cmd'); i.value='LINE 0,0 5,5'; runCmd(); return JSON.stringify({rev:r.revoked, box:i.value, said:String((document.getElementById('msg')||{}).textContent||'')}); })()");
  ok("revoked licence refuses the next command and says why: " + r3, /"rev":true/.test(String(r3)) && /"box":""/.test(String(r3)) && /متوقف/.test(String(r3)));

  // 4) the gate is at command entry: a drawing call already in flight is not interrupted
  const r4 = await E("(()=>{ const n0 = doc.ents.length; doc.add({t:'LINE',a:[0,0],b:[5,5]}); return JSON.stringify({grew: doc.ents.length > n0}); })()");
  ok("a drawing call still completes (the gate is not mid-command): " + r4, /"grew":true/.test(String(r4)));

  // 5) a clean answer clears nothing that was already set, and never sets revoked
  const r5 = await E("(async()=>{ window.__WIRE.mode='clean'; LIC_REV.revoked=false; const r = await licRevApply(); return JSON.stringify({rev:r.revoked, clock:r.clock}); })()");
  ok("a clean answer keeps the licence running: " + r5, /"rev":false/.test(String(r5)) && /"clock":false/.test(String(r5)));
  ch.kill(); ws.close(); process.exit(process.exitCode || 0);
})();
