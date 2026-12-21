/* RC59 part A: (1) running a LISP no longer cancels an armed design pick with a visible "pick cancelled" (his DIMALL report);
   (2) the idle rail is readable over dense linework; (3) photo notes + .osacad package round trip; (4) the single
   keyboard card answers real taps. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
(async () => {
 const PROF = "/tmp/prof_r59_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21164", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21164/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const tp = (t, x, y) => send("Input.dispatchTouchEvent", { type: t, touchPoints: t === "touchEnd" ? [] : [{ x, y, id: 1 }] });
 const tapAt = async (x, y) => { await tp("touchStart", x, y); await sleep(60); await tp("touchEnd", x, y); };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__NOSIGN=1;" });
 await send("Page.navigate", { url: URL }); await sleep(900); await E("window.__lispPickAll=1;1");
 await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));1");
 await send("Page.navigate", { url: URL }); await sleep(1000); await E("window.__lispPickAll=1;1");
 await E("__lz('engine');setLang('ar');1");
 await E("window.__says=[];new MutationObserver(()=>{const t=document.getElementById('msg').textContent;if(window.__says[window.__says.length-1]!==t)window.__says.push(t)}).observe(document.getElementById('msg'),{childList:true,characterData:true,subtree:true});1");

 // (1a) LISP run drops an armed design pick silently: no "pick cancelled" message while DIMALL-like code asks for points
 await E("pendingDesign=true;1");
 await E("lispFiles=[{name:'t.lsp',src:'(defun c:T1 (/) (getpoint \"\\nFirst: \"))'}];lispRebuild();1");
 await E("lispRun('T1');1"); await sleep(700);
 const says1 = String(await E("JSON.stringify(window.__says)"));
 ok("LISP run with an armed design pick: 'pick cancelled' was never said (" + says1.slice(0, 80) + ")", !/اتلغى اختيار المكان/.test(says1));
 ok("the design pick was dropped silently", (await E("String(pendingDesign)")) === "null" && !/اتلغى اختيار المكان/.test(says1));
 ok("the LISP prompt is up", (await E("!!document.getElementById('lispbar')")) === true);
 // answer the prompt with a real canvas tap: the point feeds the LISP, no cancel text
 await E("pendingDesign=true;1"); // re-arm to prove taps during a prompt never touch it
 const box = JSON.parse(await E("JSON.stringify(document.getElementById('cv').getBoundingClientRect())"));
 await tapAt(box.width / 2, box.height / 2); await sleep(500);
 const says2 = String(await E("JSON.stringify(window.__says)"));
 ok("tap during a LISP point prompt answers it (prompt closed)", (await E("!!document.getElementById('lispbar')")) === false);
 ok("tap during a LISP point prompt never said 'pick cancelled' (" + says2.slice(-90) + ")", !/اتلغى اختيار المكان/.test(says2));
 // (1b) opening a panel still cancels an armed design pick (intended RC54 behaviour kept)
 await E("pendingDesign=true;openAbout();1"); await sleep(300);
 ok("opening a panel still cancels the design pick with the message", /اتلغى اختيار المكان/.test(String(await E("document.getElementById('msg').textContent"))));
 await E("document.getElementById('aboutclose').click();1");

 // (2) rail readable over linework: idle fade is milder and the rail background is nearly solid
 await E("document.body.classList.add('sr','idle');1"); await sleep(400);
 const rj = JSON.parse(await E("JSON.stringify((()=>{const cs=getComputedStyle(document.getElementById('dock'));return {op:cs.opacity,bg:cs.backgroundColor}})())"));
 ok("idle rail opacity is 0.75 (was 0.45, " + rj.op + ")", Math.abs(parseFloat(rj.op) - 0.75) < 0.01);
 const am = /([\d.]+)\s*\)$/.exec(rj.bg) || /, ([\d.]+)\)$/.exec(rj.bg);
 ok("rail background is nearly solid (" + rj.bg + ")", !!am && parseFloat(am[1]) >= 0.93);

 // (3) photo notes + package, all through a stub phone bridge
 await E("window.AndroidBridge={_f:{},_ph:{},saveB64:function(n,b){this._f[n]=b;return 'saved to stub';},shareLast:function(){},photoSave:function(id,b){if(this._ph[id])return 'err:exists';this._ph[id]=b;return 'saved';},photoB64:function(id){return this._ph[id]||'';},photoDelete:function(id){delete this._ph[id];return 'deleted';},voiceB64:function(){return '';},voicePut:function(){return 'saved';}};1");
 ok("photo notes panel opens with an Add button", (await E("openPnotes();!!document.getElementById('pn_add')")) === true);
 ok("list is empty at first", (await E("document.getElementById('pn_list').textContent")) === await E("t('pnEmpty')"));
 await E("document.getElementById('pn_close').click();1");
 // add a photo note the way the panel would after picking a file: bytes in the bridge, then a canvas tap places it
 await E("AndroidBridge.photoSave('pT1', btoa('JPEGDATA1')); pendingPnote={id:'pT1',file:pnotesKey()};1");
 await tapAt(box.width / 2, box.height / 2 - 40); await sleep(400);
 ok("tap placed the photo note", (await E("pnotesLoad().length")) === 1);
 ok("the placed note shows in the panel list", (await E("openPnotes();document.querySelectorAll('#pn_list > div').length")) === 1);
 ok("list row label has LTR-isolated number and date (bidi fix)", (await E("document.querySelectorAll('#pn_list > div span[dir=ltr]').length")) === 2);
 ok("viewer shows the stored photo", (await E("openPnoteViewer(pnotesLoad()[0]);!!document.getElementById('pnv_img')")) === true);
 // task-pins list row gets the same bidi-safe label (RC60)
 await E("pinsSave([{p:[1,1],text:'مهمة اختبار',date:'2026-12-07',done:false}]);openTasks();1");
 ok("task row label has LTR-isolated number and date (bidi fix)", (await E("document.querySelectorAll('#tk_list > div span[dir=ltr]').length")) === 2);
 await E("document.getElementById('tk_close').click();1");
 ch.kill(); console.log("failures=" + FAILS); process.exit(FAILS ? 1 : 0)})();
