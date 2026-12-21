// The "all tools" screen itself (the row «كل الأدوات» inside the More sheet), full and unscaled: every tool with its
// icon and name, the groups, the spacing, and whether the screen scrolls. The viewport is grown to the screen's own
// height before the capture so the image is the whole list at device resolution.
const { spawn } = require("child_process");
const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 40100 + (process.pid % 300);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/shotall_" + Date.now(), "about:blank"], { stdio: "ignore" });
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
  await sleep(600);
  await E("(function(){try{openMoreMenu();return 1}catch(e){return 0}})()"); await sleep(800);
  console.log("click كل الأدوات:", await E("(function(){const b=[...document.querySelectorAll('#wiz button')].find(x=>/كل الأدوات/.test(x.textContent||'')); if(!b) return 'no row'; b.click(); return 'clicked'})()"));
  await sleep(1200);

  const read = `(function(){
    const el = document.getElementById('pop');
    if (!el) return JSON.stringify({err:'no pop'});
    const rows = [...el.querySelectorAll('button')];
    const groups = [...el.querySelectorAll('div,span,h3,h4')].filter(d => { const c = getComputedStyle(d); return (c.fontWeight === '700' || c.fontWeight === '800') && parseFloat(c.fontSize) < 15 && d.children.length === 0 && d.textContent.trim().length > 1 && d.textContent.trim().length < 40; });
    const cs = getComputedStyle(el);
    return JSON.stringify({
      title: '', ver: el.id,
      tools: rows.length, groups: groups.map(g => g.textContent.trim()),
      names: rows.map(b => b.textContent.trim().replace(/\s+/g,' ').slice(0, 46)),
      cut: rows.filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent.trim().slice(0,46)),
      sheet: { scrollHeight: el.scrollHeight, clientHeight: el.clientHeight, overflowY: cs.overflowY, height: Math.round(el.getBoundingClientRect().height) }
    });
  })()`;
  const d = JSON.parse(await E(read));
  console.log("screen:", d.title, "| data-ver:", d.ver);
  console.log("tools:", d.tools, "| groups:", d.groups.length, JSON.stringify(d.groups));
  console.log("scrolls inside:", d.sheet.scrollHeight > d.sheet.clientHeight + 1, JSON.stringify(d.sheet));
  console.log("names:", JSON.stringify(d.names));
  console.log("names cut off:", JSON.stringify(d.cut));

  const need = Math.max(915, d.sheet.scrollHeight + 80);
  if (need > 915) { await send("Emulation.setDeviceMetricsOverride", { width: 412, height: need, deviceScaleFactor: 2, mobile: true }); await sleep(700);
    await E("(function(){try{openMoreMenu();return 1}catch(e){return 0}})()"); await sleep(500);
    await E("(function(){const b=[...document.querySelectorAll('#wiz button')].find(x=>/كل الأدوات/.test(x.textContent||'')); if(b) b.click(); return 1})()"); await sleep(900); }
  const d2 = JSON.parse(await E(read));
  console.log("after resize:", JSON.stringify(d2.sheet), "viewport:", need);
  await E("(function(){const el=document.getElementById('pop'); el.style.maxHeight='none'; el.scrollTop=0; return el.scrollHeight})()");
  await sleep(500);
  console.log("after lifting the cap:", await E("(function(){const el=document.getElementById('pop');return JSON.stringify({sh:el.scrollHeight,ch:el.clientHeight,h:Math.round(el.getBoundingClientRect().height)})})()"));
  const shot = await send("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  fs.writeFileSync("/downloads/osacad-alltools-full.png", Buffer.from(shot.result.data, "base64"));
  console.log("wrote /downloads/osacad-alltools-full.png");
  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
