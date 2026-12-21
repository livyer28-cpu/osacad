// Visual check of the «كل الأدوات» fixes: search box present and filtering, a title over the quick row, the Latin key
// under the Arabic name, the guide at the end, room under the last row, and the two green buttons called out.
const { spawn } = require("child_process");
const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 41200 + (process.pid % 300);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/mn_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").split("\n")[0]; return r.result ? r.result.value : undefined; };
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/downloads/" + n, Buffer.from(r.result.data, "base64")); };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file:///tmp/osacad-new/cad/cad.html" }); await sleep(3000);
  await E(`new Promise(res=>{ const s=document.createElement('script'); s.src='file:///tmp/osa_real_fixture.js'; s.onload=()=>{ try{ osaLoadState(window.__ST,'real'); fit(1); draw(true); }catch(e){} res(1); }; s.onerror=()=>res(0); document.head.appendChild(s); })`);
  await sleep(500);
  await E("(function(){try{openMoreMenu();return 1}catch(e){return 0}})()"); await sleep(700);
  await E("(function(){const b=[...document.querySelectorAll('#wiz button')].find(x=>/كل الأدوات/.test(x.textContent||'')); if(b) b.click(); return 1})()"); await sleep(900);

  console.log(await E(`(function(){
    const pop=document.getElementById('pop');
    const search=document.getElementById('popsearchin');
    const titles=[...pop.querySelectorAll('.ptitle')].map(t=>t.textContent.trim());
    const firstBtn=pop.querySelector('.grid button');
    const nm=firstBtn?firstBtn.querySelector('.nm'):null;
    const guide=document.getElementById('guidebtn');
    const rows=[...pop.querySelectorAll('button')];
    const last=rows[rows.length-1];
    const popRect=pop.getBoundingClientRect();
    const lastRect=last?last.getBoundingClientRect():null;
    return JSON.stringify({
      search: !!search, placeholder: search?search.placeholder:'', searchTop: search?Math.round(search.getBoundingClientRect().top):0,
      firstTitle: titles[0]||'', titleCount: titles.length,
      nameStacked: nm? getComputedStyle(nm).flexDirection : 'none', keySize: nm&&nm.querySelector('i')? getComputedStyle(nm.querySelector('i')).fontSize : 'none',
      guidePresent: !!guide, guideLast: guide? (guide===last || guide.compareDocumentPosition(last)&Node.DOCUMENT_POSITION_FOLLOWING ? 'near end' : 'not end') : 'none',
      paddingBottom: getComputedStyle(pop).paddingBottom,
      rows: rows.length
    }); })()`));
  await shot("osacad-menu-1-top.png");

  // filtering
  await E("(function(){const i=document.getElementById('popsearchin'); i.value='خط'; i.dispatchEvent(new Event('input')); return 1})()"); await sleep(400);
  console.log("filter 'خط':", await E("(function(){const pop=document.getElementById('pop');const vis=[...pop.querySelectorAll('button')].filter(b=>b.style.display!=='none').map(b=>b.textContent.trim().slice(0,18));return JSON.stringify({visible:vis.length,sample:vis.slice(0,8)})})()"));
  await shot("osacad-menu-2-search.png");
  await E("(function(){const i=document.getElementById('popsearchin'); i.value='LISP'; i.dispatchEvent(new Event('input')); return 1})()"); await sleep(300);
  console.log("filter 'LISP' (latin):", await E("(function(){const pop=document.getElementById('pop');const vis=[...pop.querySelectorAll('button')].filter(b=>b.style.display!=='none').map(b=>b.textContent.trim().slice(0,18));return JSON.stringify({visible:vis.length,sample:vis.slice(0,6)})})()"));
  await E("(function(){const i=document.getElementById('popsearchin'); i.value=''; i.dispatchEvent(new Event('input')); return 1})()"); await sleep(300);

  // the two buttons Osama called out
  console.log("select/zones:", await E(`(function(){
    const pop=document.getElementById('pop');
    const rows=[...pop.querySelectorAll('button')];
    const pick=(re)=>rows.find(b=>re.test(b.textContent||''));
    const sel=pick(/^تحديد/), zn=pick(/المناطق/);
    const info=b=>b?{txt:b.textContent.trim().slice(0,20),cls:b.className,dataT:b.dataset.t||'',dataB:b.dataset.b||'',bg:getComputedStyle(b).backgroundColor,color:getComputedStyle(b).color,outline:getComputedStyle(b).outlineColor}:null;
    return JSON.stringify({sel:info(sel), zones:info(zn), tool:(typeof tool==='string'?tool:'')}); })()`));
  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
