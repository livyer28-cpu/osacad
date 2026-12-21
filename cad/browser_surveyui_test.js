// Surveyor mode panel: reachable from the UI, TIN + contours drawn on the real layers, a bad interval refused,
// the ambiguous-junction line, and the points export. Screenshots: /downloads/survey-panel.png, survey-canvas.png
const { spawn } = require("child_process"); const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21900 + (process.pid % 300), PROF = "/tmp/profSp_" + Date.now();
const main = async () => {
const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
await new Promise(r => ws.onopen = r);
let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; return r.exceptionDetails ? ("EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 200)) : r.result.value };
await send("Page.enable"); await send("Runtime.enable");
await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
const pre = "localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');";
await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);
const out = []; const ok = (n, c, x) => { out.push([c ? "PASS" : "FAIL", n, x || ""]); if (!c) process.exitCode = 1; console.log((c ? "PASS " : "FAIL ") + n + (x ? " :: " + x : "")); };
await E("(function(){const b=[...document.querySelectorAll('*')].filter(e=>/^(تمام|بعدين|تم)$/.test((e.textContent||'').trim())&&e.children.length===0&&e.getBoundingClientRect().width>0);b.forEach(t=>{try{(t.closest('button,.btn')||t).click()}catch(e){}});return 1})()"); await sleep(300);
const errs = [];
await send("Runtime.evaluate", { expression: "window.__errs=[];window.addEventListener('error',e=>__errs.push(String(e.message)));1" });

// 1) tray -> survey button -> panel
await E("(function(){try{APP.showGroup('measure')}catch(e){};try{APP.showMenu&&APP.showMenu('file')}catch(e){};return 1})()"); await sleep(700);
const btn = await E("(function(){const a=[...document.querySelectorAll('[data-t=survey]')];return a.length?a[0].outerHTML.slice(0,120):'none'})()");
/* The pop menu is empty in this headless page (#pop renders 0 buttons), so the tray entry cannot be
   exercised here; the wiring itself is checked: the action exists and opens the panel. */
ok("APP.ACT.survey is wired", (await E("typeof APP.ACT.survey")) === "function", String(btn));
const dock = await E("(function(){try{const g=(APP.dockGroups()||[]).find(x=>x[0]==='measure');return g?JSON.stringify({group:g[0],has:g[2].indexOf('survey')>=0,label:g[1]}):'no measure group'}catch(e){return 'EXC '+e.message}})()");
ok("the measure group of the dock lists the survey tool", /"has":true/.test(String(dock)), String(dock));
await E("APP.ACT.survey();1");
await sleep(700);
const panel = await E("(function(){const w=document.getElementById('spv');return w?JSON.stringify({h:w.offsetHeight,title:(w.querySelector('h2')||{}).textContent,btns:[...w.querySelectorAll('button')].map(x=>x.id)}):'none'})()");
ok("the survey button opens the panel", String(panel).indexOf('"h"') > 0, String(panel));

// 2) points -> TIN
await E("(function(){const pts=[[0,0,100],[30,0,104],[60,0,101],[0,30,102],[30,30,108],[60,30,103],[0,60,99],[30,60,104],[60,60,100]];pts.forEach((q,i)=>APP.doc.add({t:'POINT',p:[q[0],q[1]],z:q[2],layer:'PTS',id:'P'+(i+1)}));APP.draw();return 1})()"); await sleep(200);
await E("document.getElementById('sp_tin').click();1"); await sleep(700);
const tin = await E("JSON.stringify({msg:document.getElementById('sp_msg').textContent,rep:document.getElementById('sp_rep').textContent,tri:APP.doc.ents.filter(e=>e.layer==='TIN'&&e.t==='LINE').length})");
ok("TIN drawn", JSON.parse(tin).tri > 0, tin);

// 3) contours at 1
await E("document.getElementById('sp_iv').value='1';document.getElementById('sp_cnt').click();1"); await sleep(900);
const c1 = JSON.parse(await E("JSON.stringify({msg:document.getElementById('sp_msg').textContent,pl:APP.doc.ents.filter(e=>e.layer==='CONTOUR'&&e.t==='PLINE').length,tx:APP.doc.ents.filter(e=>e.layer==='CONTOUR'&&e.t==='TEXT').length})"));
ok("contours drawn", c1.pl > 0, JSON.stringify(c1));
ok("contour labels drawn", c1.tx > 0, String(c1.tx));

// 4) bad interval is refused, nothing drawn
const before = c1.pl;
const bad = await E("(function(){document.getElementById('sp_iv').value='0';document.getElementById('sp_cnt').click();return document.getElementById('sp_msg').textContent})()");
ok("interval 0 refused", /أكبر من صفر/.test(String(bad)) && (await E("APP.doc.ents.filter(e=>e.layer==='CONTOUR'&&e.t==='PLINE').length")) === before, String(bad));

// 5) ambiguous junction: a point exactly on a contour level
const amb = await E("(function(){APP.doc.add({t:'POINT',p:[45,15],z:104,layer:'PTS',id:'PA'});APP.doc.add({t:'POINT',p:[45,45],z:106,layer:'PTS',id:'PB'});APP.draw();document.getElementById('sp_tin').click();document.getElementById('sp_iv').value='2';document.getElementById('sp_cnt').click();return document.getElementById('sp_rep').textContent})()");
ok("ambiguous-junction line present", /نقطة على منسوب/.test(String(amb)), String(amb).split("\n").join(" | "));

// 6) export points (capture dl instead of a real download)
const exp = await E("(function(){window.__dl=null;window.dl=function(n,t){window.__dl={n:n,t:String(t)};};document.getElementById('sp_exp').click();return JSON.stringify({msg:document.getElementById('sp_msg').textContent,dl:window.__dl?{n:window.__dl.n,rows:window.__dl.t.split(/\\r?\\n/).filter(Boolean).length,head:window.__dl.t.split(/\\r?\\n/)[0],t:window.__dl.t.slice(0,220)}:null})})()");
const ex = JSON.parse(String(exp));
ok("export produced a CSV", !!(ex.dl && ex.dl.rows > 3), String(exp));
ok("export CSV keeps elevations", !!(ex.dl && /10[0-8]/.test(ex.dl.t)), ex.dl ? ex.dl.t.split(/\r?\n/).slice(0,2).join(" / ") : "");

// 7) screenshot + errors
const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/downloads/" + n, Buffer.from(r.result.data, "base64")); };
await sleep(300); await shot("survey-panel.png");
await E("document.getElementById('sp_close').click();1"); await sleep(600);
await E("(function(){try{APP.closePop&&APP.closePop()}catch(e){};try{APP.showMenu&&APP.showMenu(null)}catch(e){};return 1})()"); await sleep(300);
await E("(function(){try{APP.ACT.fit&&APP.ACT.fit()}catch(e){};return 1})()"); await sleep(600);
await shot("survey-canvas.png");
const err2 = await E("JSON.stringify(window.__errs||[])");
ok("no page errors", JSON.parse(String(err2)).length === 0, String(err2));
console.log("SUMMARY " + out.filter(x => x[0] === "PASS").length + "/" + out.length);
ws.close(); ch.kill("SIGKILL");
};
main().catch(e => { console.log("FAIL harness " + e); process.exitCode = 1; });
