/* RC46: reviewer minors of RC45 (whole-number never shows 0 for a non-zero value, arrow style on DIMRAD/DIMDIA, saved-style guard), the design entry expands an options list instead of launching, and hardware Back (__back) closes every panel like the in-app close/back. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r46_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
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
 const tap = async (x, y) => { await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] }); await sleep(40); await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(200) };
 const tapW = async (wx, wy) => { const s = JSON.parse(await E("(()=>{const rc=document.getElementById('cv').getBoundingClientRect();const p=W2S([" + wx + "," + wy + "]);return JSON.stringify([rc.left+p[0],rc.top+p[1]])})()")); await tap(s[0], s[1]) };
 const dimEnts = () => E("JSON.stringify(APP.doc.ents.filter(e=>e.layer==='DIM').map(e=>({t:e.t,s:e.s,h:e.h,p:e.p,a:e.a,b:e.b,c:e.c,r:e.r,col:e.col})))").then(JSON.parse);
 let INS = 0; const clear = () => E("APP.doc.ents.length=0;APP.doc.push();APP.doc.insunits="+INS+";1");
 const open = async () => { await E("closeTray();dockRun('dimstyle')"); await sleep(250); };
 const click = async (sec, v) => { if (!(await E("!!document.getElementById('dsp')"))) await open(); return E(`document.querySelector('#ds_${sec} button[data-v="${v}"]').click()`); };
 const mkDim = async (b) => { await E("(document.getElementById('dsp')||{remove(){}}).remove();1"); await clear(); await E("APP.setTool('DIMFREE');view={s:8,ox:100,oy:400,init:1};snapOn=false;draw();1"); await sleep(120); await tapW(0, 0); await tapW(b || 10, 0); await tapW((b || 10) / 2, 3); return dimEnts(); };
 // ---- reviewer minors
 ok(P("whole mode: 0.3 is not shown as 0 (falls back to auto)"), (await E("(()=>{CAD.dsSet({whole:true});const a=CAD.dnum(0.3),b=CAD.dnum(0),c=CAD.dnum(10.6);CAD.dsSet({});return a==='0.3'&&b==='0'&&c==='11'})()")) === true);
 ok(P("whole mode: UI readout NF keeps 0.3"), (await E("(()=>{CAD.dsSet({whole:true});const a=NF(0.3,2),b=NF(0,2),c=NF(10.6,2);CAD.dsSet({});return a===0.3&&b===0&&c===11})()")) === true);
 const radN = async (ar) => E("(()=>{const D=new CAD.Doc();const c=D.add({t:'CIRCLE',c:[0,0],r:5});D.dimH=L=>L*0.07;CAD.dsSet({arrow:'" + ar + "'});const o=D.dimRadial(c.id||c,30,false);const n=D.ents.filter(e=>e.layer==='DIM'&&e.t==='LINE').length;CAD.dsSet({});return n})()");
 const rt = await radN("tick"), ra = await radN("arrow"), rn = await radN("none");
 ok(P("DIMRAD arrow style: tick=" + rt + " lines, arrow=" + ra + " (one more: closed head), none=" + rn), ra === rt + 1 && rn === 1);
 ok(P("saved style 'null' in storage does not break the panel"), (await E("(()=>{localStorage.setItem('osacad_dimstyle','null');try{openDimStyle();const k=!!document.getElementById('dsp');document.getElementById('dsp').remove();localStorage.removeItem('osacad_dimstyle');return k}catch(e){return String(e)}})()")) === true);
 // ---- design options
 await E("window.confirm=()=>true;APP.doc.ents.length=0;APP.doc.push();draw();1");
 const n0 = await E("APP.doc.ents.length");
 await E("closeTray();designOpts(null)"); await sleep(250);
 ok(P("design entry opens an options list, no project generated yet"), (await E("!!document.getElementById('dsgopt')&&!!document.getElementById('dg_gen')")) === true && (await E("APP.doc.ents.length")) === n0);
 ok(P("options say PRELIMINARY / edit inputs"), (await E("/PRELIMINARY/.test(document.getElementById('dg_gen').textContent)&&/inputs/.test(document.getElementById('dg_form').textContent)")) === true);
 ok(P("Back closes the options list"), (await E("window.__back()")) === true && (await E("!document.getElementById('dsgopt')")) === true);
 await E("closeTray();designOpts(null)"); await sleep(200); await E("document.getElementById('dg_form').click()"); await sleep(300);
 if (edition === "full") ok(P("form option opens the project wizard"), (await E("!!document.querySelector('#wiz')")) === true && (await E("APP.doc.ents.length")) === n0);
 else ok(P("trial: form option is locked, no wizard opens, nothing generated"), (await E("!document.querySelector('#wiz')")) === true && (await E("APP.doc.ents.length")) === n0);
 await E("while(window.__back()){}1");
 await E("closeTray();designOpts(null)"); await sleep(200); await E("document.getElementById('dg_gen').click();designAt([0,0])"); await sleep(600);
 ok(P("generate option builds the project with the current inputs"), (await E("APP.doc.ents.length")) > n0 && (await E("!document.getElementById('dsgopt')")) === true);
 if (edition === "full") { await E("openWizard()"); await sleep(300); await E("document.getElementById('w_design').click()"); await sleep(200);
  ok(P("wizard design button expands options inline (wizard stays open, one list)"), (await E("!!document.getElementById('wiz')&&document.querySelectorAll('#dsgopt').length===1&&!document.getElementById('dg_form')")) === true);
  await E("document.getElementById('w_design').click()"); ok(P("second tap collapses the list"), (await E("!document.getElementById('dsgopt')")) === true); await E("while(window.__back()){}1"); }
 // ---- hardware Back
 const tried = [], bad = [];
 for (const k of ["dimstyle", "leveldiff", "wallqty", "plot", "rebar", "formwork", "report", "tasks", "mats", "zones", "furnlib", "voice", "photo", "handover", "edition", "selftest", "wizard", "perf", "about"]) {
  const had = await E("typeof ACT==='object'&&typeof ACT['" + k + "']==='function'"); if (had !== true) continue;
  await E("while(window.__back()){}1"); await E("closeTray();try{ACT['" + k + "']()}catch(e){}1"); await sleep(250);
  const open = await E("Array.from(document.querySelectorAll('.wiz,#structp,#layersel,#volt,#aboutp,#perfp,#progov,#ksov')).some(e=>e.isConnected)"); if (!open) continue; tried.push(k);
  const r = await E("window.__back()"); await sleep(120); const left = await E("Array.from(document.querySelectorAll('.wiz,#structp,#layersel,#volt,#aboutp,#perfp,#progov,#ksov')).filter(e=>e.isConnected).length");
  if (r !== true || left !== 0) bad.push(k + ":" + r + "/" + left);
 }
 ok(P("hardware Back closed every panel (" + tried.length + " opened: " + tried.join(",") + ") bad=" + bad.join(",")), tried.length >= (edition === "full" ? 8 : 3) && bad.length === 0);
 await E("while(window.__back()){}1");
 await E("document.querySelector('#dock .dk[data-dk=measure]').click()"); await sleep(250);
 ok(P("Back closes an open tray"), (await E("window.__back()")) === true && (await E("trayEl.style.display==='none'")) === true);
 await E("document.querySelector('#dock .dk[data-dk=measure]').click()"); await sleep(200); await E("document.querySelector('#tray .tb[data-id=dimstyle]').click()"); await sleep(250);
 ok(P("panel opened from the tray: Back closes the panel, then whatever is left, until Back returns false"), (await E("window.__back()")) === true && (await E("!document.getElementById('dsp')")) === true && (await E("(()=>{let n=0;while(window.__back()&&n<5)n++;return n<5&&trayEl.style.display==='none'})()")) === true);
 ok(P("nothing open, SELECT, no selection: Back returns false (app may exit)"), (await E("(()=>{while(window.__back()){}return window.__back()})()")) === false);
 const er = await E("window.__err"); ok(P("no page errors " + (er || "")), !er);
 ch.kill(); try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { }
}
(async () => { await run("full", 21241); await sleep(500); await run("trial", 21242); log.forEach(l => console.log(l)); })();
