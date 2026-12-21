// RC73 Fast build: the stripped build Osama asked for. Same 30-day clock and WhatsApp order screen as the trial,
// but NOTHING is locked while it runs: drawing, editing, measuring, volume takeoff, area, the carpenter mode,
// plan chat and LISP all work. The option clutter (editions row, strong mode, extra settings rows, advanced menu,
// engineer/project trays, surveyor mode, DWG export) is gone from the dock, the menu and the top bar.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_fast_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const CAD = process.env.CADFILE || (__dirname + "/cad.html"), URL = "file://" + CAD, sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21086", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21086/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });

  const SETUP = `window.__orders=[];window.__integ="1";window.__syncs=0;window.__NOSIGN=1;window.AndroidBridge={edition:()=>"fast",versionName:()=>"0.31.101",trialIntegrity:()=>localStorage.getItem("__integ")||"1",trialSync:()=>{window.__syncs++},openOrder:u=>{window.__orders.push(u)}};`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: SETUP });
  const load = async (pre) => { await send("Page.navigate", { url: URL }); await sleep(900); await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1')"); if (pre) await E(pre); await send("Page.navigate", { url: URL }); await sleep(1000); };
  const DAY = 864e5;

  await load();
  // --- identity
  ok("the build reports itself as Fast and not as the measure-only trial", (await E("window.__FAST")) === true && (await E("window.__TRIAL")) === false);
  ok("first run still needs one internet time check (same clock as the trial)", (await E("document.getElementById('trialov')&&document.getElementById('trialov').dataset.kind")) === "need");
  ok("the app asked for the internet time at launch", (await E("window.__syncs")) >= 1);
  await E("window.__trialNet(Date.now())"); await sleep(700);
  ok("after the internet time the app is usable", (await E("!document.getElementById('trialov')")) === true);
  const barTxt = await E("document.getElementById('trialtxt').textContent");
  ok("bar names Fast and shows 30 days left (" + barTxt + ")", /فاست|Fast/.test(barTxt) && /30/.test(barTxt));
  ok("order button present in the bar", (await E("document.getElementById('trialorder').textContent.length")) > 0);
  await E("document.getElementById('trialnoteok').click()");

  // --- nothing is locked
  const locked = await E("document.querySelectorAll('#dock .locked, #pop .locked, #bar .locked').length");
  ok("no button is marked locked (" + locked + ")", locked === 0);
  ok("the lock helper says nothing is locked", (await E("window.__LK('MOVE')")) === false && (await E("window.__LK('dimall')")) === false);
  for (const tn of ["LINE", "PLINE", "RECTANG", "CIRCLE", "ARC", "TEXT", "MOVE", "COPY", "ROTATE", "MIRROR", "OFFSET", "TRIM", "EXTEND", "DIST", "AREAPTS", "MEASOBJ", "MEASRAD", "MEASDIA", "VOL", "DIMFREE", "DIMLIN"]) {
    await E("APP.setTool('" + tn + "')");
    ok("tool " + tn + " selectable", (await E("APP.tool")) === tn);
  }
  const n0 = await E("APP.doc.ents.length");
  await E("document.getElementById('cmd').value='LINE 0,0 5,5';document.getElementById('run').click()"); await sleep(150);
  ok("typed LINE draws a real entity", (await E("APP.doc.ents.length")) === n0 + 1);
  await E("document.getElementById('cmd').value='CIRCLE 0,0 5';document.getElementById('run').click()"); await sleep(150);
  ok("typed CIRCLE draws a real entity", (await E("APP.doc.ents.length")) === n0 + 2);
  await E("document.getElementById('msg').textContent='';APP.ACT.takeoff&&APP.ACT.takeoff()"); await sleep(300);
  ok("takeoff opens (not locked)", (await E("!!document.getElementById('tkx')||!!document.getElementById('takeoff')")) === true || !/Locked|مقفول/.test(await E("document.getElementById('msg').textContent")));
  await E("document.getElementById('tkx')&&document.getElementById('tkx').remove()");

  // --- dock keeps the wanted tools, loses the clutter
  const groups = await E("Array.from(document.querySelectorAll('#dock button[data-dk]')).map(b=>b.dataset.dk)");
  ok("dock trays are the seven kept ones plus Share, no all-tools button (" + groups.join(",") + ")", groups.join(",") === "draw,edit,measure,layers,file,proj,view,share");
  const need = ["LINE", "MOVE", "DIST", "AREAPTS", "VOL", "takeoff", "qtytable", "layers", "save", "sharedxf", "trade", "planchat", "lisp", "fit", "open", "DIMLIN", "dimall"];
  const gone = ["wizard", "rebar", "formwork", "boq", "design", "defproj", "bld", "survey", "stake", "leveldiff", "savedwg", "convert", "plot", "handover", "report", "tasks", "mats", "zones", "photo", "voice", "pnote", "expkg", "savedfiles"];
  const missN = [], leftN = [];
  for (const x of need) if (!(await E("window.__FAST_ALLOW.has('" + x + "')"))) missN.push(x);
  for (const x of gone) if (await E("window.__FAST_ALLOW.has('" + x + "')")) leftN.push(x);
  ok("dock list keeps every kept tool (missing: " + missN.join(",") + ")", missN.length === 0);
  ok("dock list has none of the stripped tools (still there: " + leftN.join(",") + ")", leftN.length === 0);
  ok("Dimension all is in Fast (main overruled the full-edition-only rule for this build)", (await E("window.__FAST_ALLOW.has('dimall')")) === true);
  await E("document.querySelector('#dock button[data-dk=measure]').click()"); await sleep(400);
  const trayIds = await E("Array.from(document.querySelectorAll('#tray button')).map(b=>b.dataset.id).filter(Boolean)");
  ok("measure tray really shows VOL, AREAPTS, qtytable, takeoff, dimension-all (" + trayIds.join(",") + ")", ["VOL", "AREAPTS", "qtytable", "takeoff", "DIMLIN", "dimall"].every(x => trayIds.includes(x)));
  await E("try{closePop()}catch(e){};try{document.getElementById('tray').innerHTML=''}catch(e){}");

  // --- menu: no advanced box, no settings gear, no theme/loupe/limits rows
  await E("showMenu('draw')"); await sleep(250);
  const vis = async id => (await E("(()=>{const e=document.getElementById('" + id + "');return e?(e.style.display!=='none'):null})()")) === true;
  ok("advanced menu toggle hidden", (await vis("advtoggle")) === false);
  ok("advanced box hidden", (await vis("advbox")) === false);
  ok("settings gear hidden", (await vis("settingsbtn")) === false);
  ok("theme row hidden", (await vis("themerow")) === false);
  ok("magnifier row hidden", (await vis("loupeRow")) === false);
  ok("assistant row hidden", (await vis("assistbtn")) === false);
  const quick = await E("Array.from(document.querySelectorAll('#quickrow button')).filter(b=>b.style.display!=='none').map(b=>b.dataset.q)");
  /* 0.31.258 (Osama): «دليل الاستخدام» left the quick row and became the last row of the list, so the quick row keeps About only */
  ok("quick row keeps only about (" + quick.join(",") + ")", quick.length === 1 && quick.includes("about"));
  ok("the guide is the last row of the list", (await E("(function(){const g=document.getElementById('guidebtn'); return !!g && !!g.parentElement && g.parentElement.id==='pop'})()")) === true);
  const menuIds = await E("Array.from(document.querySelectorAll('#pop button')).filter(b=>b.style.display!=='none').map(b=>b.dataset.t||b.dataset.b).filter(Boolean)");
  const badMenu = gone.filter(x => menuIds.includes(x));
  ok("menu shows no stripped tool (still there: " + badMenu.join(",") + ")", badMenu.length === 0);
  ok("menu still offers the kept basic tools", ["LINE", "MOVE", "DIST", "AREAPTS", "layers", "save", "sharedxf", "fit", "snap", "open"].every(x => menuIds.includes(x)));
  ok("menu has no savedwg / plot / boq", !["savedwg", "plot", "boq"].some(x => menuIds.includes(x)));
  await E("closePop()");

  // --- top bar: notes and clean removed, names still under the icons
  ok("top bar hides the note pin", (await vis("b_pnote")) === false);
  ok("top bar hides the clean button", (await vis("b_dedupe")) === false);
  ok("top bar keeps save/sharedxf/undo/redo with their names", (await E("['b_save','b_sharedxf','b_undo','b_redo'].every(i=>{const b=document.getElementById(i);const s=b&&b.querySelector('.bl');return b&&b.style.display!=='none'&&s&&s.textContent.length>0})")) === true);
  ok("top bar keeps the saved-drawings button", (await vis("b_svlist")) === true);

  // --- carpenter mode only
  await E("uiAct('trade',0)"); await sleep(900);
  const ttl = await E("(document.querySelector('#wiz h2')||{}).textContent||''");
  ok("trades button opens the carpenter mode (" + ttl + ")", /نجار|Carpenter|Charpentier/.test(ttl));
  await E("window.APP.ACT.profile&&window.APP.ACT.profile()"); await sleep(300);
  const roles = await E("Array.from(document.querySelectorAll('[id^=role_]')).map(b=>b.id)");
  ok("role list offers the carpenter only (" + roles.join(",") + ")", roles.filter(r => r !== "role_later").join(",") === "role_carpenter");
  await E("document.getElementById('wiz')&&document.getElementById('wiz').remove()");

  // --- guide sentence in all three languages, once
  ok("guide carries the Fast sentence (ar)", /نسخة فاست/.test(await E("I18N.ar.guideTxt")));
  ok("guide carries the Fast sentence (en)", /Fast build/.test(await E("I18N.en.guideTxt")));
  ok("guide carries the Fast sentence (fr)", /Version Fast/.test(await E("I18N.fr.guideTxt")));
  ok("guide sentence appears exactly once (ar)", (await E("I18N.ar.guideTxt.split('نسخة فاست').length")) === 2);
  ok("no Arabic word inside the English guide", !/[\u0600-\u06FF]/.test(await E("I18N.en.guideTxt")));
  await E("setLang('en');openAbout()"); await sleep(200);
  // RC72i: the owner cut the About screen down to the terms, so the 30-day sentence is gone from the body; the
  // Fast name and the real version are in the header instead. Expectation changed on that instruction, nothing else.
  ok("About header carries the version and the body no longer carries the 30-day sentence", /0\.31\.101/.test(await E("document.querySelector('#aboutp div').textContent")) && !/30/.test(await E("document.getElementById('aboutbody').textContent")));
  await E("document.getElementById('aboutclose').click();setLang('ar')");

  // --- day 31: locked, order screen, WhatsApp
  await load("localStorage.setItem('osacad_trial',JSON.stringify({v:1,first:Date.now()-31*" + DAY + ",seen:Date.now()-1000}))");
  ok("day 31: the app is locked behind the order screen", (await E("document.getElementById('trialov')&&document.getElementById('trialov').dataset.kind")) === "ex");
  const exTxt = await E("document.getElementById('trialovm').textContent");
  ok("day 31 message is in plain words and names Fast (" + exTxt.slice(0, 40) + ")", /فاست|Fast/.test(exTxt) && /30/.test(exTxt));
  await E("document.getElementById('trialovb').click()");
  ok("order button opens WhatsApp on the owner number", /^https:\/\/wa\.me\/201145061505\?text=/.test(await E("window.__orders[0]||''")));
  ok("expired screen makes the app inert", (await E("document.getElementById('app').inert")) === true);
  { const nE = await E("APP.doc.ents.length"); await send("Input.dispatchMouseEvent", { type: "mousePressed", x: 206, y: 430, button: "left", clickCount: 1 }); await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 206, y: 430, button: "left", clickCount: 1 }); await send("Input.dispatchMouseEvent", { type: "mousePressed", x: 300, y: 500, button: "left", clickCount: 1 }); await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: 300, y: 500, button: "left", clickCount: 1 }); await sleep(300);
    ok("a real tap on the canvas draws nothing while expired", (await E("APP.doc.ents.length")) === nE); }

  // --- day 29: still running
  await load("localStorage.setItem('osacad_trial',JSON.stringify({v:1,first:Date.now()-29*" + DAY + ",seen:Date.now()-1000}))");
  ok("day 29: still running with 1 day left", (await E("!document.getElementById('trialov')")) === true && /1|واحد/.test(await E("document.getElementById('trialtxt').textContent")));
  ok("day 29: drawing still works", (await E("(()=>{const n=APP.doc.ents.length;document.getElementById('cmd').value='LINE 1,1 9,9';document.getElementById('run').click();return APP.doc.ents.length===n+1})()")) === true);

  // --- tamper check stays on
  await load("localStorage.setItem('__integ','0')");
  ok("a modified copy is locked, not given the full 30 days", (await E("document.getElementById('trialov')&&document.getElementById('trialov').dataset.kind")) === "tam");

  console.log(log.join("\n"));
  console.log("RESULT failed=" + log.filter(x => x.startsWith("FAIL")).length + " total=" + log.length); /* RC73: summary must not start with FAIL, the gate counts ^FAIL lines */
  ws.close(); ch.kill();
})().catch(e => { console.log("ERROR " + e); process.exitCode = 1 });
