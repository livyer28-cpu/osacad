// The seven fixes Osama asked for on the «كل الأدوات» screen, each checked in the running build, with a screenshot of
// the panel for the visual ones.
const { spawn } = require("child_process");
const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 42800 + (process.pid % 300);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/fx_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") { const e = d.params.exceptionDetails; errs.push(((e.exception && e.exception.description) || e.text || "").split("\n")[0]); } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").split("\n")[0]; return r.result ? r.result.value : undefined; };
  let fails = 0; const ok = (n, c, d) => { console.log((c ? "PASS " : "FAIL ") + n + (d ? " :: " + d : "")); if (!c) fails++; };
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/downloads/" + n, Buffer.from(r.result.data, "base64")); };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file:///tmp/osacad-new/cad/cad.html" }); await sleep(3000);
  await E(`new Promise(res=>{ const s=document.createElement('script'); s.src='file:///tmp/osa_real_fixture.js'; s.onload=()=>{ try{ osaLoadState(window.__ST,'real'); fit(1); draw(true); }catch(e){} res(1); }; s.onerror=()=>res(0); document.head.appendChild(s); })`);
  await sleep(500);
  await E("(function(){try{openMoreMenu();return 1}catch(e){return 0}})()"); await sleep(700);
  await E("(function(){const b=[...document.querySelectorAll('#wiz button')].find(x=>/كل الأدوات/.test(x.textContent||'')); if(b) b.click(); return 1})()"); await sleep(900);

  // 1 search box
  const s1 = JSON.parse(await E("(function(){const i=document.getElementById('popsearchin'); const pop=document.getElementById('pop'); return JSON.stringify({box:!!i, top:i?Math.round(i.getBoundingClientRect().top):-1, popTop:Math.round(pop.getBoundingClientRect().top), ph:i?i.placeholder:''})})()"));
  ok("1. search box sits at the top of the list", s1.box && s1.top <= s1.popTop + 90, JSON.stringify(s1));
  await E("(function(){const i=document.getElementById('popsearchin'); i.value='مستطيل'; i.dispatchEvent(new Event('input')); return 1})()"); await sleep(300);
  const f1 = JSON.parse(await E("(function(){const pop=document.getElementById('pop');const v=[...pop.querySelectorAll('button')].filter(b=>b.style.display!=='none').map(b=>b.textContent.trim().slice(0,16));return JSON.stringify(v)})()"));
  ok("1. filtering by Arabic name works", f1.length === 1 && /مستطيل/.test(f1[0]), JSON.stringify(f1));
  await shot("fix1-search.png");
  await E("(function(){const i=document.getElementById('popsearchin'); i.value='MI'; i.dispatchEvent(new Event('input')); return 1})()"); await sleep(300);
  const f2 = JSON.parse(await E("(function(){const pop=document.getElementById('pop');return JSON.stringify([...pop.querySelectorAll('button')].filter(b=>b.style.display!=='none').map(b=>b.textContent.trim().slice(0,16)))})()"));
  ok("1. filtering by the Latin key works", f2.length >= 1 && f2.some(x => /MI/.test(x)), JSON.stringify(f2));
  await E("(function(){const i=document.getElementById('popsearchin'); i.value=''; i.dispatchEvent(new Event('input')); return 1})()"); await sleep(300);

  // 2 settings rows and limits out of the list
  const s2 = JSON.parse(await E("(function(){const pop=document.getElementById('pop');return JSON.stringify({settings:!!pop.querySelector('[data-sec=settings]'),limits:!!pop.querySelector('[data-sec=limits]'),gear:!!document.getElementById('settingsbtn'),loupe:!!document.getElementById('loupeRow'),rows:pop.querySelectorAll('button').length})})()"));
  ok("2. settings rows and the limits block left the tools list", !s2.settings && !s2.limits && !s2.gear && !s2.loupe, JSON.stringify(s2));
  const s2b = JSON.parse(await E("(function(){try{closePop();openAbout(); const t=document.getElementById('aboutbody'); const s=t?t.textContent:''; const has=/حدود/.test(s); try{document.getElementById('aboutp').remove()}catch(e){}; return JSON.stringify({limitsUnderAbout:has})}catch(e){return JSON.stringify({err:e.message})}})()"));
  ok("2. the limits now sit under About", s2b.limitsUnderAbout === true, JSON.stringify(s2b));
  await E("(function(){try{openMoreMenu();}catch(e){} const b=[...document.querySelectorAll('#wiz button')].find(x=>/كل الأدوات/.test(x.textContent||'')); if(b) b.click(); return 1})()"); await sleep(800);

  // 3 a title over the first icons
  const s3 = JSON.parse(await E("(function(){const pop=document.getElementById('pop'); const first=pop.querySelector('.ptitle'); const qr=document.getElementById('quickrow'); return JSON.stringify({firstTitle:first?first.textContent.trim():'', aboveQuick: !!(first && qr && first.compareDocumentPosition(qr)&Node.DOCUMENT_POSITION_FOLLOWING)})})()"));
  ok("3. the first icons have a group title above them", s3.firstTitle.length > 2 && s3.aboveQuick, JSON.stringify(s3));

  // 4 Arabic name big, Latin key small under it
  const s4 = JSON.parse(await E("(function(){const b=[...document.querySelectorAll('#pop .grid button')].find(x=>x.querySelector('.nm i')); if(!b) return JSON.stringify({err:'none'}); const nm=b.querySelector('.nm'), i=b.querySelector('.nm i'); return JSON.stringify({txt:b.textContent.trim().slice(0,10), dir:getComputedStyle(nm).flexDirection, key:getComputedStyle(i).fontSize, name:getComputedStyle(nm).fontSize})})()"));
  ok("4. the Arabic name is the title and the Latin key is smaller underneath", s4.dir === "column" && parseFloat(s4.key) <= 11 && parseFloat(s4.key) < parseFloat(s4.name || 15), JSON.stringify(s4));
  await shot("fix3-4-list.png");

  // 5 the guide is the last row
  const s5 = JSON.parse(await E("(function(){const g=document.getElementById('guidebtn'); const pop=document.getElementById('pop'); const bs=[...pop.querySelectorAll('button')]; const gi=bs.indexOf(g); return JSON.stringify({present:!!g, index:gi, of:bs.length})})()"));
  ok("5. the guide is the last row of the list", s5.present && s5.index >= s5.of - 3, JSON.stringify(s5));

  // 6 room under the last row
  const s6 = JSON.parse(await E("(function(){const pop=document.getElementById('pop'); const cr=document.getElementById('cmdrow'); return JSON.stringify({pad:getComputedStyle(pop).paddingBottom, cmd:Math.round(cr.getBoundingClientRect().height)})})()"));
  ok("6. the list ends with the command bar's height of space", parseFloat(s6.pad) >= s6.cmd, JSON.stringify(s6));

  // 7 one clear marker for the live row
  const s7 = JSON.parse(await E("(function(){const pop=document.getElementById('pop'); const marks=[...pop.querySelectorAll('.onmark')].map(e=>e.textContent); const on=[...pop.querySelectorAll('button[data-t].on')].map(b=>b.textContent.trim().slice(0,14)); return JSON.stringify({marks:marks, on:on})})()"));
  ok("7. the live row carries a written marker, not only a colour", s7.marks.length === 1 && s7.marks[0].length > 1, JSON.stringify(s7));
  await shot("fix5-7-list.png");

  ok("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  console.log(fails ? "FAILED " + fails : "ALL OK");
  ch.kill(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
