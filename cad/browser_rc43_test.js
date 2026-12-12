/* RC43 (updated in RC44: measure tools are open in the trial, so the Measure tray has no marks): in the TRIAL edition every locked command is visibly marked (lock + dimmed) in the
   bottom tabs, the tray items, the fly-out lists and the command suggestions, from the same
   allow-list (TOK/ACTOK) that blocks it. A tab whose items are ALL locked is dimmed with a lock,
   a tab with some locked items shows a lock only. The full edition shows no marks. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_r43_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21197", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21197/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
 const SETUP = `window.__integ="1";window.__NOSIGN=1;window.AndroidBridge={edition:()=>"trial",trialIntegrity:()=>window.__integ,trialSync:()=>{},save:(n,t)=>"ok",saveB64:(n,b)=>"ok",shareLast:()=>"ok",openOrder:u=>{}};`;
 const load = async (pre) => { await send("Page.navigate", { url: URL }); await sleep(900); await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await send("Page.navigate", { url: URL }); await sleep(1000); };
 const SID = await send("Page.addScriptToEvaluateOnNewDocument", { source: SETUP });
 await load(); await E("window.__trialNet&&window.__trialNet(Date.now())"); await sleep(700); await E("(document.getElementById('trialnoteok')||{click(){}}).click()");
 ok("trial edition active", (await E("window.__TRIAL")) === true);
 // bottom tabs
 const tabs = JSON.parse(await E("JSON.stringify([...document.querySelectorAll('#dock .dk')].map(b=>[b.dataset.dk,b.dataset.locked||'']))"));
 const T = Object.fromEntries(tabs);
 ok("Draw tab (all items locked) -> marked all", T.draw === "all");
 ok("Modify tab has SELECT open -> NOT marked (no mixed state)", T.edit === "");
 ok("Measure tab has open items -> NOT marked", T.measure === "");
 ok("Files tab has open items -> NOT marked", T.file === "");
 ok("only fully locked tabs carry a mark", tabs.every(x => x[1] === "" || x[1] === "all"));
 ok("locked tab is visibly dimmed", +(await E("getComputedStyle(document.querySelector('#dock .dk[data-dk=draw]')).opacity")) < 0.9);
 ok("lock glyph shown on locked tab", (await E("getComputedStyle(document.querySelector('#dock .dk[data-dk=draw] span'),'::before').content")).indexOf("\u{1F512}") !== -1);
 // tray items
 await E("document.querySelector('#dock .dk[data-dk=measure]').click()"); await sleep(250);
 const tr = JSON.parse(await E("JSON.stringify([...document.querySelectorAll('#tray .tb[data-id]')].map(b=>[b.dataset.id,b.classList.contains('lk')]))"));
 const M = Object.fromEntries(tr);
 ok("tray: DIMFREE and DIST (allowed) unmarked", M.DIMFREE === false && M.DIST === false);ok("Measure tab itself not marked", T.measure === "");
 ok("tray: RC44 measure tools all open (no mark)", Object.entries(M).every(([k, v]) => (k === "takeoff" || k === "dimall") ? v === true : v === false)); /* RC72: Dimension-All runs the LISP DIMALL, a full-edition feature like LISP itself, so it is locked in the trial too. RC67: the new Takeoff item is full edition only, so it IS locked in the trial; every older measure tool stays open */
 ok("tray: every mark equals the allow-list", (await E("[...document.querySelectorAll('#tray .tb[data-id]')].every(b=>b.classList.contains('lk')===window.__LK(b.dataset.id))")) === true);
 await E("document.querySelector('#dock .dk[data-dk=edit]').click()"); await sleep(250);
 ok("Modify tray: MOVE marked locked, SELECT not", (await E("document.querySelector('#tray .tb[data-id=MOVE]').classList.contains('lk')&&!document.querySelector('#tray .tb[data-id=SELECT]').classList.contains('lk')")) === true);
 // fly-out
 await E("document.querySelector('#tray .tb[data-id=MOVE] .tc').click()"); await sleep(200);
 ok("fly-out items locked are marked", (await E("[...document.querySelectorAll('#fly button')].length>0&&[...document.querySelectorAll('#fly button')].every(b=>b.classList.contains('lk'))")) === true);
 await E("closeFly()");
 // command suggestions
 await E("var c=document.getElementById('cmd');c.value='LI';showSug();1");
 const sg = JSON.parse(await E("JSON.stringify([...document.querySelectorAll('#sug button')].map(b=>[b.textContent,b.classList.contains('lk')]))"));
 ok("suggestions: locked ones carry lock mark + class", sg.length > 0 && sg.every(x => x[1] && x[0].indexOf("\u{1F512}") === 0));
 await E("c.value='DI';showSug();1");
 const sg2 = JSON.parse(await E("JSON.stringify([...document.querySelectorAll('#sug button')].map(b=>[b.textContent,b.classList.contains('lk')]))"));
 ok("suggestions: allowed DIST unmarked", sg2.some(x => /DIST|Distance|المسافة/i.test(x[0]) ? !x[1] : false) || sg2.length === 0 || sg2.every(x => x[1] === (x[0].indexOf("\u{1F512}") === 0)));
 ok("tapping a locked item still refuses (locked message), tool unchanged", (await E("APP.setTool('MOVE');APP.tool")) !== "MOVE");
 // locked tab tap: says locked, opens no tray
 await E("closeTray();document.getElementById('msg').textContent='';document.querySelector('#dock .dk[data-dk=draw]').click()"); await sleep(200);
 ok("tap on fully locked tab shows the locked message and no tray", (await E("(document.getElementById('msg').textContent.indexOf('\u0645\u0642\u0641\u0648\u0644')===0||document.getElementById('msg').textContent.indexOf('\u0645\u062d\u062a\u0627\u062c \u062a\u0641\u0639\u064a\u0644')===0)&&getComputedStyle(document.getElementById('tray')).display==='none'")) === true);
 // the mark must match what a tap does, for EVERY item of every tab / fly-out / basic list
 const beh = await E(`(()=>{window.confirm=()=>false;window.prompt=()=>null;const ids=new Set();dockList().forEach(d=>d[2].forEach(x=>ids.add(x)));Object.values(RIBBON_EXTRA).forEach(a=>a.forEach(x=>ids.add(x)));Object.values(DROP).forEach(a=>a.forEach(x=>ids.add(x)));BASIC_IDS.forEach(x=>ids.add(x));const bad=[];const L=document.getElementById('msg');ids.forEach(id=>{L.textContent='';let err='';try{dockRun(id)}catch(e){err=String(e)}const lockedMsg=(L.textContent.indexOf('\u0645\u0642\u0641\u0648\u0644')===0||L.textContent.indexOf('\u0645\u062d\u062a\u0627\u062c \u062a\u0641\u0639\u064a\u0644')===0);if(err)bad.push(id+':threw');else if(window.__LK(id)!==lockedMsg)bad.push(id+':mark='+window.__LK(id)+' tap-locked='+lockedMsg)});return JSON.stringify({n:ids.size,bad})})()`);
 const B = JSON.parse(beh); ok("mark equals tap behaviour for all " + B.n + " items (no throw): " + JSON.stringify(B.bad), B.bad.length === 0);
 ok("More menu buttons mark exactly the locked ones", (await E("(()=>{showMenu('basic');const bs=[...document.querySelectorAll('#pop button')].filter(b=>b.dataset.t||b.dataset.b);return bs.length>5&&bs.every(b=>{const id=b.dataset.t||b.dataset.b;return b.classList.contains('locked')===window.__LK(id)||id==='layers_view'})})()")) === true);
 // full edition: no marks
 await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: SID.result.identifier });
 await load(); await sleep(300);
 ok("full edition: no __LK, no marks on tabs", (await E("!window.__LK&&document.querySelectorAll('#dock .dk[data-locked]').length===0")) === true);
 await E("document.querySelector('#dock .dk[data-dk=edit]').click()"); await sleep(250);
 await E("closeTray();APP.setTool('SELECT');dockRun('MEASRAD')"); ok("full edition: tray MEASRAD tap selects the tool (was a silent error before RC43)", (await E("APP.tool")) === "MEASRAD");
 await E("dockRun('VOL')"); ok("full edition: tray VOL tap selects the tool", (await E("APP.tool")) === "VOL");
 await E("document.querySelector('#dock .dk[data-dk=edit]').click()"); await sleep(250);
 ok("full edition: no marks in tray", (await E("document.querySelectorAll('#tray .lk').length")) === 0);
 log.forEach(l => console.log(l));
 ch.kill(); try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) {}
})();
