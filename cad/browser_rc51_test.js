/* RC50: ANY open*() / closePop / locked tap cancels the pick (generic loop). (RC49: pick cancel on panels/menus/trays, cancel message after a refused replace, saved wizard values used by generate, floor plan corner wording. (RC48 base: design "generate" asks for an insertion point, draws there and zooms to it; level difference signed numbers. (base: reviewer minors of RC45 (whole-number never shows 0 for a non-zero value, arrow style on DIMRAD/DIMDIA, saved-style guard), the design entry expands an options list instead of launching, and hardware Back (__back) closes every panel like the in-app close/back. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { console.log((c?"PASS ":"FAIL ")+n); log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r51_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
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

 const sleep2 = sleep; const cvr = JSON.parse(await E("JSON.stringify((r=>({l:r.left,t:r.top,w:r.width,h:r.height}))(document.getElementById('cv').getBoundingClientRect()))"));
 await E("window.confirm=()=>true;localStorage.removeItem('osacad_sign');localStorage.removeItem('osacad_wiz');APP.doc.ents.length=0;APP.doc.push();view={s:1,ox:0,oy:0,init:1};draw();1");
 const cnt = () => E("APP.doc.ents.length");
 const startPick = async () => { await E("closeTray();for(let q=0;q<9&&window.__back();q++){}designOpts(null)"); await sleep(150); await E("document.getElementById('dg_gen').click()"); await sleep(150); };
 const el = (id) => E("!!document.getElementById('" + id + "')");
 const setv = (id, v) => E("(()=>{const e=document.getElementById('" + id + "');e.value=" + JSON.stringify(v) + ";e.dispatchEvent(new Event('input',{bubbles:true}))})()");
 const drawSig = async () => { const r = JSON.parse(await E("JSON.stringify((r=>({l:r.left,t:r.top,w:r.width,h:r.height}))(document.getElementById('sg_pad').getBoundingClientRect()))")); const pts = [[.1,.7],[.25,.2],[.4,.8],[.55,.25],[.8,.6]]; await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: r.l + r.w * pts[0][0], y: r.t + r.h * pts[0][1], id: 1 }] }); for (const p of pts.slice(1)) { await sleep(30); await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: r.l + r.w * p[0], y: r.t + r.h * p[1], id: 1 }] }); } await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(150); };
 // 1 menu buttons and generic cancel for the new panels
 await E("showMenu()"); await sleep(150);
 ok(P("More menu quick row has sign and profile buttons"), (await E("['sign','profile'].every(q=>!!document.querySelector('#quickrow [data-q=\"'+q+'\"]'))")) === true); await E("closePop()");
 for (const fn of ["openSign", "openSignProfile"]) { await startPick(); await E("try{" + fn + "()}catch(e){}1"); ok(P(fn + "() cancels a pending point pick"), (await E("pendingDesign===null")) === true); await E("for(let q=0;q<9&&window.__back();q++){}document.querySelectorAll('#sgp,#sgs').forEach(e=>e.remove());1"); }
 // 2 sign before profile asks for the profile
 await E("openSign()"); await sleep(200); ok(P("sign without a profile opens the profile form, no trail entry"), (await el("sgp")) && !(await el("sgs")) && (await E("(doc.sgTrail||[]).length")) === 0);
 // 3 validation
 await E("document.getElementById('sg_save').click()"); ok(P("save with no name is refused"), /name|اسمك|nom/i.test(await E("document.getElementById('sg_msg').textContent")) && (await E("localStorage.getItem('osacad_sign')||''")).indexOf('"name"') < 0);
 await setv("sg_name", "Test Engineer"); await setv("sg_prof", "Civil engineer"); await E("document.getElementById('sg_save').click()"); ok(P("save with a name but no signature is refused"), (await el("sgp")) && (await E("localStorage.getItem('osacad_sign')||''")).indexOf('"sig"') < 0);
 await drawSig(); await E("document.getElementById('sg_save').click()"); await sleep(200);
 const pf = JSON.parse(await E("localStorage.getItem('osacad_sign')"));
 ok(P("profile saved locally: name, profession and finger-drawn strokes"), pf.name === "Test Engineer" && pf.prof === "Civil engineer" && Array.isArray(pf.sig) && pf.sig.length >= 1 && pf.sig[0].length >= 3 && !(await el("sgp")));
 // 4 generate a drawing and sign twice
 await E("APP.doc.ents.length=0;APP.doc.push();1"); await startPick(); await tap(cvr.l + 100, cvr.t + 200); await sleep(900); ok(P("a plan was generated"), (await cnt()) > 100);
 ok(P("new drawing starts with an empty trail"), (await E("(doc.sgTrail||[]).length")) === 0);
 await E("openSign()"); await sleep(200); await setv("sg_note", "first review"); await E("document.getElementById('sg_do').click()"); await sleep(200);
 await E("openSign()"); await sleep(200); await setv("sg_note", "after changes"); await E("document.getElementById('sg_do').click()"); await sleep(200);
 const tr = JSON.parse(await E("JSON.stringify(doc.sgTrail)"));
 ok(P("two sign-offs recorded in order with name, profession, signature, time and note"), tr.length === 2 && tr[0].note === "first review" && tr[1].note === "after changes" && tr.every(e => e.n === "Test Engineer" && e.p === "Civil engineer" && /^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(e.ts) && e.g.length >= 1));
 await E("openSign()"); await sleep(200); const rows = JSON.parse(await E("JSON.stringify(Array.from(document.querySelectorAll('#sg_list .sg_row')).map(r=>r.textContent))"));
 ok(P("trail list marks oldest and newest"), rows.length === 2 && /oldest/.test(rows[0]) && /newest/.test(rows[1]) && !/oldest|newest/.test(rows[1].replace(/newest/, ""))); await E("document.getElementById('sg_close').click()");
 // 5 persistence
 await E("autosaveNow()"); const sv = JSON.parse(await E("localStorage.getItem('bldgen_cad')")); ok(P("trail is in the autosave"), Array.isArray(sv.sg) && sv.sg.length === 2);
 await send("Page.reload"); await sleep(1800); if (edition === "trial") { await E("window.__trialNet&&window.__trialNet(Date.now())"); await sleep(700); await E("(document.getElementById('trialnoteok')||{click(){}}).click()"); } await E("setLang('en');window.confirm=()=>true;1"); ok(P("trail and profile survive a reload"), (await E("(doc.sgTrail||[]).length")) === 2 && (await E("JSON.parse(localStorage.getItem('osacad_sign')).name")) === "Test Engineer");
 // 6 stamp on DXF
 const plain = await E("CAD.toDXF(doc)"), stamped = await E("CAD.toDXF(SD())");
 ok(P("DXF stamp: name, profession, trail notes and SIGNOFF layer present; plain DXF has none"), /Test Engineer/.test(stamped) && /Civil engineer/.test(stamped) && /first review/.test(stamped) && /SIGNOFF/.test(stamped) && !/SIGNOFF|Test Engineer/.test(plain));
 ok(P("DXF stamp holds the signature as polylines (more polylines than plain)"), (stamped.match(/LWPOLYLINE|POLYLINE/g) || []).length > (plain.match(/LWPOLYLINE|POLYLINE/g) || []).length);
 ok(P("the real drawing is not changed by stamping"), (await E("(()=>{SD();return !doc.ents.some(e=>e.layer==='SIGNOFF')&&!doc.layers.SIGNOFF})()")) === true);
 ok(P("stamp sits below the drawing (not on top of it)"), (await E("(()=>{const e=doc.extents(true);const st=SD().ents.filter(x=>x.layer==='SIGNOFF');return st.length>10&&st.every(x=>{const y=x.t==='LINE'?Math.max(x.a[1],x.b[1]):x.t==='TEXT'?x.p[1]:Math.max(...x.pts.map(p=>p[1]));return y<=e[1]+1e-6})})()")) === true);
 // 7 PDF (small drawing so the automatic scale search stays quick)
 await E("window.__keep=doc.ents;doc.ents=[{id:1,t:'LINE',layer:'0',a:[0,0],b:[20,0]},{id:2,t:'LINE',layer:'0',a:[20,0],b:[20,12]},{id:3,t:'LINE',layer:'0',a:[20,12],b:[0,12]},{id:4,t:'LINE',layer:'0',a:[0,12],b:[0,0]}];1");
 const pd = JSON.parse(await E("(()=>{const a=CAD.plotAuto(doc,{scale:0,mmPerUnit:1000,paper:'A3'}),b=CAD.plotAuto(SD(),{scale:0,mmPerUnit:1000,paper:'A3'});return JSON.stringify({a:a.pdf.length,b:b.pdf.length,pa:a.polylines,pb:b.polylines})})()"));
 ok(P("PDF stamp adds lines to the plot (" + pd.pa + " -> " + pd.pb + " polylines)"), pd.pb > pd.pa + 10 && pd.b > pd.a);
 const wn = JSON.parse(await E("(()=>{const e=doc.extents(true);const w=[e[0]+(e[2]-e[0])*.2,e[1]+(e[3]-e[1])*.2,e[0]+(e[2]-e[0])*.8,e[1]+(e[3]-e[1])*.8];const st=SD(w).ents.filter(x=>x.layer==='SIGNOFF');const xs=[],ys=[];st.forEach(x=>{if(x.t==='LINE'){xs.push(x.a[0],x.b[0]);ys.push(x.a[1],x.b[1])}else if(x.t==='TEXT'){xs.push(x.p[0]);ys.push(x.p[1])}else x.pts.forEach(p=>{xs.push(p[0]);ys.push(p[1])})});const r=CAD.plotAuto(SD(w),{scale:0,mmPerUnit:1000,paper:'A3',window:w});return JSON.stringify({inx:Math.min(...xs)>=w[0]-1e-6&&Math.max(...xs)<=w[2]+1e-6,iny:Math.min(...ys)>=w[1]-1e-6&&Math.max(...ys)<=w[3]+1e-6,pl:r.polylines})})()"));
 const ptxt = await E("CAD.plotAuto(SD(),{scale:0,mmPerUnit:1000,paper:'A3'}).pdf.indexOf('Civil engineer')"); ok(P("PDF stamp text (profession) is inside the PDF stream"), ptxt > 0);
 ok(P("window plot: the stamp is placed inside the plot window"), wn.inx && wn.iny && wn.pl > 0);
 await E("doc.ents=window.__keep;1");
 // 8 more than 7 entries keeps oldest and newest
 await E("(()=>{const b=[];for(let i=0;i<12;i++)b.push({n:'Test Engineer',p:'Civil engineer',g:[[[0,0],[100,100]]],ts:'2026-12-06 10:'+String(i).padStart(2,'0'),note:'n'+i});doc.sgTrail=b})()");
 const big = await E("CAD.toDXF(SD())"); ok(P("12 entries: stamp keeps the oldest and the newest, says how many are not shown"), /n0\b/.test(big) && /n11\b/.test(big) && !/\bn5\b/.test(big) && /oldest/.test(big) && /newest/.test(big) && /5 more/.test(big));
 // 9 PNG
 const pg = JSON.parse(await E("(()=>{const c=document.getElementById('cv');const s=sgStampCanvas(c);const g=s.getContext('2d');const d=g.getImageData(0,c.height,s.width,s.height-c.height).data;let dark=0;for(let i=0;i<d.length;i+=4)if(d[i]<100)dark++;return JSON.stringify({h0:c.height,h1:s.height,dark})})()"));
 ok(P("PNG export gets a footer with name and signature (height " + pg.h0 + " -> " + pg.h1 + ")"), pg.h1 > pg.h0 && pg.dark > 200);
 // 10 no profile: nothing stamped, nothing invented
 await E("localStorage.removeItem('osacad_sign');1"); ok(P("no profile: DXF is identical to the plain DXF and PNG is unchanged"), (await E("CAD.toDXF(SD())")) === (await E("CAD.toDXF(doc)")) && (await E("sgStampCanvas(document.getElementById('cv'))===document.getElementById('cv')")) === true);
 // 11 new drawing resets the trail
 await E("doc.sgTrail=[{n:'x',p:'',g:[[[0,0],[1,1]]],ts:'2026-01-01 00:00',note:''}];clearNew&&clearNew();1"); ok(P("clearNew resets the trail"), (await E("(doc.sgTrail||[]).length")) === 0);
 // 12 saved wizard values
 await E("APP.doc.ents.length=0;APP.doc.push();localStorage.removeItem('osacad_wiz');1");
 await startPick(); await tap(cvr.l + 100, cvr.t + 200); await sleep(700); const nDef = await cnt(), defBox = await E("JSON.stringify(SHEETS.find(x=>/FLOOR PLAN LEVEL 1/.test(x.title)).box)");
 await E("APP.doc.ents.length=0;APP.doc.push();localStorage.setItem('osacad_wiz',JSON.stringify(Object.assign(wizDefaults(),{area:300,aspect:1.5,floors:3,hmode:'m',huv:3.2,hlist:[3.2,3.2,3.2]})));1");
 await startPick(); await tap(cvr.l + 100, cvr.t + 200); await sleep(900); const nSav = await cnt(), savBox = await E("JSON.stringify(SHEETS.find(x=>/FLOOR PLAN LEVEL 1/.test(x.title)).box)");
 ok(P("generate uses the wizard's saved values (" + nDef + " vs " + nSav + " entities)"), nSav > 100 && (nSav !== nDef || savBox !== defBox));
 ok(P("with saved values the default villa plan reference is not applied"), (await E("(()=>{const r=demoParams();return !r.errs.length&&r.p.planRef!=='villa094f'})()")) === true);
 await E("localStorage.removeItem('osacad_wiz');1"); ok(P("no saved values: demoParams keeps the default villa reference"), (await E("(()=>{const r=demoParams();return !r.errs.length&&r.p.planRef==='villa094f'})()")) === true);
 await E("localStorage.setItem('osacad_wiz','{\"area\":\"abc\"}');APP.doc.ents.length=0;APP.doc.push();1"); await startPick(); await tap(cvr.l + 100, cvr.t + 200); await sleep(500);
 ok(P("saved values that fail validation: error shown, nothing drawn"), (await cnt()) === 0 && (await E("document.getElementById('msg').textContent.length")) > 5); await E("localStorage.removeItem('osacad_wiz');1");
 // 13 guide
 ok(P("guide mentions saved wizard values and the signature in ar, en and fr"), (await E("['en','ar','fr'].every(l=>I18N[l].guideTxt.length>0)")) === true && /saved/.test(await E("I18N.en.guideTxt")) && /sign/i.test(await E("I18N.en.guideTxt")) && /توقيع/.test(await E("I18N.ar.guideTxt")) && /signature/i.test(await E("I18N.fr.guideTxt")));
 // 14 first-open prompt (forced with the test flag; the real app shows it because the Android bridge exists)
 await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__NOSIGN=0;window.__SIGNPROMPT=1;" }); await E("localStorage.removeItem('osacad_sign');localStorage.setItem('osacad_profile','{\"asked\":1,\"role\":null}');1"); await send("Page.reload"); await sleep(4300);
 if (edition === "trial") { await E("(document.getElementById('trialnoteok')||{click(){}}).click()"); await sleep(2500); }
 ok(P("first open without a profile: full shows the profile form; RC54 trial does not (profile stays in the menu)"), (await el("sgp")) === (edition !== "trial"));
 if (edition !== "trial") { await E("document.getElementById('sg_later').click()"); await sleep(200); ok(P("Later closes it and remembers"), !(await el("sgp")) && JSON.parse(await E("localStorage.getItem('osacad_sign')")).asked === 1); }
 await send("Page.reload"); await sleep(4300); ok(P("second open does not ask again"), !(await el("sgp")));
 const er = await E("window.__err"); ok(P("no page errors " + (er || "")), !er);
 ch.kill(); }
(async () => { const w = process.argv[2]; if (!w || w === "full") await run("full", 21311); if (!w || w === "trial") { await sleep(500); await run("trial", 21312); } log.forEach(l => console.log(l)); })();
