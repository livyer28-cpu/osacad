// 0.31.348: the first row is seeded with what competitors give away free, القياس الحر pinned first with a bigger icon
// and its full name, and everything after it ordered by real use - a use being a drawing that actually changed.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/profr_" + process.pid, PORT = 21800 + (process.pid % 200); fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  if (!ws) { console.log("chrome did not come up"); process.exit(2); }
  if (ws.readyState !== 1) await new Promise(r => { ws.onopen = r; setTimeout(r, 3000); });
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (me, pa = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: me, params: pa })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; return r.exceptionDetails ? ("EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description)) : (r.result && r.result.value) };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 900, deviceScaleFactor: 2, mobile: true });
  let bad = 0, n = 0; const ok = (nm, c, extra) => { n++; if (!c) { bad++; console.log("FAIL " + nm + (extra ? " :: " + extra : "")); } };
  const boot = async () => { await send("Page.navigate", { url: URL }); await sleep(900); await E("localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_coach_v1','done')"); await send("Page.navigate", { url: URL }); await sleep(9000); await E("setLang('ar')"); await sleep(300); };
  const row = () => E("JSON.stringify([...document.querySelectorAll('#qbar button')].map(b=>({id:b.dataset.tool,label:b.textContent.replace(/\\s+/g,' ').trim(),icon:!!b.querySelector('.qbico'),h:Math.round(b.getBoundingClientRect().height)})))");
  const rowH = () => E("Math.round(document.getElementById('qbar').getBoundingClientRect().height)");

  await boot();
  await E("localStorage.removeItem('osacad_use_counts');1"); await send("Page.navigate", { url: URL }); await sleep(9000); await E("setLang('ar')"); await sleep(300);
  const r0 = JSON.parse(await row()); const h0 = await rowH();
  ok("قياس حر (DIMFREE, the free measure) is the first button in the row", r0[0] && r0[0].id === "DIMFREE", JSON.stringify(r0[0]));
  ok("it carries an icon", r0[0] && r0[0].icon === true, JSON.stringify(r0[0]));
  ok("its name is written in full, not a fragment", r0[0] && r0[0].label.length >= 3 && !/…$/.test(r0[0].label), JSON.stringify(r0[0] && r0[0].label));
  ok("a drawing tool is on the first screen", JSON.stringify(r0.slice(0, 3).map(x => x.id)) === JSON.stringify(["DIMFREE", "LINE", "RECTANG"]), JSON.stringify(r0.map(x => x.id)));
  ok("the free seed follows the drawing tools", JSON.stringify(r0.slice(0, 7).map(x => x.id)) === JSON.stringify(["DIMFREE", "LINE", "RECTANG", "MEASOBJ", "AREAPTS", "FIT", "OPEN"]), JSON.stringify(r0.map(x => x.id)));
  ok("the action buttons are named in Arabic, not by their ids", (() => { const f = r0.find(x => x.id === "FIT"), o = r0.find(x => x.id === "OPEN"); return f && o && !/^FIT$/.test(f.label) && !/^OPEN$/.test(o.label) && /[\u0600-\u06FF]/.test(f.label) && /[\u0600-\u06FF]/.test(o.label); })(), JSON.stringify(r0.filter(x => x.id === "FIT" || x.id === "OPEN")));
  ok("the row is no taller than before the change", h0 <= 46, "height=" + h0);
  ok("the pinned button does not look disabled", (await E("(()=>{const b=document.querySelector('#qbar button');return getComputedStyle(b).opacity+','+getComputedStyle(b).pointerEvents})()")) === "1,auto", String(await E("(()=>{const b=document.querySelector('#qbar button');return getComputedStyle(b).opacity+','+getComputedStyle(b).pointerEvents})()")));

  /* a real use counts: 30 lines actually drawn with the LINE tool */
  await E("(()=>{tool='LINE';for(let i=0;i<30;i++){act(()=>{doc.add({t:'LINE',a:[i,0],b:[i,100],layer:'0'})})}tool='SELECT';return Object.keys(useRead()).length})()");
  const counts = await E("JSON.stringify(useRead())");
  ok("a drawn line counts as a use of LINE", /"LINE":30/.test(String(counts)), String(counts));
  await E("(()=>{tool='TEXT';for(let i=0;i<3;i++){act(()=>{doc.add({t:'TEXT',p:[i,0],h:2,s:'x',layer:'0'})})}tool='SELECT';return 1})()");
  await send("Page.navigate", { url: URL }); await sleep(9000); await E("setLang('ar')"); await sleep(300);
  const r1 = JSON.parse(await row());
  ok("the pinned tool stays first after use", r1[0] && r1[0].id === "DIMFREE", JSON.stringify(r1.map(x => x.id)));
  /* LINE is seeded, so the usage order shows in the tail: the tool used 3 times comes before the unused ones */
  ok("the most used tool leads everything after the seed", r1[7] && r1[7].id === "TEXT", JSON.stringify(r1.map(x => x.id)));
  await E("useReset();1"); await send("Page.navigate", { url: URL }); await sleep(9000); await E("setLang('ar')"); await sleep(300);
  const r2 = JSON.parse(await row());
  ok("the reset puts the row back where it started", JSON.stringify(r2.map(x => x.id)) === JSON.stringify(r0.map(x => x.id)), JSON.stringify(r2.map(x => x.id)));
  console.log(bad ? "FAILED " + bad + " of " + n : "PASS " + n + " checks");
  process.exit(bad ? 1 : 0);
})();
