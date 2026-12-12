/* RC57: the hint card (#msg) is the top layer: nothing covers its text (rail, fan, dialogs) and the LISP chips row sits in the layout instead of over the card. Real-phone report: STAKEEXPORT chip and LISP button covered the card text in RC56. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
(async () => {
 const PROF = "/tmp/prof_r58_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21161", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21161/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 836, height: 411, deviceScaleFactor: 2, mobile: true });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__NOSIGN=1;" });
 await send("Page.navigate", { url: URL }); await sleep(900);
 await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));1");
 await send("Page.navigate", { url: URL }); await sleep(1000);
 await E("__lz('engine');1");
 // a LISP chips row like the phone had: LISP button + a command chip
 const small = "JSON.stringify([...document.querySelectorAll('button,.tb,[role=button],input,select')].filter(e=>{const r=e.getBoundingClientRect(),cs=getComputedStyle(e);return r.width>0&&r.height>0&&cs.visibility!=='hidden'&&cs.display!=='none'&&e.offsetParent!==null&&(Math.min(r.width,r.height)<44)}).map(e=>(e.id||e.className||e.tagName)+' '+Math.round(e.getBoundingClientRect().width)+'x'+Math.round(e.getBoundingClientRect().height)+' '+(e.textContent||'').slice(0,12)))";
 const sm = async n => { const r = JSON.parse(await E(small)); const x = r.filter(q => !/^tc /.test(q)); ok("landscape 836x411 " + n + ": every visible button/input is at least 44 px (" + x.join("; ") + ")", x.length === 0); };
 await sm("idle");
 await E("document.querySelector('button.dk[data-dk=edit]').click()"); await sleep(800); await sm("edit fan");
 const bd = JSON.parse(await E("JSON.stringify([...document.querySelectorAll('#tray .tc')].map(e=>{const b=getComputedStyle(e,'::before');return [b.content,parseFloat(b.width)+parseFloat(b.left||0)*0]}))"));
 ok("fan check badges carry a 46 px touch area (::before, " + bd.length + " badges)", bd.length > 0 && bd.every(q => q[0] !== "none" && Math.abs(q[1] - 46) < 1.5));
 await E("closeTray();showMenu();1"); await sleep(600); await sm("menu");
 // owner decision 2026-12-07: activation is a private prototype, OUT of the distribution build
 ok("distribution build has no activation entry points", (await E("typeof openActivate")) === "undefined" && (await E("!!document.getElementById('aboutact')")) === false);
 await E("setLang('ar');openAbout();1"); await sleep(200);
 ok("About has no Activate button", (await E("!!document.getElementById('aboutact')")) === false);
 await E("document.getElementById('aboutclose').click();1");
 await E("setLang('ar');1");
 // rail reorder: long press, drag, hide, restore, reset
 await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true }); await sleep(500);
 await E("localStorage.removeItem('osacad_rail_cfg');buildDock();1");
 const order = async () => JSON.parse(await E("JSON.stringify(railOrderNow())")); const o0 = await order();
 const cen = async c => JSON.parse(await E("(()=>{const r=document.querySelector('#dock .dk[data-dk=" + c + "]').getBoundingClientRect();return JSON.stringify([r.left+r.width/2,r.top+r.height/2])})()"));
 const tp = (t, x, y) => send("Input.dispatchTouchEvent", { type: t, touchPoints: t === "touchEnd" ? [] : [{ x, y, id: 1 }] });
 let a = await cen(o0[1]); await tp("touchStart", a[0], a[1]); await sleep(300);
 ok("a short hold does not start edit mode", (await E("railEdit")) === false);
 await sleep(500);
 ok("holding an icon 0.6 s enters edit mode (wiggle, x badges, bar with Done/Reset)", (await E("railEdit&&document.body.classList.contains('railedit')&&!!document.getElementById('railok')&&!!document.getElementById('railreset')&&document.querySelectorAll('#dock .rx').length>0")) === true);
 const b0 = await cen(o0[3]); await tp("touchMove", a[0], (a[1] + b0[1]) / 2); await sleep(60); await tp("touchMove", b0[0], b0[1] + 6); await sleep(80); await tp("touchEnd"); await sleep(300);
 const o1 = await order();
 ok("dragging the icon moves it (" + o0.slice(0, 4) + " -> " + o1.slice(0, 4) + ")", o1[2] === o0[1] && o1[1] === o0[2] && o1[0] === o0[0] && o1.length === o0.length);
 ok("the new order is saved on the phone", JSON.stringify(JSON.parse(await E("localStorage.getItem('osacad_rail_cfg')")).order) === JSON.stringify(o1));
 ok("tapping an icon while editing does not open its tray", (await E("document.querySelector('#dock .dk[data-dk=" + o1[0] + "]').click();!dockCat")) === true);
 const hidC = o1[2]; await E("document.querySelector('#dock .rx[data-rx=" + hidC + "]').click();1"); await sleep(200);
 ok("the x badge hides that icon, it is listed to restore", !(await order()).includes(hidC) && (await E("!!document.getElementById('railshow_" + hidC + "')")) === true);
 ok("hidden categories remain reachable from All tools (the More button stays)", (await E("!!document.querySelector('#dock .dk[data-dk=more]')")) === true);
 await E("document.getElementById('railshow_" + hidC + "').click();1"); await sleep(200);
 ok("restoring brings it back", (await order()).includes(hidC));
 await E("document.getElementById('railreset').click();1"); await sleep(200);
 ok("Reset returns the original order", JSON.stringify(await order()) === JSON.stringify(o0));
 await E("document.getElementById('railok').click();1"); await sleep(200);
 ok("Done leaves edit mode and removes the bar and badges", (await E("!railEdit&&!document.getElementById('railbar')&&document.querySelectorAll('#dock .rx').length===0")) === true);
 await E("document.querySelector('#dock .dk[data-dk=draw]').click();1"); await sleep(300);
 ok("after Done a normal tap opens the category again", (await E("dockCat==='draw'")) === true); await E("closeTray();1");
 {const clear = async n => { const r = await E("(()=>{const b=document.getElementById('railbar');if(!b)return 'nobar';const q=b.getBoundingClientRect();const bad=[...document.querySelectorAll('#dock .dk')].filter(k=>{const r=k.getBoundingClientRect();return r.width>0&&r.left<q.right&&r.right>q.left&&r.top<q.bottom&&r.bottom>q.top});return bad.length?bad.map(k=>k.dataset.dk).join():'clear'})()"); ok("rail edit bar does not cover rail icons (" + n + ": " + r + ")", r === "clear"); };
  await send("Emulation.setDeviceMetricsOverride", { width: 836, height: 411, deviceScaleFactor: 2, mobile: true }); await sleep(400); await E("railBegin();1"); await sleep(300); await clear("landscape"); await E("railEnd();1");
  await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true }); await sleep(400); await E("railBegin();1"); await sleep(300); await clear("portrait"); await E("railEnd();1"); }
 await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true }); await sleep(500);
 await E("kbCheck();1"); await E("lispAsk({kind:'point',msg:'Specify first point:'});1"); await sleep(300);
 const vis = async () => await E("(()=>{const m=document.getElementById('msg'),b=document.getElementById('lispbar');return [getComputedStyle(m).display!=='none',!!b&&b.getBoundingClientRect().height>0]})().join()");
 ok("portrait, keyboard closed, LISP prompt: the hint card and the prompt card both show (" + await vis() + ")", await vis() === "true,true");
 await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 430, deviceScaleFactor: 2, mobile: true }); await sleep(600);
 ok("keyboard open (short window) with a LISP prompt: only one card shows (" + await vis() + ")", await vis() === "false,true");
 await E("lispAnswer({cancel:true});1"); await sleep(200);
 ok("keyboard open, no prompt: the hint card shows again", (await E("getComputedStyle(document.getElementById('msg')).display!=='none'")) === true);
 ch.kill(); console.log("failures=" + FAILS); process.exit(FAILS ? 1 : 0)})();
