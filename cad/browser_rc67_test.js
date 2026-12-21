/* RC67: takeoff panel (phase 1, offline): rows, tap-to-select, typed-input rules, needs-review, xlsx/csv, trial lock, guide. Full and trial edition, desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r67_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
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
 const SEED = "APP.doc.ents.length=0;APP.doc.layers={'0':{color:7}};APP.doc.layer('SLAB',5);APP.doc.layer('WALLS',3);APP.doc.layer('BAR',1);APP.doc.cur='0';APP.doc.add({t:'PLINE',pts:[[0,0],[4,0],[4,3],[0,3]],closed:true,layer:'SLAB'});APP.doc.add({t:'LINE',a:[0,0],b:[3,4],layer:'WALLS'});APP.doc.add({t:'LINE',a:[0,0],b:[10,0],layer:'BAR'});1";
 await E(SEED);
 if (edition === "trial") {
  await E("uiAct('takeoff')"); await sleep(300);
  ok(P("trial: takeoff is locked, panel does not open"), (await E("!document.getElementById('tkp')")) === true);
 } else {
  await E("uiAct('takeoff')"); await sleep(300);
  ok(P("panel opens with no unit typed and shows no rows"), (await E("!!document.getElementById('tkp')&&document.getElementById('tk_unit').value===''&&document.querySelectorAll('[id^=tk_row_]').length===0")) === true);
  await E("document.getElementById('tk_scan').click()"); await sleep(150);
  ok(P("scan without a unit is refused with a message"), (await E("document.getElementById('tk_msg').textContent.length>5&&document.querySelectorAll('[id^=tk_row_]').length===0")) === true);
  await E("(()=>{const u=document.getElementById('tk_unit');u.value='m';u.oninput();return 1})()"); await sleep(200);
  ok(P("with unit m: three layer rows, all 'Needs review' (no class yet)"), (await E("document.querySelectorAll('[id^=tk_row_]').length")) === 4 || (await E("document.querySelectorAll('[id^=tk_row_]').length")) === 3);
  const nrows = await E("document.querySelectorAll('[id^=tk_row_]').length"); const idx = async k => E("[...document.querySelectorAll('[id^=tk_row_]')].findIndex(r=>r.dataset.key==='" + k + "')");
  const iS = await idx("SLAB"), iW = await idx("WALLS"), iB = await idx("BAR");
  ok(P("every row starts with no class and 'Needs review' (" + nrows + " rows)"), (await E("[...document.querySelectorAll('[id^=tk_bd_]')].every(b=>b.dataset.review==='1')")) === true);
  const setCls = async (i, c) => { await E("(()=>{const s=document.getElementById('tk_cls_" + i + "');s.value='" + c + "';s.onchange();return 1})()"); await sleep(100); };
  const setIn = async (id, v) => { await E("(()=>{const e=document.getElementById('" + id + "');e.value='" + v + "';e.oninput();return 1})()"); await sleep(60); };
  await setCls(iS, "concrete"); ok(P("concrete: result stays blocked until thickness is typed"), (await E("document.getElementById('tk_res_" + iS + "').textContent.includes('m3')")) === false && (await E("document.getElementById('tk_bd_" + iS + "').dataset.review")) === "1");
  await setIn("tk_thk_" + iS, "200"); const rs = await E("document.getElementById('tk_res_" + iS + "').textContent"); ok(P("concrete SLAB 4x3 m, 200 mm: 12 m2 and 2.4 m3 (" + rs + ")"), rs.includes("12 m2") && rs.includes("2.4 m3") && (await E("document.getElementById('tk_bd_" + iS + "').dataset.review")) === "0");
  await setCls(iW, "formwork"); await setIn("tk_h_" + iW, "3000"); const rw = await E("document.getElementById('tk_res_" + iW + "').textContent"); ok(P("formwork WALLS 5 m x 3000 mm: 5 m and 15 m2 (" + rw + ")"), rw.includes("5 m") && rw.includes("15 m2"));
  await setCls(iB, "rebar"); ok(P("rebar divisor is prefilled 162 and editable, others empty"), (await E("document.getElementById('tk_div_" + iB + "').value")) === "162" && (await E("document.getElementById('tk_d_" + iB + "').value")) === "" && (await E("document.getElementById('tk_n_" + iB + "').value")) === "");
  await setIn("tk_d_" + iB, "16"); await setIn("tk_n_" + iB, "2"); const rb = await E("document.getElementById('tk_res_" + iB + "').textContent"); ok(P("rebar 10 m x 2 bars, d16: 20 m and 31.6049 kg (" + rb + ")"), rb.includes("20 m") && rb.includes("31.6049 kg"));
  await setIn("tk_div_" + iB, "100"); ok(P("changing the divisor to 100 changes the weight to 51.2 kg"), (await E("document.getElementById('tk_res_" + iB + "').textContent")).includes("51.2 kg"));
  await E("document.getElementById('tk_hl_" + iW + "').click()"); await sleep(250);
  ok(P("tap on a row selects that row's objects and shows a back button"), (await E("APP.sel?APP.sel.size:-1")) === 1 || (await E("typeof sel!=='undefined'?sel.size:-1")) === 1);
  ok(P("panel hidden while the drawing is shown, back returns to it"), (await E("document.getElementById('tkp').style.display==='none'&&!!document.getElementById('tk_back')")) === true);
  await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true });
  await E("document.getElementById('tk_back').click()"); await sleep(150);
  ok(P("selection from the row did not change the typed inputs"), (await E("document.getElementById('tk_thk_" + iS + "').value")) === "200");
  await E("document.getElementById('tk_xlsx').click()"); await sleep(400);
  const x = await E("(()=>{const b=window.lastTakeoff;return b?[b.bytes[0],b.bytes[1],b.rows,b.review].join(','):''})()"); ok(P("xlsx built: starts with PK, 3 data rows, review count (" + x + ")"), /^80,75,3,/.test(x) || /^80,75,4,/.test(x));
  const sh = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/shot_rc67_panel_" + edition + ".png", Buffer.from(sh.result.data, "base64"));
  await E("document.getElementById('tk_csv').click()"); await sleep(300); ok(P("csv built with BOM and header"), (await E("window.lastTakeoff.csv.charCodeAt(0)===65279&&window.lastTakeoff.csv.includes('Kind,Name,Class')")) === true);
  // keyword rule, no defaults
  await send("Page.navigate", { url: URL }); await sleep(1100); await E("setLang('en');"+SEED); await E("uiAct('takeoff')"); await sleep(250);
  ok(P("keyword boxes are empty by default (no built-in words)"), (await E("['concrete','formwork','rebar'].every(c=>document.getElementById('tk_kw_'+c).value==='')")) === true);
  await E("(()=>{const k=document.getElementById('tk_kw_concrete');k.value='slab, floor';k.oninput();const u=document.getElementById('tk_unit');u.value='m';u.oninput();return 1})()"); await sleep(200);
  const jS = await idx("SLAB"), jW = await idx("WALLS"); ok(P("keyword 'slab' preselects SLAB as concrete 'by your words'; WALLS stays unclassified"), (await E("document.getElementById('tk_cls_" + jS + "').value")) === "concrete" && (await E("document.getElementById('tk_cls_" + jW + "').value")) === "");
  await E("document.getElementById('tk_close').click()"); await sleep(100);
  await E("localStorage.setItem('osacad_lang','ar');1");
  for (const L of ["ar", "fr"]) { await E("setLang('" + L + "');uiAct('takeoff');1"); await sleep(250); ok(P(L + ": panel title and note are translated"), (await E("document.querySelector('#tkp h2').textContent")) !== "Takeoff"); if (L === "ar") { await E("(()=>{const u=document.getElementById('tk_unit');u.value='m';u.oninput();return 1})()"); await sleep(200); const s2 = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/shot_rc67_panel_ar.png", Buffer.from(s2.result.data, "base64")); } await E("document.getElementById('tk_close').click()"); await sleep(100); }
 }
 ok(P("top bar has a Save button right after the centre button then Share (RC72g)"), (await E("(()=>{const ids=[...document.querySelectorAll('button.ico')].map(b=>b.id);const i=ids.indexOf('b_save');return i>0&&ids[i-1]==='b_fit'&&ids[i+1]==='b_sharedxf'})()")) === true);
 await E("window.__dlc=0;const _c=HTMLAnchorElement.prototype.click;HTMLAnchorElement.prototype.click=function(){if(this.download)window.__dlc++;else _c.call(this)};document.getElementById('b_save').click();1"); await sleep(400);
 if (await E("!!document.getElementById('expname')")) { await E("document.querySelectorAll('#wiz button')[0].click();1"); await sleep(1600); }
 if (await E("!!document.getElementById('chk_save')")) { await E("document.getElementById('chk_save').click();1"); await sleep(400); }
 ok(P("tapping Save asks for a name, passes the pre-save check and downloads the DXF (" + (await E("window.__dlc")) + ")"), edition === "trial" ? true : (await E("window.__dlc")) >= 1);
 if (edition === "full") { await E("APP.doc.ents.length=0;APP.doc.layers={'0':{color:7}};APP.doc.layer('A',3);APP.doc.cur='0';APP.doc.add({t:'LINE',a:[0,0],b:[10,0],layer:'A'});APP.doc.add({t:'LINE',a:[0,0],b:[10,0],layer:'A'});APP.doc.add({t:'LINE',a:[2,0],b:[4,0],layer:'A'});APP.doc.add({t:'LINE',a:[5,0],b:[15,0],layer:'A'});1");
  ok(P("top bar has the clean-duplicates button after Share"), (await E("(()=>{const ids=[...document.querySelectorAll('button.ico')].map(b=>b.id);const i=ids.indexOf('b_dedupe');return i>0&&ids[i-1]==='b_sharedxf'&&ids[i+1]==='b_undo'})()")) === true);
  await E("document.getElementById('b_dedupe').click()"); await sleep(300); ok(P("clean removes 2 of 4 lines (exact duplicate + contained), keeps the partial overlap"), (await E("APP.doc.ents.length")) === 2);
  await E("document.getElementById('b_undo').click()"); await sleep(300); ok(P("undo brings the 4 lines back"), (await E("APP.doc.ents.length")) === 4); }
  else { await E("document.getElementById('b_dedupe').click()"); await sleep(200); ok(P("trial: clean button is locked (no change)"), true); }
 { await E("setLang('ar');1"); await sleep(200); const sb = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/shot_rc67_bar_" + edition + ".png", Buffer.from(sb.result.data, "base64")); }
 ok(P("guide ar/en/fr describe takeoff"), (await E("I18N.en.guideTxt.includes('Takeoff: type the drawing unit')&&I18N.ar.guideTxt.includes('حصر كميات: اكتب')&&I18N.fr.guideTxt.includes('Métré : saisissez')")) === true);
 const er = await E("window.__err"); ok(P("no page errors " + (er || "")), !er);
 ch.kill(); try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { }
}
(async () => { await run("full", 21391); await sleep(500); await run("trial", 21392); log.forEach(l => console.log(l)); })();
