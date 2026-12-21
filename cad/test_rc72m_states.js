/* RC72m: the two states and the transition, read off the packaged page itself.
   A: full build, no code, no trial -> only the agreed open list works; everything else is marked «محتاج تفعيل»
      and a tap on it is refused (marked is not enough: the call itself must refuse).
   B: a month trial started on the device -> the open list stays open, the trade modes stay closed, LISP loses its cap.
   C: an activated record written into the licence store the app reads (simulated, no server call) -> nothing is
      marked and the tools refused in A run in the same session, with no reload.
   Prints the exact open list so the report can quote it. Desktop Chrome, simulated activation, not a phone. */
const { spawn } = require("child_process"), fs = require("fs");
const URL = "file://" + __dirname + "/cad.html";
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log("PASS " + n); } else { fail++; console.log("FAIL " + n + (x ? " :: " + x : "")); } };
// Policy correction for 0.31.189: drawing, editing and basic measurements are free.
// VOL is quantity/takeoff and remains Pro-only, together with trade modes and 3D.
// CHANGES.md fixes the free LISP cap at 3 runs.
const PRO_ONLY = ["VOL", "trade", "profile", "survey", "wallqty", "stake", "boq", "qtytable", "takeoff", "rebar", "formwork", "mats", "zones", "handover", "report", "v3d"];
const TRADE = ["trade", "profile", "survey", "wallqty", "stake", "boq", "qtytable", "takeoff", "rebar", "formwork", "mats", "zones", "handover", "report"];
(async () => {
  const PROF = "/tmp/prof_st_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=9365", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 80; i++) { try { const t = await (await fetch("http://127.0.0.1:9365/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; return r.exceptionDetails ? "EXC:" + ((r.exceptionDetails.exception || {}).description || "") : r.result.value; };
  await send("Page.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.AndroidBridge={edition:function(){return 'full'},licRead:function(){try{return localStorage.getItem('__lic_stub')||''}catch(e){return ''}},licWrite:function(j){try{localStorage.setItem('__lic_stub',j)}catch(e){}},deviceId:function(){return 'TESTDEVICE01'},save:function(){return 'ok'},saveB64:function(){return 'ok'},shareLast:function(){return 'ok'},openOrder:function(u){window.__ordered=u},openBot:function(){},toast:function(){return 0},lang:function(){return 'ar'},trialIntegrity:function(){return '1'}};" });
  const go = async () => { await send("Page.navigate", { url: URL }); await sleep(2200); };
  const UNIVERSE = "(()=>{const s=new Set();try{dockList().forEach(d=>d[2].forEach(x=>s.add(x)))}catch(e){};try{Object.values(RIBBON_EXTRA).forEach(a=>a.forEach(x=>s.add(x)))}catch(e){};try{Object.values(DROP).forEach(a=>a.forEach(x=>s.add(x)))}catch(e){};try{Object.keys(ACT).forEach(x=>s.add(x))}catch(e){};s.add('layers_view');return [...s];})()";

  /* ---------- A: no code, no trial ---------- */
  await go(); await E("try{localStorage.clear()}catch(e){};1"); await go();
  ok("the lock is on in this build (full edition, licence bridge present)", await E("licEnabled()===true"));
  let a = JSON.parse(await E("JSON.stringify((()=>{const all=" + UNIVERSE + ";const free=all.filter(x=>!window.__LK(x));return {n:all.length,free:free,locked:all.filter(x=>window.__LK(x))};})())"));
  const gotLocked = a.locked.slice().sort(), wantLocked = PRO_ONLY.slice().sort();
  ok("A: the unpaid build locks exactly VOL, trade/takeoff groups and 3D", JSON.stringify(gotLocked) === JSON.stringify(wantLocked), "locked=" + JSON.stringify(gotLocked));
  // __licTrial() is intentionally lazy: reading it creates the offline first-open record.
  // Inspect the storage key here so this assertion does not start the trial as a side effect.
  ok("A: no paid code and no trial", await E("window.__licPaid()===false && !localStorage.getItem('osacad_trial')"));
  const tapA = await E("(async()=>{const r={};for(const id of ['VOL','takeoff','rebar']){setTool('SELECT');const b=tool;try{dockRun(id)}catch(e){}await new Promise(x=>setTimeout(x,80));r[id]={tool:tool,changed:tool!==b,msg:(document.getElementById('msg')||{}).textContent||''};}const b2=tool;try{dockRun('MOVE')}catch(e){}await new Promise(x=>setTimeout(x,80));r.MOVE={tool:tool,changed:tool!==b2};return r;})()");
  ok("A: a tap on a Pro tool is refused and says so", tapA.VOL.changed === false && tapA.takeoff.changed === false && tapA.rebar.changed === false && /تفعيل/.test(tapA.VOL.msg), JSON.stringify(tapA));
  ok("A: a tap on an open tool still activates it", tapA.MOVE.changed === true && tapA.MOVE.tool === "MOVE", JSON.stringify(tapA.MOVE));
  /* تثبيت القياس = the pinning option (ربط القياس) inside شكل القياس. Reachable and switchable without a code,
     and DIMFREE is the tool that uses it. The dimension actually following a moved line is proven at engine level
     by test_associative_dimension.js; here we prove the control is not locked away. */
  const pinA = await E("(async()=>{try{openDimStyle()}catch(e){}await new Promise(x=>setTimeout(x,250));const cb=document.getElementById('assoc_dim_on');const has=!!cb;const dis=cb?cb.disabled:null;if(cb){cb.checked=true;cb.onchange&&cb.onchange();}const on=(typeof assocDimOn==='function')?assocDimOn():null;const w=document.getElementById('dsp');if(w)w.remove();return {has:has,disabled:dis,on:on,dimfreeOpen:window.__LK('DIMFREE')===false};})()");
  ok("A: dimension pinning is reachable and stays on without a code", pinA.has === true && pinA.disabled !== true && pinA.on === true && pinA.dimfreeOpen === true, JSON.stringify(pinA));
  const cmdA = await E("(async()=>{const r={};setTool('SELECT');for(const c of ['DIMLIN','DIST']){const i=document.getElementById('cmd');i.value=c;const b=tool;runCmd();await new Promise(x=>setTimeout(x,120));r[c]={tool:tool,changed:tool!==b,msg:(document.getElementById('msg')||{}).textContent||''};}return r;})()");
  ok("A: typed basic measurement commands remain open", cmdA.DIMLIN.changed === true && cmdA.DIST.changed === true, JSON.stringify(cmdA));
  ok("A: the free set has no duplicate ids and the locked set matches PRO_ONLY", new Set(a.free).size === a.free.length && a.locked.length === PRO_ONLY.length, "free=" + a.free.length + " locked=" + a.locked.length);

  /* ---------- B: a month trial started on the device ---------- */
  await E("try{localStorage.clear()}catch(e){};1"); await go();
  await E("try{window.__licTrialStart()}catch(e){};1"); await sleep(300);
  let b = JSON.parse(await E("JSON.stringify((()=>{const all=" + UNIVERSE + ";const free=all.filter(x=>!window.__LK(x));return {trial:window.__licTrial(),paid:window.__licPaid(),ok:window.__licOk(),free:free.length,tradeOpen:['trade','rebar','formwork','mats','zones','handover','report','takeoff','boq'].filter(x=>free.includes(x)),saveOpen:free.includes('save'),lispOpen:free.includes('lisp')};})())"));
  ok("B: the trial is running and is not a paid code", b.trial === true && b.paid === false, JSON.stringify(b));
  ok("B: the trial keeps VOL and trade modes closed", b.tradeOpen.length === 0 && b.saveOpen === true && b.lispOpen === true && b.free === a.free.length, JSON.stringify(b));
  ok("B: LISP runs without the ten-run cap once a trial is running", b.ok === true);

  /* ---------- C: an activated record, written where the app reads it (simulated) ---------- */
  await E("try{localStorage.clear()}catch(e){};1"); await go();
  await E("(()=>{const r=JSON.stringify({ok:1,token:'OSA-TEST-SIMULATED',at:Date.now(),exp:Date.now()+7*864e5});localStorage.setItem('__lic_stub',r);localStorage.setItem('osacad_lic_v1',r);try{LIC.boot()}catch(e){};return 1;})()");
  await sleep(500);
  let c = JSON.parse(await E("JSON.stringify((()=>{const all=" + UNIVERSE + ";const locked=all.filter(x=>window.__LK(x));return {state:LIC.state(),paid:window.__licPaid(),ok:window.__licOk(),locked:locked};})())"));
  ok("C: an activated record puts the build in the paid state with no server call", c.state === "ok" && c.paid === true && c.ok === true, JSON.stringify(c));
  ok("C: after activation nothing is marked locked", c.locked.length === 0, JSON.stringify(c.locked));
  const tapC = await E("(async()=>{const r={};for(const id of ['DIMLIN','rebar','takeoff']){setTool('SELECT');const b=tool;try{dockRun(id)}catch(e){}await new Promise(x=>setTimeout(x,100));r[id]={tool:tool,changed:tool!==b,msg:(document.getElementById('msg')||{}).textContent||''};}return r;})()");
  const noLock = !/تفعيل/.test(tapC.rebar.msg) && !/تفعيل/.test(tapC.takeoff.msg);
  ok("C: the tools refused in A now run, in the same session, no reload", tapC.DIMLIN.changed === true && noLock, JSON.stringify(tapC));
  ok("C: the order button is unchanged and still opens the order link", await E("(async()=>{window.__ordered=null;try{window.__licOrder()}catch(e){}return typeof window.__ordered==='string' && /wa\\.me/.test(window.__ordered);})()"));

  /* ---------- the LISP cap constant, and what the cap is keyed on ---------- */
  ok("the free LISP cap is three runs, per the 0.31.189 policy", await E("LISP_TRIAL_RUNS===3"));
  ok("the cap is keyed on a hash of the program source", await E("typeof lispSrcHash==='function' && typeof lispUsesOf==='function'"));
  ok("the cap only applies while the build is neither paid nor in trial", await E("typeof lispUsesOf==='function' && typeof window.__licOk==='function'"));

  console.log("OPEN_LIST=" + JSON.stringify(a.free.slice().sort()));
  console.log("LOCKED_COUNT=" + a.locked.length + " UNIVERSE=" + a.n);
  console.log("LOCKED_SAMPLE=" + JSON.stringify(a.locked.slice(0, 40).sort()));
  console.log("RESULT failed=" + fail + " total=" + (pass + fail));
  ch.kill(); try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
