/* RC66: simplified surveyor menu with groups, plain names, a ? help screen per item with a labelled example whose expected answer is hand-checked. Full and trial edition, desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r66_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + port, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + port + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const P = n => "[" + edition + "] " + n;
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true });
 if (edition === "trial") await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__integ="1";window.__NOSIGN=1;window.AndroidBridge={edition:()=>"trial",trialIntegrity:()=>window.__integ,trialSync:()=>{},save:()=>"ok",saveB64:()=>"ok",shareLast:()=>"ok",openOrder:u=>{}};` });
 await send("Page.navigate", { url: URL }); await sleep(900); await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await send("Page.navigate", { url: URL }); await sleep(1000);
 if (edition === "trial") { await E("window.__trialNet&&window.__trialNet(Date.now())"); await sleep(700); await E("(document.getElementById('trialnoteok')||{click(){}}).click()"); }
 await E("setLang('en')"); await E("window.__err=null;window.addEventListener('error',e=>{window.__err=String(e.message)});1");
 const out = () => E("document.getElementById('tout')?document.getElementById('tout').textContent:''");
 const ITEMS = { points: ["4 points read"], checks: ["P2 (lines 2 and 3)", "P2 / P4 (0.005)", "P5 (nearest 233.452)"], between: ["50.0000", "36.8699", "3.0000", "50.0899", "6.000"], area: ["1200.0000", "140.0000"], vol: ["600", "200"], trav: ["0.5000", "400.5000", "1 : 801"], lev: ["3.5000", "1.5000", "2.0000", "102.0000", "0.1000", "within your tolerance"], dev: ["0.0500", "-0.2000", "OUTSIDE", "P4"], stake: ["10.0000", "2.0000", "5.0000", "90.0000"], sdraw: [] };
 const calcId = { sdraw: "a_sdraw_draw_pts" };
 for (const L of ["en", "ar", "fr"]) {
  await E("setLang('" + L + "');1");
  const openMenu = async () => { await E("(document.getElementById('wiz')||{remove(){}}).remove();uiAct('profile');1"); await sleep(120); await E("document.getElementById('role_surveyor').click()"); await sleep(250); };
   await openMenu();
  const heads = await E("[...document.querySelectorAll('#wiz h3')].map(h=>h.textContent).length"); ok(P(L + ": menu has 4 groups"), heads === 4);
  for (const id of Object.keys(ITEMS)) ok(P(L + ": menu item and ? button exist for " + id), (await E("!!document.getElementById('t_" + id + "')&&!!document.getElementById('h_" + id + "')")) === true);
  ok(P(L + ": every item shows a one-line 'when to use' under its name"), (await E("[...document.querySelectorAll('#wiz button[id^=t_]')].every(b=>b.children.length===3&&b.children[2].textContent.startsWith('(')&&b.children[1].textContent.length>10)")) === true);
  if (L !== "en") continue;
 }
 // English: full walk through every item
 await E("setLang('en');1");
 let SEED = null; const reset = async seed => { await E("localStorage.removeItem('osacad_trades');" + (seed ? "localStorage.setItem('osacad_trades'," + JSON.stringify(JSON.stringify(seed)) + ");" : "") + "1"); await send("Page.navigate", { url: URL }); await sleep(1300); if (edition === "trial") { await E("window.__trialNet&&window.__trialNet(Date.now())"); await sleep(700); await E("(document.getElementById('trialnoteok')||{click(){}}).click()"); } await E("setLang('en');window.__err=null;window.addEventListener('error',e=>{window.__err=String(e.message)});1"); await E("(document.getElementById('wiz')||{remove(){}}).remove();uiAct('profile');1"); await sleep(100); await E("document.getElementById('role_surveyor').click()"); await sleep(200); };
 await reset();
 for (const id of Object.keys(ITEMS)) {
  await reset();
  await E("document.getElementById('h_" + id + "').click()"); await sleep(200);
  ok(P(id + ": help shows what / steps / example / expected answer"), (await E("['hw_','hx_','hr_'].every(p=>{const e=document.getElementById(p+'" + id + "');return e&&e.textContent.length>8})")) === true && (await E("document.querySelector('#wiz').textContent")).includes("1. "));
  await E("document.getElementById('hf_" + id + "').click()"); await sleep(300);
  ok(P(id + ": 'Try the example' opens the screen with the example filled"), (await E("!!document.getElementById('tout')&&[...document.querySelectorAll('#wiz textarea,#wiz input')].some(e=>e.value.trim().length>0)")) === true);
  if (id === "sdraw") { const n0 = await E("APP.doc.ents.length"); await E("document.getElementById('a_sdraw_draw_pts').click()"); await sleep(400); const n1 = await E("APP.doc.ents.length"); ok(P("sdraw: example draws markers into the drawing (" + n0 + " -> " + n1 + ") and Undo removes them"), n1 > n0 && (await E("(()=>{APP.doc.undo&&APP.doc.undo();return APP.doc.ents.length})()")) <= n0); continue; }
  await E("document.getElementById('a_" + id + "_calc').click()"); await sleep(300); const o = await out();
  ITEMS[id].forEach(x => ok(P(id + ": app output for the example contains '" + x + "'"), o.includes(x)));
 }
 // example never overwrites the user's data
 await reset({ v: { points: { unit: 'ft', ref: 'mine', text: 'A,1,2,3' } }, items: [] }); await E("document.getElementById('h_between').click()"); await sleep(200); await E("document.getElementById('hf_between').click()"); await sleep(200);
 ok(P("example refuses to overwrite typed data, says so, changes nothing"), (await E("JSON.parse(localStorage.getItem('osacad_trades')).v.points.text")) === "A,1,2,3" && (await E("document.getElementById('hm_between').textContent.length>10")) === true && (await E("(()=>{const v=JSON.parse(localStorage.getItem('osacad_trades')).v;return !v.between||!v.between.a})()")) === true);
 await E("document.getElementById('hb_between').click()"); await sleep(200); ok(P("back from help returns to the grouped menu"), (await E("document.querySelectorAll('#wiz h3').length")) === 4);
 await E("document.getElementById('t_between').click()"); await sleep(200); ok(P("the old button still opens the real screen"), (await E("!!document.getElementById('f_between_a')")) === true);
 await E("document.getElementById('hb_between')?0:0;1");
 { await E("setLang('ar');1"); await E("(document.getElementById('wiz')||{remove(){}}).remove();uiAct('profile');1"); await sleep(100); await E("document.getElementById('role_surveyor').click()"); await sleep(300); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 1, mobile: true }); await sleep(250); let sc = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/shot_rc66_menu_" + edition + ".png", Buffer.from(sc.result.data, "base64"));
   await E("document.getElementById('h_between').click()"); await sleep(250); sc = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/shot_rc66_help_" + edition + ".png", Buffer.from(sc.result.data, "base64")); }
ok(P("guide ar/en/fr mention the new surveyor menu"), (await E("I18N.en.guideTxt.includes('Surveyor: the menu has 4 groups')&&I18N.ar.guideTxt.includes('المساح: القايمة')&&I18N.fr.guideTxt.includes('Géomètre : le menu')")) === true);
 const er = await E("window.__err"); ok(P("no page errors " + (er || "")), !er);
 ch.kill(); try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { }
}
(async () => { await run("full", 21291); await sleep(500); await run("trial", 21292); log.forEach(l => console.log(l)); })();
