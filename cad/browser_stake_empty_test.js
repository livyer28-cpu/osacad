// 0.31.228 (priority 5, item 53: «الرسم كله (مفيش تحديد) - 0 نقطة» وزر «احفظ / شارك CSV» مفعّل). An export with nothing in
// it must say so and refuse, not write an empty file.
const { spawn } = require("child_process"); const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 37100 + (process.pid % 300), PROF = "/tmp/prof_stk_" + process.pid, URL = "file://" + __dirname + "/cad.html";
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(200); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 120); return r.result ? r.result.value : undefined; };
  const ok = (n, c, d) => { console.log((c ? "PASS " : "FAIL ") + n + (d ? " :: " + d : "")); if (!c) process.exitCode = 1; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  await send("Page.navigate", { url: URL }); await sleep(2400);
  await E("setLang('ar'); APP.doc.ents = []; APP.sel.clear(); APP.draw(); 1");
  await E("ACT.stake()"); await sleep(300);
  const r = JSON.parse(await E(`(()=>{const g=document.getElementById('sk_go'),w=document.getElementById('sk_why');
    return JSON.stringify({go:!!g, disabled:g?g.disabled:null, why:w?w.textContent:'', shown:w?getComputedStyle(w).display:null})})()`));
  ok("the stake screen opens", r.go === true);
  ok("with no points the export button is disabled", r.disabled === true, JSON.stringify(r));
  ok("and the screen says why", /لا توجد رؤوس بولي لاين/.test(r.why) && r.shown !== "none", r.why);
  // a drawing with a polyline enables it again
  await E("(()=>{APP.doc.pline([[0,0],[1,0],[1,1]],false);APP.draw();const g=document.getElementById('sk_pl');g.checked=true;g.onchange();return 1})()");
  await sleep(200);
  const r2 = JSON.parse(await E(`(()=>{const g=document.getElementById('sk_go'),w=document.getElementById('sk_why');
    return JSON.stringify({disabled:g.disabled, shown:getComputedStyle(w).display})})()`));
  ok("with points the button works again", r2.disabled === false && r2.shown === "none", JSON.stringify(r2));
  await send("Browser.close").catch(() => { }); ch.kill(); process.exit(process.exitCode || 0);
})();
