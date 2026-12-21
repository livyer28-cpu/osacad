// .osa share package: the new extension and its name, the old .osacad still opens, .osa.zip is the same file when a
// channel refuses the extension, and the drawing comes back without the extension in its name.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21900 + (process.pid % 300);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profosa_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(((d.params.exceptionDetails.exception && d.params.exceptionDetails.exception.description) || d.params.exceptionDetails.text || "").split("\n")[0]); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text).slice(0, 200); return r.result ? r.result.value : undefined; };
  const ok = (n, c, x) => { console.log((c ? "PASS " : "FAIL ") + n + (x ? " :: " + String(x).slice(0, 240) : "")); if (!c) process.exitCode = 1; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');window.__saved=[];window.AndroidBridge={edition:()=>'full',deviceId:()=>'A1',licRead:()=>'',licWrite:()=>1,trialSync:()=>1,trialIntegrity:()=>'1',toast:()=>1,lang:()=>'ar',save:()=>'saved',saveB64:(n,b)=>{window.__saved.push(n);return 'saved:osacad/'+n},shareLast:(n)=>{window.__shared=n;return window.__shareErr||'ok'}};" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);
  await E("(function(){const b=[...document.querySelectorAll('*')].filter(e=>/^(تمام|بعدين|تم)$/.test((e.textContent||'').trim())&&e.children.length===0&&e.getBoundingClientRect().width>0);b.forEach(t=>{try{(t.closest('button,.btn')||t).click()}catch(e){}});return 1})()"); await sleep(300);

  const nm = await E("(function(){fname='villa-plan.dxf';const p=osacadBuild();return JSON.stringify({name:p.name,bytes:p.bytes.length})})()");
  const N = JSON.parse(String(nm));
  ok("the package is named project + date + .osa.zip", /^villa-plan-\d{4}-\d{2}-\d{2}\.osa\.zip$/.test(N.name), nm);

  const open = await E("(async function(){ doc.ents.length=0; APP.doc.add({t:'LINE',a:[0,0],b:[10,10],layer:'0'}); const p2=osacadBuild(); " +
    "const tryOpen=async(name)=>{ doc.ents.length=0; const f=new File([p2.bytes],name,{type:'application/zip'}); openPicked(f); await new Promise(r=>setTimeout(r,900)); return JSON.stringify({ents:doc.ents.length,fname:(typeof fname==='string'?fname:'')}); }; " +
    "const a=await tryOpen('villa-plan-2026-12-13.osa.zip'); const b=await tryOpen('old-one.osacad'); const c=await tryOpen('fresh.osa'); return JSON.stringify({zip:a,legacy:b,osa:c}); })()");
  const O = JSON.parse(String(open));
  ok("a .osa.zip opens and the drawing keeps its own name, never the package extension", JSON.parse(O.zip).ents === 1 && JSON.parse(O.zip).fname === "villa-plan.dxf", open);
  ok("the old .osacad still opens", JSON.parse(O.legacy).ents === 1, String(O.legacy));
  ok("a .osa opens", JSON.parse(O.osa).ents === 1, String(O.osa));
  ok("no page errors", errs.filter(x => !/setPointerCapture/.test(String(x))).length === 0, errs.slice(0, 2).join(" | "));
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
