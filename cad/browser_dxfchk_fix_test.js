// 0.31.219 (his decision on the pre-save check): the sheet has three buttons, «صلّح اللي ينفع» actually repairs the safe
// faults, the check is re-run afterwards, and the status line says what was repaired.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 41000 + (process.pid % 400);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profdx_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") { const e = d.params.exceptionDetails; errs.push(((e.exception && e.exception.description) || e.text || "").split("\n")[0]); } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  let fails = 0; const ok = (n, c, d) => { console.log((c ? "PASS " : "FAIL ") + n + (d ? " :: " + d : "")); if (!c) fails++; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);

  // a drawing with faults the repair is allowed to touch, and one it must not touch
  const built = await E(`(function(){try{
    doc.ents.length=0; doc.layers={0:{col:'#fff'}};
    doc.line([0,0],[10,0],'0');            /* good */
    doc.line([5,5],[5,5],'0');             /* zero length */
    doc.line([0,0],[10,0],'0');            /* duplicate of the first */
    doc.text([2,2],2.5,'','0');            /* empty text */
    doc.add({t:'LINE',p:[[0,0],[3,3]],layer:'NOPE'});  /* undefined layer */
    draw(); return doc.ents.length}catch(e){return 'EXC:'+e.message}})()`);
  const before = await E("JSON.stringify((function(){const r=OsaCheck.check(doc,{displayLimit:50});return {counts:r.counts,total:(r.issues||[]).length,codes:[...new Set((r.issues||[]).map(x=>x.code))]}})())");
  const b = JSON.parse(before);
  ok("the check finds faults in the broken drawing", b.counts.error > 0, before);

  // the repair function on its own
  const fixed = await E("JSON.stringify(dxfAutoFix(OsaCheck.check(doc,{displayLimit:50})))");
  const f = JSON.parse(fixed);
  ok("the repair reports what it did", f.fixed > 0 && Array.isArray(f.done) && f.done.length > 0, fixed);
  const after = await E("JSON.stringify((function(){const r=OsaCheck.check(doc,{displayLimit:50});return {counts:r.counts,total:(r.issues||[]).length,codes:[...new Set((r.issues||[]).map(x=>x.code))]}})())");
  const a = JSON.parse(after);
  ok("fewer errors after the repair", a.counts.error < b.counts.error, JSON.stringify({ before: b.counts, after: a.counts }));
  ok("the zero-length and duplicate lines are gone", !(a.codes || []).includes("ZERO_LENGTH") && !(a.codes || []).includes("DUPLICATE"), JSON.stringify(a.codes));
  ok("the missing layer was created", (await E("!!doc.layers['NOPE']")) === true);

  // the sheet itself: three buttons with the agreed words
  await E("(function(){try{const rep=OsaCheck.check(doc,{displayLimit:50});dxfSaveSheet('t.dxf','0\\nEOF\\n',false,rep);return 1}catch(e){return 'EXC:'+e.message}})()");
  await sleep(300);
  const btns = await E("JSON.stringify({fix:(document.getElementById('dxfchk_fix')||{}).textContent,save:(document.getElementById('dxfchk_save')||{}).textContent,cancel:(document.getElementById('dxfchk_cancel')||{}).textContent})");
  const bt = JSON.parse(btns);
  ok("the sheet has the three agreed buttons", bt.fix === "صلّح اللي ينفع" && bt.save === "احفظ برضه" && bt.cancel === "إلغاء", btns);
  ok("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  console.log(fails ? "SOME FAILED" : "ALL PASSED");
  ch.kill(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1) });
