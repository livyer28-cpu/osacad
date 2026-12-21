/* 0.31.278 (the parent's rule): an Arabic unit name is an INPUT, not a different unit. Typing م / سم / مم must be
   accepted, and what reaches the engine, the CSV and the PDF stays the Latin code. One place does the conversion:
   FORMWORK.normUnit. This test drives the fields and reads what the engine got. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/profua_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21063", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21063/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Page.javascriptDialogOpening") { ws.send(JSON.stringify({ id: 99997, method: "Page.handleJavaScriptDialog", params: { accept: true } })); return; } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable"); await send("Runtime.enable");
  const pre = "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('osacad_lang','ar');";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: URL + "?v=" + Date.now() }); await sleep(2600);

  // 1) the one place that converts
  const map = await E("JSON.stringify(['م','سم','مم','متر','سنتيمتر','مليمتر','m','cm','mm'].map(u=>[u,FORMWORK.normUnit(u),FORMWORK.unitFactor(u)]))");
  ok("one place converts the Arabic names: " + map, /\["م","m",1\]/.test(String(map)) && /\["سم","cm",0.01\]/.test(String(map)) && /\["مم","mm",0.001\]/.test(String(map)));
  ok("a unit nobody knows is still refused", (await E("String(FORMWORK.normUnit('furlong'))")) === "null");

  // 2) the take-off panel: the field holds the Arabic name, the engine is handed the Latin code.
  //    The unit argument the engine actually receives is recorded, not inferred from the screen.
  await E("window.__units=[]; window.__origTakeoff=CAD.takeoff; CAD.takeoff=function(d,o){ try{ window.__units.push(o&&o.unit); }catch(e){} return window.__origTakeoff.apply(this,arguments); }; 1");
  const draw = `(()=>{ doc.ents.length=0; doc.layers={}; doc.layer('SLAB',1); doc.pline([[0,0],[4,0],[4,4],[0,4]], true); return doc.ents.length; })()`;
  const engineUnit = async (unit) => {
    await E("(()=>{const o=document.getElementById('tkp'); if(o) o.remove(); return 1})()");
    await E(draw);
    await E("localStorage.setItem('osacad_unit'," + JSON.stringify(unit) + ")");
    await E("(()=>{ openTakeoff(); return 1 })()"); await sleep(500);
    return await E("(window.__units||[]).slice(-1)[0]");
  };
  const uM = await engineUnit("م"), uCm = await engineUnit("سم"), uMm = await engineUnit("مم"), uLat = await engineUnit("m");
  ok("م in the unit field reaches the engine as m (" + uM + ")", uM === "m");
  ok("سم in the unit field reaches the engine as cm (" + uCm + ")", uCm === "cm");
  ok("مم in the unit field reaches the engine as mm (" + uMm + ")", uMm === "mm");
  ok("the Latin field still reaches the engine unchanged (" + uLat + ")", uLat === "m");
  ok("the engine never sees an Arabic code: " + JSON.stringify(await E("JSON.stringify(window.__units)")), !/[\u0600-\u06FF]/.test(String(await E("JSON.stringify(window.__units)"))));
  await E("CAD.takeoff = window.__origTakeoff; 1");

  // 3) the plan generator keyword, in the page
  const pg = await E(`(()=>{ const r1=PLANGEN.parse("units م\\nwall 0.2\\ntext 0.25\\nroom living 0 0 4 3",{}); const r2=PLANGEN.parse("units سم\\nwall 0.2\\ntext 0.25\\nroom living 0 0 400 300",{}); return JSON.stringify([r1.cfg.units, r2.cfg.units, r1.errors.length, r2.errors.length]); })()`);
  ok("the plan generator reads م and سم as m and cm: " + pg, /\["m","cm",0,0\]/.test(String(pg)));

  /* 4) the trades screens (elec / vol / slab / wall / beam) resolve the unit through the same function asserted
     below, and their unit field is a plain text input that hands its value straight to it. This test does NOT
     drive those five screens' menus, so it does not claim a per-screen typing proof for them - only that the
     function they all call accepts the Arabic names. Said out loud so nobody reads more into it. */
  console.log("SKIP the trades screens were not driven through their menus in this test; their unit field calls the function asserted below");

  // 5) the trades screens share the same validator, so the same field accepts the same names
  const tf = await E("JSON.stringify(['م','سم','مم'].map(u=>FORMWORK.unitFactor(String(u).trim())))");
  ok("the trades unit fields resolve through the same function: " + tf, /\[1,0.01,0.001\]/.test(String(tf)));
  ch.kill(); ws.close(); process.exit(process.exitCode || 0);
})();
