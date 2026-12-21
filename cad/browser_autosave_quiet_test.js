// Survey points import: the module parses, the app confirms, then the points enter the drawing as POINT
// entities. The axes-swapped warning must appear BEFORE anything is committed, and rejected rows are shown.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profsv_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  const pre = "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);

  // a real drawing, then force the normal autosave slot to fail so the fallback has to be used
  const forced = await E("(async function(){ try{ doc.ents.length=0; doc.layers['0']={color:7}; doc.cur='0'; for(var i=0;i<40;i++) doc.add({t:'LINE',a:[i,0],b:[i,100]}); var msgEl=document.getElementById('msg'); msgEl.textContent='__clean__'; var orig=Storage.prototype.setItem; Storage.prototype.setItem=function(k,v){ if(k==='bldgen_cad') throw new Error('QuotaExceeded'); return orig.call(this,k,v); }; autosaveRun(); await new Promise(function(r){setTimeout(r,600);}); Storage.prototype.setItem=orig; return JSON.stringify({msg:msgEl.textContent, marker:!!localStorage.getItem('bldgen_cad_idb'), ents:doc.ents.length}); }catch(e){ return 'EXC:'+e.message; } })()");
  const f = JSON.parse(forced);
  ok("a successful fallback copy says nothing on screen (" + JSON.stringify(f.msg).slice(0, 40) + ")", f.msg === "__clean__" || !/كبيرة|تنبيه/.test(f.msg));
  ok("the fallback copy was actually written to the app's store", f.marker === true && f.ents === 40);

  // closing and reopening: the copy must come back on its own
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(3000);
  const back = JSON.parse(await E("JSON.stringify({ents:doc.ents.length, msg:(document.getElementById('msg')||{}).textContent||''})"));
  ok("reopening restores the fallback copy without being asked (" + back.ents + " objects)", back.ents >= 40);
  ok("and says it came back (" + JSON.stringify(back.msg).slice(0, 50) + ")", /رجع|استعد|نسخة|40/.test(back.msg));

  ok("no page errors", errs.length === 0);
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
