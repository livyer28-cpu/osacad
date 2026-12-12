/* RC50: ANY open*() / closePop / locked tap cancels the pick (generic loop). (RC49: pick cancel on panels/menus/trays, cancel message after a refused replace, saved wizard values used by generate, floor plan corner wording. (RC48 base: design "generate" asks for an insertion point, draws there and zooms to it; level difference signed numbers. (base: reviewer minors of RC45 (whole-number never shows 0 for a non-zero value, arrow style on DIMRAD/DIMDIA, saved-style guard), the design entry expands an options list instead of launching, and hardware Back (__back) closes every panel like the in-app close/back. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { console.log((c?"PASS ":"FAIL ")+n); log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r52_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + port, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + port + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const P = n => "[" + edition + "] " + n;
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__NOSIGN=1;" });
 if (edition === "trial") await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__integ="1";window.AndroidBridge={edition:()=>"trial",trialIntegrity:()=>window.__integ,trialSync:()=>{},save:()=>"ok",saveB64:()=>"ok",shareLast:()=>"ok",openOrder:u=>{}};` });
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


 const cvr = JSON.parse(await E("JSON.stringify((r=>({l:r.left,t:r.top,w:r.width,h:r.height}))(document.getElementById('cv').getBoundingClientRect()))"));
 await E("window.confirm=()=>true;localStorage.removeItem('osacad_sign');localStorage.removeItem('osacad_wiz');APP.doc.ents.length=0;APP.doc.push();view={s:1,ox:0,oy:0,init:1};draw();1");
 const cnt = () => E("APP.doc.ents.length"); const el = id => E("!!document.getElementById('" + id + "')");
 const startPick = async () => { await E("closeTray();for(let q=0;q<9&&window.__back();q++){}designOpts(null)"); await sleep(150); await E("document.getElementById('dg_gen').click()"); await sleep(150); };
 // (2) invalid saved aspect / area
 await E("__lz('engine');1");
 for (const [k, v] of [["aspect", 0], ["aspect", -1], ["area", 0]]) {
  await E("localStorage.setItem('osacad_wiz',JSON.stringify(Object.assign(wizDefaults(),{" + k + ":" + v + "})));APP.doc.ents.length=0;APP.doc.push();1"); await startPick(); await tap(cvr.l + 100, cvr.t + 200); await sleep(500);
  const m = await E("document.getElementById('msg').textContent"); 
  ok(P("saved " + k + " " + v + ": wizard message shown, no raw JS error, nothing drawn"), (await cnt()) === 0 && !/Invalid array|RangeError|undefined|NaN/.test(m) && /> 0/.test(m));
 }
 await E("localStorage.removeItem('osacad_wiz');1");
 await E("localStorage.setItem('osacad_wiz',JSON.stringify(Object.assign(wizDefaults(),{aspect:1.5})));APP.doc.ents.length=0;APP.doc.push();1"); await startPick(); await tap(cvr.l + 100, cvr.t + 200); await sleep(800); ok(P("valid saved aspect still draws"), (await cnt()) > 100); await E("localStorage.removeItem('osacad_wiz');1");
 // (3) self-entered
 await E("localStorage.setItem('osacad_sign',JSON.stringify({asked:1,name:'Test Engineer',prof:'Civil engineer',sig:[[[0,0],[100,100],[200,0]]]}));doc.sgTrail=[{n:'Test Engineer',p:'Civil engineer',g:[[[0,0],[100,100]]],ts:'2026-12-06 10:00',note:'a'},{n:'Test Engineer',p:'',g:[[[0,0],[100,100]]],ts:'2026-12-06 10:05',note:'b'}];1");
 const dxf = await E("CAD.toDXF(SD())");
 ok(P("DXF stamp: profession is marked self-entered (prepared-by line and trail entry)"), (dxf.match(/Civil engineer \(self-entered\)/g) || []).length >= 2 && !/Civil engineer[^(]/.test(dxf.replace(/Civil engineer \(self-entered\)/g, "")));
 ok(P("an entry without a profession gets no suffix"), (dxf.match(/self-entered/g) || []).length === 2);
 await E("doc.ents=[{id:1,t:'LINE',layer:'0',a:[0,0],b:[20,0]},{id:2,t:'LINE',layer:'0',a:[20,0],b:[20,12]},{id:3,t:'LINE',layer:'0',a:[20,12],b:[0,12]},{id:4,t:'LINE',layer:'0',a:[0,12],b:[0,0]}];1");
 ok(P("PDF stamp text carries (self-entered)"), (await E("CAD.plotAuto(SD(),{scale:0,mmPerUnit:1000,paper:'A3'}).pdf.indexOf('self-entered')")) > 0);
 ok(P("self-entered label exists in ar, en, fr"), (await E("['ar','en','fr'].every(l=>typeof I18N[l].sgSelf==='string'&&I18N[l].sgSelf.length>3)")) === true);
 ok(P("PNG footer draws (profession marked)"), (await E("(()=>{const c=document.getElementById('cv');return sgStampCanvas(c).height>c.height})()")) === true);
 // (1) order: role wizard first, then the signature prompt
 await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__NOSIGN=0;window.__SIGNPROMPT=1;" });
 await E("localStorage.removeItem('osacad_sign');localStorage.removeItem('osacad_profile');1"); await send("Page.reload"); await sleep(1000);
 if (edition === "trial") { await E("window.__trialNet&&window.__trialNet(Date.now())"); await sleep(700); await E("(document.getElementById('trialnoteok')||{click(){}}).click()"); }
 await sleep(4500);
 if (edition === "full") {
  ok(P("first open: the role wizard is showing and the signature prompt is NOT stacked on it"), (await el("role_later")) && !(await el("sgp")));
  await sleep(3000); ok(P("still not stacked 3 s later"), (await el("role_later")) && !(await el("sgp")));
  await E("document.getElementById('role_later').click()"); await sleep(3500);
  ok(P("after the role wizard closes the signature prompt opens"), !(await el("role_later")) && (await el("sgp")));
 } else {
  ok(P("trial (no role wizard): RC54 no signature prompt at start (reachable from the menu)"), (await el("sgp")) === false);
 }
 const er = await E("window.__err"); ok(P("no page errors " + (er || "")), !er);
 ch.kill(); }
(async () => { const w = process.argv[2]; if (!w || w === "full") await run("full", 21321); if (!w || w === "trial") { await sleep(500); await run("trial", 21322); } log.forEach(l => console.log(l)); })();
