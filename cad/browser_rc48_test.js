/* RC48: design "generate" asks for an insertion point, draws there and zooms to it; level difference signed numbers. (base: reviewer minors of RC45 (whole-number never shows 0 for a non-zero value, arrow style on DIMRAD/DIMDIA, saved-style guard), the design entry expands an options list instead of launching, and hardware Back (__back) closes every panel like the in-app close/back. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r48_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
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
 const canvasPt = async (sx, sy) => { await tap(sx, sy); };
 const cvr = JSON.parse(await E("JSON.stringify((r=>({l:r.left,t:r.top,w:r.width,h:r.height}))(document.getElementById('cv').getBoundingClientRect()))"));
 const fpBox = () => E("JSON.stringify((SHEETS.find(x=>/FLOOR PLAN LEVEL 1/.test(x.title))||{}).box||null)").then(JSON.parse);
 const inView = async b => E("(()=>{const b=" + JSON.stringify(b) + ",r=document.getElementById('cv').getBoundingClientRect();const p=[W2S([b[0],b[1]]),W2S([b[2],b[3]])];return p.every(q=>q[0]>=0&&q[0]<=r.width&&q[1]>=0&&q[1]<=r.height)})()");
 await E("window.confirm=()=>true;APP.doc.ents.length=0;APP.doc.push();view={s:1,ox:0,oy:0,init:1};draw();1");
 const n0 = await E("APP.doc.ents.length");
 await E("closeTray();designOpts(null)"); await sleep(250); await E("document.getElementById('dg_gen').click()"); await sleep(250);
 ok(P("generate asks for the insertion point first: prompt shown, nothing drawn yet"), (await E("pendingDesign===true")) === true && (await E("APP.doc.ents.length")) === n0 && /Tap the canvas/.test(await E("document.getElementById('msg').textContent")) && (await E("!document.getElementById('dsgopt')")) === true);
 const px = cvr.l + 120, py = cvr.t + 200;
 const exp = JSON.parse(await E("JSON.stringify(pick([120,200]))")); await tap(px, py); await sleep(900);
 const n1 = await E("APP.doc.ents.length"); let b1 = await fpBox();
 ok(P("first tap on an empty drawing: project drawn (" + n1 + " entities), pick cleared"), n1 > 100 && (await E("pendingDesign===null")) === true);
 ok(P("floor plan lower-left corner sits at the tapped point " + JSON.stringify(b1) + " vs " + JSON.stringify(exp)), b1 && Math.abs(b1[0] - exp[0]) < 1e-6 && Math.abs(b1[1] - exp[1]) < 1e-6);
 ok(P("screen jumped to the generated floor plan (all four corners on screen)"), b1 && (await inView(b1)) === true);
 ok(P("done message shown"), /Project drawn/.test(await E("document.getElementById('msg').textContent")));
 // a pending LISP prompt (his "Columns:" bar) is cancelled first, then the point pick starts
 await E("window.__lr=null;lispAsk({kind:'point',prompt:'Columns:'}).then(a=>{window.__lr=a});1"); await sleep(150);
 ok(P("LISP prompt bar is up before generate"), (await E("!!document.getElementById('lispbar')&&lispPend!==null")) === true);
 await E("closeTray();designOpts(null)"); await sleep(200); await E("document.getElementById('dg_gen').click()"); await sleep(400);
 ok(P("generate cancels the pending LISP prompt, bar gone, point pick waiting with its own prompt"), (await E("lispPend===null&&!document.getElementById('lispbar')&&pendingDesign===true&&window.__lr&&window.__lr.cancel===true")) === true && /Tap the canvas/.test(await E("document.getElementById('msg').textContent")));
 await E("window.__back()");
 // second run on an open drawing at another point, with the view somewhere else
 await E("view.ox+=5000;draw();1"); await E("closeTray();designOpts(null)"); await sleep(200); await E("document.getElementById('dg_gen').click()"); await sleep(200);
 ok(P("with a project open: pick again, still nothing replaced before the tap"), (await E("pendingDesign===true")) === true && (await E("APP.doc.ents.length")) === n1);
 const exp2 = JSON.parse(await E("JSON.stringify(pick([60,90]))")); await tap(cvr.l + 60, cvr.t + 90); await sleep(900); const b2 = await fpBox();
 ok(P("second run lands at the new point and is in view"), b2 && Math.abs(b2[0] - exp2[0]) < 1e-6 && Math.abs(b2[1] - exp2[1]) < 1e-6 && (await inView(b2)) === true && (await E("APP.doc.ents.length")) === n1);
 // Back during the pick
 await E("closeTray();designOpts(null)"); await sleep(200); await E("document.getElementById('dg_gen').click()"); await sleep(200);
 const before = await E("APP.doc.ents.length"), bb = await fpBox();
 ok(P("Back during the pick cancels it: returns true, nothing drawn or changed"), (await E("window.__back()")) === true && (await E("pendingDesign===null")) === true && (await E("APP.doc.ents.length")) === before && JSON.stringify(await fpBox()) === JSON.stringify(bb));
 await tap(cvr.l + 200, cvr.t + 300); ok(P("a tap after the cancel does not generate"), JSON.stringify(await fpBox()) === JSON.stringify(bb));
 // picking another tool cancels as well
 await E("closeTray();designOpts(null)"); await sleep(200); await E("document.getElementById('dg_gen').click();APP.setTool('DIST')"); ok(P("choosing a measure tool cancels the pick"), (await E("pendingDesign===null")) === true); await E("APP.setTool('SELECT')");
 // wizard path
 if (edition === "full") { await E("openWizard()"); await sleep(250); await E("document.getElementById('w_design').click()"); await sleep(150); await E("document.getElementById('dg_gen').click()"); await sleep(250);
  ok(P("from the wizard: the wizard closes so the canvas can be tapped; pick is waiting"), (await E("!document.getElementById('wiz')&&pendingDesign===true")) === true); await E("window.__back()"); }
 // ---- level difference sign
 const ldv = async (a, b) => E("(()=>{ACT.leveldiff();const A=document.getElementById('ld_l1'),B=document.getElementById('ld_l2');A.value='" + a + "';B.value='" + b + "';A.dispatchEvent(new Event('input'));const o=document.getElementById('ld_out').textContent;document.getElementById('ldp').remove();return o})()");
 let o = await ldv("100", "50"); ok(P("100 -> 50 shows -50 (" + o + ")"), /-50/.test(o));
 o = await ldv("100", "150"); ok(P("100 -> 150 shows +50"), /\+50/.test(o));
 o = await ldv("-5", "5"); ok(P("-5 -> +5 accepted: +10"), /\+10/.test(o));
 o = await ldv("5", "5"); ok(P("equal levels show 0 without a sign"), !/[+-]0/.test(o) && /0/.test(o));
 ok(P("each level field has a +/- button"), (await E("(()=>{ACT.leveldiff();const k=!!document.getElementById('ld_sg1')&&!!document.getElementById('ld_sg2');return k})()")) === true);
 await E("(()=>{const A=document.getElementById('ld_l1'),B=document.getElementById('ld_l2');A.value='';B.value='50';document.getElementById('ld_sg1').click();A.value+='100';A.dispatchEvent(new Event('input'))})()");
 ok(P("+/- button puts a minus in an empty field, typing continues: '-100' -> diff +150"), (await E("document.getElementById('ld_l1').value")) === "-100" && /\+150/.test(await E("document.getElementById('ld_out').textContent")));
 await E("document.getElementById('ld_sg1').click()"); ok(P("second press removes the minus"), (await E("document.getElementById('ld_l1').value")) === "100");
 await E("document.getElementById('ldp').remove()");
 // ---- in-app guide
 await E("showMenu()"); await sleep(250);
 const gb = await E("(()=>{const b=Array.from(document.querySelectorAll('#quickrow button')).find(x=>x.textContent.trim()===t('guideBtn'));if(!b)return 'none';b.click();return 'ok'})()"); await sleep(250);
 ok(P("More menu has the guide entry and it opens (" + gb + ")"), gb === "ok" && (await E("!!document.getElementById('guidep')")) === true);
 ok(P("guide text covers design options + point pick, Back, level +/-, dimension style"), (await E("(()=>{const x=document.getElementById('guidebody').textContent;return /Design the project/.test(x)&&/tap the canvas/i.test(x)&&/Phone Back/.test(x)&&/[+][/]-/.test(x)&&/Dimension style/.test(x)})()")) === true);
 ok(P("guide exists in ar/en/fr"), (await E("['ar','en','fr'].every(l=>I18N[l].guideBtn&&I18N[l].guideTxt.length>300)")) === true);
 ok(P("Back closes the guide"), (await E("window.__back()")) === true && (await E("!document.getElementById('guidep')")) === true);
 const er = await E("window.__err"); ok(P("no page errors " + (er || "")), !er);
 ch.kill(); }
(async () => { await run("full", 21271); await sleep(500); await run("trial", 21272); log.forEach(l => console.log(l)); })();
