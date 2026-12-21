// Inventory of every icon the app shows, taken from the running page: the top bar, the side rail, and the "all tools"
// panel - with each one's id, its visible name, its icon markup, its position on screen, and the group it sits in.
const { spawn } = require("child_process");
const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 40600 + (process.pid % 300);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/inv_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").split("\n")[0]; return r.result ? r.result.value : undefined; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file:///tmp/osacad-new/cad/cad.html" }); await sleep(3000);
  await E(`new Promise(res=>{ const s=document.createElement('script'); s.src='file:///tmp/osa_real_fixture.js'; s.onload=()=>{ try{ osaLoadState(window.__ST,'real'); fit(1); draw(true); }catch(e){} res(1); }; s.onerror=()=>res(0); document.head.appendChild(s); })`);
  await sleep(700);

  const dumpTop = await E(`(function(){
    const out=[]; const bar=document.getElementById('bar');
    [...bar.querySelectorAll('button')].forEach((b,i)=>{ const r=b.getBoundingClientRect();
      out.push({ where:'topbar', idx:i, id:b.id||'', label:(b.getAttribute('aria-label')||b.textContent||'').trim().replace(/\\s+/g,' ').slice(0,60),
        title:(b.title||''), svg:(b.querySelector('svg')?b.querySelector('svg').outerHTML:''), rect:[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)] }); });
    return JSON.stringify(out); })()`);
  const top = JSON.parse(dumpTop);

  const dumpDock = await E(`(function(){
    const out=[]; const d=document.getElementById('dock');
    [...d.querySelectorAll('button')].forEach((b,i)=>{ const r=b.getBoundingClientRect();
      out.push({ where:'dock', idx:i, id:b.dataset.dk||b.id||'', label:(b.getAttribute('aria-label')||b.textContent||'').trim().replace(/\\s+/g,' ').slice(0,60),
        svg:(b.querySelector('svg')?b.querySelector('svg').outerHTML:''), rect:[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)] }); });
    return JSON.stringify(out); })()`);
  const dock = JSON.parse(dumpDock);

  await E("(function(){try{openMoreMenu();return 1}catch(e){return 0}})()"); await sleep(800);
  await E("(function(){const b=[...document.querySelectorAll('#wiz button')].find(x=>/كل الأدوات/.test(x.textContent||'')); if(b) b.click(); return 1})()"); await sleep(1000);
  const dumpPop = await E(`(function(){
    const pop=document.getElementById('pop'); if(!pop) return '[]';
    const out=[]; let group='';
    const walk=(node)=>{ [...node.children].forEach(el=>{
      if (el.tagName==='BUTTON') { const r=el.getBoundingClientRect();
        out.push({ where:'alltools', group:group, id:el.id||el.dataset.cmd||el.dataset.q||'', label:(el.getAttribute('aria-label')||el.textContent||'').trim().replace(/\\s+/g,' ').slice(0,80),
          svg:(el.querySelector('svg')?el.querySelector('svg').outerHTML:''), rect:[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)] });
      } else {
        const c=getComputedStyle(el);
        if (el.children.length===0 && el.textContent.trim().length>1 && el.textContent.trim().length<40 && parseFloat(c.fontWeight)>=700 && parseFloat(c.fontSize)<16) group=el.textContent.trim();
        walk(el);
      } }); };
    walk(pop);
    return JSON.stringify(out); })()`);
  const pop = JSON.parse(dumpPop);

  const out = { taken: new Date().toISOString(), page: await E("window.OSACAD_VER || ''"), topbar: top, dock: dock, alltools: pop };
  fs.writeFileSync("/downloads/osacad-icons.json", JSON.stringify(out, null, 1));
  console.log("topbar:", top.length, "| dock:", dock.length, "| alltools:", pop.length, "| groups:", [...new Set(pop.map(p => p.group))].length);
  console.log("topbar labels:", JSON.stringify(top.map(t => t.label)));
  console.log("dock labels:", JSON.stringify(dock.map(t => t.label)));
  console.log("groups:", JSON.stringify([...new Set(pop.map(p => p.group))]));
  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
