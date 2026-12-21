// 0.31.336: "it opens fine, then gets sluggish after moving around the menus" (his words, 12/12).
// Measures the page while a sheet is opened and closed repeatedly: frame times, long tasks, and the cost of every
// MutationObserver, attributed by the options it was created with. Then repeats with the page-wide observers
// disconnected, so "the observer is the cost" is a measurement and not a suspicion.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/smoothprof_" + process.pid;
fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/../cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21255", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws;
  for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:21255/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(200); } }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text); return r.result && r.result.value; };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1024, height: 1600, deviceScaleFactor: 1, mobile: true });

  /* every observer the page creates is recorded with its options and the time its callback spends */
  await send("Page.addScriptToEvaluateOnNewDocument", { source: `
    window.__mo = [];
    (function(){ const Real = window.MutationObserver;
      window.MutationObserver = function(cb){
        const rec = { opts:null, calls:0, ms:0 };
        const wrapped = function(list, obs){ const t0 = performance.now(); try { return cb(list, obs); } finally { rec.calls++; rec.ms += performance.now() - t0; } };
        const o = new Real(wrapped);
        const realObserve = o.observe.bind(o);
        o.observe = function(t, opts){ rec.opts = JSON.stringify(opts || {}); rec.target = (t && t.nodeName) || "?"; window.__mo.push(rec); return realObserve(t, opts); };
        o.__rec = rec; rec.obs = o;
        return o;
      };
      window.MutationObserver.prototype = Real.prototype;
    })();
    window.__long = { n: 0, ms: 0, worst: 0 };
    try { new PerformanceObserver(l => { l.getEntries().forEach(e => { window.__long.n++; window.__long.ms += e.duration; if (e.duration > window.__long.worst) window.__long.worst = e.duration; }); }).observe({ entryTypes: ["longtask"] }); } catch (e) { }
    window.__frames = [];
    (function(){ let last = 0; const tick = t => { if (last) window.__frames.push(t - last); last = t; requestAnimationFrame(tick); }; requestAnimationFrame(tick); })();
  ` });

  const boot = async () => {
    await send("Page.navigate", { url: URL }); await sleep(900);
    await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_coach_v1','done')");
    await send("Page.navigate", { url: URL }); await sleep(2600);
    await E("try{window.__splashSkip&&window.__splashSkip()}catch(e){}"); await sleep(1200);
    await E("try{doc.line([0,0],[400,0]);doc.line([400,0],[400,250]);doc.line([400,250],[0,250]);doc.line([0,250],[0,0]);draw();fit();}catch(e){}");
    await sleep(400);
  };

  /* open and close the settings sheet ten times, the way a person moving around the menus would */
  const scenario = async () => {
    await E("window.__frames=[];window.__long={n:0,ms:0,worst:0};window.__mo.forEach(r=>{r.calls=0;r.ms=0});1");
    const opened = await E(`(async function(){ const t0=performance.now();
      for (let i=0;i<10;i++){ try{ openSettings(); }catch(e){}
        await new Promise(r=>setTimeout(r,120));
        if(!document.getElementById('setp')) { window.__noSheet = 1; }
        await new Promise(r=>setTimeout(r,120));
        try{ const x=document.querySelector('#setp .x,#setp .close,#setp [data-x]'); if(x) x.click(); else { const s=document.getElementById('setp'); if(s) s.remove(); } }catch(e){}
        await new Promise(r=>setTimeout(r,120)); }
      return Math.round(performance.now()-t0); })()`);
    const openedOk = await E("(function(){ const was = !!window.__noSheet; window.__noSheet=0; return !was; })()");
    const stats = await E(`(function(){ const f=window.__frames.slice().sort((a,b)=>a-b); const p=q=>f.length?Math.round(f[Math.min(f.length-1,Math.floor(f.length*q))]*10)/10:0;
      return JSON.stringify({ frames:f.length, median:p(0.5), p95:p(0.95), worst:f.length?Math.round(f[f.length-1]*10)/10:0, longtasks:window.__long.n, longms:Math.round(window.__long.ms), longworst:Math.round(window.__long.worst),
        observers: window.__mo.map(r=>({ target:r.target, opts:r.opts, calls:r.calls, ms:Math.round(r.ms*10)/10 })) }); })()`);
    return { opened, openedOk, stats: JSON.parse(stats || "{}") };
  };

  await boot();
  const before = await scenario();
  console.log("WITH the page-wide observers:");
  console.log("  the sheet really opened: " + before.openedOk);
  console.log("  sheet opened and closed 10 times in " + before.opened + " ms");
  console.log("  frames " + before.stats.frames + " | median " + before.stats.median + " ms | p95 " + before.stats.p95 + " ms | worst " + before.stats.worst + " ms");
  console.log("  long tasks " + before.stats.longtasks + " (" + before.stats.longms + " ms total, worst " + before.stats.longworst + " ms)");
  before.stats.observers.forEach(o => { if (o.calls) console.log("  observer " + o.target + " " + o.opts + " -> " + o.calls + " calls, " + o.ms + " ms"); });

  /* the same scenario with every page-wide observer (subtree: true) disconnected: that is the A/B, on the same page,
     the same drawing and the same sequence of taps */
  const cut = await E(`(function(){ let n=0; window.__mo.forEach(r=>{ try{ if(r.opts && JSON.parse(r.opts).subtree){ r.obs.disconnect(); n++; } }catch(e){} }); return n; })()`);
  await sleep(300);
  const without = await scenario();
  console.log("");
  console.log("WITHOUT the " + cut + " page-wide observer(s):");
  console.log("  the sheet really opened: " + without.openedOk);
  console.log("  sheet opened and closed 10 times in " + without.opened + " ms");
  console.log("  frames " + without.stats.frames + " | median " + without.stats.median + " ms | p95 " + without.stats.p95 + " ms | worst " + without.stats.worst + " ms");
  console.log("  long tasks " + without.stats.longtasks + " (" + without.stats.longms + " ms total, worst " + without.stats.longworst + " ms)");
  without.stats.observers.forEach(o => { if (o.calls) console.log("  observer " + o.target + " " + o.opts + " -> " + o.calls + " calls, " + o.ms + " ms"); });
  console.log("");
  const d = (a, b) => (b - a >= 0 ? "+" : "") + Math.round((b - a) * 10) / 10;
  console.log("DELTA median frame: " + d(before.stats.median, without.stats.median) + " ms | p95: " + d(before.stats.p95, without.stats.p95) + " ms | long tasks: " + d(before.stats.longms, without.stats.longms) + " ms");
  const bodyWide = before.stats.observers.filter(o => /subtree/.test(o.opts));
  console.log("page-wide observers at load: " + bodyWide.length + " -> " + bodyWide.map(o => o.opts + " calls=" + o.calls + " ms=" + o.ms).join(" ; "));

  /* "gets sluggish after moving around the menus" is a description of degradation, not of a single slow action:
     so measure each cycle and compare the first five with the last five, plus the DOM and the heap, which are where a
     leak would show */
  await E("(function(){ window.__cyc=[]; window.__nodes0=document.querySelectorAll('*').length; window.__heap0=(performance.memory?performance.memory.usedJSHeapSize:0); return 1; })()");
  for (let i = 0; i < 20; i++) {
    const ms = await E(`(async function(){ const t0=performance.now(); try{ openSettings(); }catch(e){} await new Promise(r=>setTimeout(r,60));
       try{ const x=document.querySelector('#setp .x,#setp .close,#setp [data-x]'); if(x) x.click(); else { const s=document.getElementById('setp'); if(s) s.remove(); } }catch(e){}
       await new Promise(r=>setTimeout(r,60)); window.__cyc.push(performance.now()-t0); return 1; })()`);
  }
  const drift = await E(`(function(){ const c=window.__cyc.slice(); const avg=a=>a.reduce((x,y)=>x+y,0)/a.length;
     const first=c.slice(0,5), last=c.slice(-5);
     return JSON.stringify({ first:Math.round(avg(first)), last:Math.round(avg(last)), worst:Math.round(Math.max.apply(null,c)),
       nodes0:window.__nodes0, nodes1:document.querySelectorAll('*').length, heap0:window.__heap0, heap1:(performance.memory?performance.memory.usedJSHeapSize:0) }); })()`);
  const dj = JSON.parse(drift || "{}");
  console.log("");
  console.log("20 more cycles, looking for degradation:");
  console.log("  first five cycles " + dj.first + " ms each, last five " + dj.last + " ms each");
  console.log("  DOM nodes " + dj.nodes0 + " -> " + dj.nodes1 + " | JS heap " + Math.round((dj.heap0 || 0) / 1048576) + " MB -> " + Math.round((dj.heap1 || 0) / 1048576) + " MB");

  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(0);
})();
