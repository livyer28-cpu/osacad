const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 41700 + (process.pid % 200);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/q3_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").split("\n")[0]; return r.result ? r.result.value : undefined; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file:///tmp/osacad-new/cad/cad.html" }); await sleep(2800);
  await E("(function(){try{openMoreMenu();return 1}catch(e){return 0}})()"); await sleep(600);
  await E("(function(){const b=[...document.querySelectorAll('#wiz button')].find(x=>/كل الأدوات/.test(x.textContent||'')); if(b) b.click(); return 1})()"); await sleep(800);
  console.log("key sample:", await E(`(function(){const pop=document.getElementById('pop');const b=[...pop.querySelectorAll('.grid button')].find(x=>x.querySelector('.nm i')); if(!b) return 'none'; const nm=b.querySelector('.nm'), i=b.querySelector('.nm i'); return JSON.stringify({txt:b.textContent.trim().slice(0,12), flex:getComputedStyle(nm).flexDirection, keyFont:getComputedStyle(i).fontSize, keyOpacity:getComputedStyle(i).opacity})})()`));
  console.log("zones row:", await E(`(function(){const pop=document.getElementById('pop');const b=[...pop.querySelectorAll('button')].find(x=>/مناطق/.test(x.textContent||'')); if(!b) return 'none'; return JSON.stringify({txt:b.textContent.trim().slice(0,20),cls:b.className,dataB:b.dataset.b||'',bg:getComputedStyle(b).backgroundColor,color:getComputedStyle(b).color})})()`));
  console.log("openZones:", await E("(function(){try{openZones();return 'opened'}catch(e){return 'EXC '+e.message}})()")); await sleep(700);
  console.log("zones row now:", await E(`(function(){const b=[...document.querySelectorAll('button')].find(x=>/مناطق محظورة/.test(x.textContent||'')); if(!b) return 'none'; return JSON.stringify({cls:b.className,bg:getComputedStyle(b).backgroundColor,color:getComputedStyle(b).color})})()`));
  console.log("select row now:", await E(`(function(){const b=[...document.querySelectorAll('button')].find(x=>/^تحديد/.test(x.textContent||'')); if(!b) return 'none'; return JSON.stringify({cls:b.className,bg:getComputedStyle(b).backgroundColor,color:getComputedStyle(b).color})})()`));
  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
