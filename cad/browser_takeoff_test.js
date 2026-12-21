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
  const pre = "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html?v=" + Date.now() }); await sleep(2600);

  // a drawing with known quantities: 10x6 m slab, 3 beams 6 m
  await E(`(function(){ doc.ents.length=0; doc.layers={}; doc.insunits=6; doc.layers['SLAB']={color:7}; doc.layers['BEAM']={color:5}; doc.layers['TXT']={color:7};
    doc.cur='SLAB'; doc.pline([[0,0],[10,0],[10,6],[0,6]], true); doc.cur='BEAM';
    for (var i=0;i<3;i++){ doc.add({t:'LINE',a:[0,1+i*2],b:[6,1+i*2]}); }
    doc.cur='TXT'; doc.text([1,7],0.3,'notes'); return 1; })()`);
  await E("APP.ACT.boq()"); await sleep(400);
  ok("the كميات button opens the take-off panel", (await E("!!document.getElementById('tkp')")) === true);
  ok("it says the rules stay on the device", /على الجهاز/.test(await E("document.getElementById('tkp').textContent")));
  ok("every layer of the drawing has a rule row", (await E("document.querySelectorAll('#tkp .tk_kind').length")) === 3);

  // set the rules through the panel's own controls
  await E(`(function(){ const rows=[...document.querySelectorAll('#tkp .tk_kind')]; const set=(i,v)=>{ const s=rows[i]; s.value=v; s.onchange(); }; return 1; })()`);
  await E(`(function(){ const sel=[...document.querySelectorAll('#tkp .tk_kind')];
    const rowOf = n => sel.find(s => s.parentElement.textContent.indexOf(n) === 0);
    const a = rowOf('SLAB'); a.value='slab'; a.onchange();
    const b = rowOf('BEAM'); b.value='beam'; b.onchange(); return 1; })()`);
  await sleep(200);
  await E(`(function(){ const rows=[...document.querySelectorAll('#tkp .tk_kind')];
    const rowOf = n => rows.find(s => s.parentElement.textContent.indexOf(n) === 0).parentElement;
    const sl = rowOf('SLAB'); sl.querySelector('.tk_thickness').value='200'; sl.querySelector('.tk_thickness').onchange();
    const bm = rowOf('BEAM'); bm.querySelector('.tk_width').value='250'; bm.querySelector('.tk_width').onchange(); bm.querySelector('.tk_height').value='600'; bm.querySelector('.tk_height').onchange();
    return 1; })()`);
  await sleep(200);
  const st = JSON.parse(await E("JSON.stringify({rules:doc.takeoff.rules.map(function(r){return {layer:r.layer,kind:r.kind,th:r.thickness,width:r.width,height:r.height};})})"));
  ok("the panel writes the rules into the drawing (" + JSON.stringify(st.rules) + ")", st.rules.length === 2);

  await E("document.getElementById('tk_calc').click();1"); await sleep(400);
  const out = await E("document.getElementById('tk_out').textContent");
  ok("compute gives the hand-checked numbers (" + String(out).replace(/\n/g, ' ') + ")", /مساحات 60\.00/.test(out) && /خرسانة 14\.70/.test(out) && /شدة 86\.10/.test(out));

  // the rules survive a reload with the drawing
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html?v=" + (Date.now() + 1) }); await sleep(3000);
  const back = JSON.parse(await E("JSON.stringify({ents:doc.ents.length, rules:(doc.takeoff&&doc.takeoff.rules||[]).length})"));
  ok("rules are saved with the drawing and come back on reopen (" + back.rules + " rules, " + back.ents + " objects)", back.rules === 2 && back.ents >= 4);

  ok("no page errors", errs.length === 0);
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
