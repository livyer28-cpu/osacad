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

 await send("Page.navigate", { url: URL }); await sleep(900); await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_sign',JSON.stringify({asked:1}))"); await send("Page.navigate", { url: URL }); await sleep(1000);
 if (edition === "trial") { await E("window.__trialNet&&window.__trialNet(Date.now())"); await sleep(700); await E("(document.getElementById('trialnoteok')||{click(){}}).click()"); }
 await E("__lz('engine');1");
 // undo / redo buttons and commands
 await E("doc.ents=[];doc.undoS=[];doc.redoS=[];doc.snap&&0;1");
 await E("doc.undoS.push(doc.snap());doc.add({t:'LINE',a:[0,0],b:[5,0],layer:'0'});draw();1");
 ok(P("one line drawn"), (await E("doc.ents.length")) === 1);
 ok(P("undo button is not lock-marked"), (await E("!(window.__LK&&window.__LK('undo'))")) === true);
 ok(P("redo button is not lock-marked"), (await E("!(window.__LK&&window.__LK('redo'))")) === true);
 await E("document.getElementById('b_undo').click();1"); await sleep(200);
 ok(P("top undo arrow undoes the line"), (await E("doc.ents.length")) === 0);
 await E("document.getElementById('b_redo').click();1"); await sleep(200);
 ok(P("top redo arrow brings it back"), (await E("doc.ents.length")) === 1);
 await E("(()=>{const i=document.getElementById('cmd');i.value='U';document.getElementById('run').click()})()"); await sleep(200);
 ok(P("command U undoes"), (await E("doc.ents.length")) === 0);
 await E("(()=>{const i=document.getElementById('cmd');i.value='REDO';document.getElementById('run').click()})()"); await sleep(200);
 ok(P("command REDO redoes"), (await E("doc.ents.length")) === 1);

 // stamp: signature never overlaps text
 await E("localStorage.setItem('osacad_sign',JSON.stringify({asked:1,name:'Eng Test',prof:'Civil engineer',sig:[[[0,0],[100,300],[200,0],[300,300],[400,50]]]}));1");
 await E("doc.ents=[{id:1,t:'LINE',layer:'0',a:[0,0],b:[20,0]},{id:2,t:'LINE',layer:'0',a:[20,0],b:[20,12]}];doc.nid=9;doc.sgTrail=[0,1,2].map(i=>({n:'Eng Test',p:'Civil engineer',ts:'2026-01-0'+(i+1)+' 10:00',note:'n'+i,g:[[[0,0],[100,300],[200,0],[300,300]]]}));1");
 const ov = await E("(()=>{const v=SD();const st=v.ents.filter(e=>e.layer==='SIGNOFF');const T=st.filter(e=>e.t==='TEXT'),Pl=st.filter(e=>e.t==='PLINE');let bad=0;Pl.forEach(pl=>{const ys=pl.pts.map(q=>q[1]),y0=Math.min(...ys),y1=Math.max(...ys);T.forEach(t=>{if(t.p[1]+t.h>y0&&t.p[1]<y1)bad++})});return JSON.stringify({pl:Pl.length,txt:T.length,bad})})()");
 const ovj = JSON.parse(ov);
 ok(P("stamp has signature polylines (prepared-by + 3 trail)"), ovj.pl >= 4);
 ok(P("no signature polyline overlaps any stamp text"), ovj.bad === 0);

 // CSP, viewport, aria
 const meta = await E("(document.querySelector('meta[http-equiv=\"Content-Security-Policy\"]')||{}).content||''");
 ok(P("CSP meta present with default-src none, object-src none, form-action none"), /default-src 'none'/.test(meta) && /object-src 'none'/.test(meta) && /form-action 'none'/.test(meta));
 /* RC72i: the stop switch and its KS_CFG object were removed from the build on the owner's instruction, so the
   check now proves the object is gone instead of proving its url is empty. Nothing else in this check changed. */
 /* RC72p: the page itself must reach the licence service (the Android request interception alone did not fix the
   activation connection), so connect-src now names exactly the two licence origins and nothing else. The security
   meaning is kept and made narrower: no other remote origin anywhere in the policy, the two licence origins appear
   only in connect-src, and the remote stop switch is still gone. */
const LIC_ORIGINS = ["https://osacad-licence.19lmiw.workers.dev", "https://mgkjynftnixgozjgxdzg.supabase.co"];
 const directives = meta.split(";").map(d => d.trim()).filter(Boolean);
 const connectSrc = (directives.find(d => /^connect-src\b/.test(d)) || "");
 const otherDirs = directives.filter(d => !/^connect-src\b/.test(d)).join(";");
 const remoteAnywhere = (meta.match(/https?:\/\/[^\s;]+/g) || []);
 ok(P("CSP carries no remote origin except the two licence hosts, and the stop switch is gone from this build"),
   /^connect-src data: blob:/.test(connectSrc) && LIC_ORIGINS.every(o => connectSrc.split(/\s+/).includes(o)) &&
   !/https?:/.test(otherDirs) && remoteAnywhere.every(o => LIC_ORIGINS.includes(o)) &&
   (await E("typeof KS_CFG")) === "undefined",
   JSON.stringify({ connectSrc: connectSrc, remoteAnywhere: remoteAnywhere }));
 ok(P("CSP allows the DWG engine (wasm-unsafe-eval, unsafe-eval for its glue) and blob:"), /wasm-unsafe-eval/.test(meta) && /blob:/.test(meta));
 const blocked = await E("(async()=>{let v=0;document.addEventListener('securitypolicyviolation',()=>v++);let err='';try{await fetch('https://example.com/x',{mode:'no-cors'})}catch(e){err=String(e)}await new Promise(r=>setTimeout(r,200));return JSON.stringify({v,err:!!err})})()");
 ok(P("a network fetch from the page is blocked by CSP"), JSON.parse(blocked).v >= 1 && JSON.parse(blocked).err === true);
 const vp = await E("(document.querySelector('meta[name=viewport]')||{}).content||''");
 ok(P("viewport allows pinch zoom (no user-scalable=no, no maximum-scale)"), !/user-scalable\s*=\s*no|maximum-scale/.test(vp));
 ok(P("canvas keeps its own gestures (touch-action none)"), (await E("getComputedStyle(document.getElementById('cv')).touchAction")) === "none" || (await E("getComputedStyle(document.body).touchAction")) === "none");
 await E("openWizard();1"); await sleep(700); await E("window.__ariaFix()");
 const un1 = await E("JSON.stringify([...document.querySelectorAll('#wiz input,#wiz select,#wiz textarea')].filter(e=>e.type!=='hidden'&&!e.getAttribute('aria-label')).map(e=>e.id||e.tagName).slice(0,8))");
 ok(P("wizard: every input/select/textarea has an aria-label " + un1), un1 === "[]");
 await E("document.getElementById('wiz').remove();openLisp();1"); await sleep(500); await E("window.__ariaFix()");
 const un2 = await E("JSON.stringify([...document.querySelectorAll('#lispp input,#lispp select,#lispp textarea,#cmd')].filter(e=>!e.getAttribute('aria-label')).map(e=>e.id||e.tagName).slice(0,8))");
 ok(P("LISP panel and command line inputs have an aria-label " + un2), un2 === "[]");
 await E("document.getElementById('lispp')&&document.getElementById('lispp').remove();1");

 // survey entry: visible, not lock-marked, one tap, role unchanged
 const eds = edition === "trial" ? [null] : [null, "simple", "trades", "eng"];
 for (const ed of eds) {
  if (ed) { await E("localStorage.setItem('osacad_edition_user','" + ed + "');1"); await send("Page.navigate", { url: URL }); await sleep(1000); }
  const tag = P("edition " + (ed || "default") + ": ");
  ok(tag + "survey is not lock-marked", (await E("!(window.__LK&&window.__LK('survey'))")) === true);
  await E("(()=>{const dk=document.querySelector('button.dk[data-dk=measure]');if(dk)dk.click()})()"); await sleep(400);
  const inTray = await E("[...document.querySelectorAll('button')].some(b=>b.dataset.id==='survey'&&b.offsetParent!==null&&!b.classList.contains('lk'))");
  ok(tag + "survey button is in the Measure tray, visible, no lock mark", inTray === true);
  await E("(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.dataset.id==='survey');if(b)b.click()})()"); await sleep(500);
  ok(tag + "one tap opens the survey menu with 10 screens", (await E("document.querySelectorAll('#wiz button[id^=t_]').length")) === 10);
  await E("document.getElementById('wiz')&&document.getElementById('wiz').remove();1");
 }
 if (edition === "full") ok(P("survey entry does not change the saved role"), (await E("JSON.parse(localStorage.getItem('osacad_profile')||'{}').role||null")) === null);
 await E("localStorage.removeItem('osacad_edition_user');1"); await send("Page.navigate", { url: URL }); await sleep(1000);
 if (edition === "trial") { await E("window.__trialNet&&window.__trialNet(Date.now())"); await sleep(700); await E("(document.getElementById('trialnoteok')||{click(){}}).click()"); }
 await E("window.__ariaFix&&1;1");
 // surveyor
 await E("uiAct('profile');1"); await sleep(500);
 const roles = await E("JSON.stringify([...document.querySelectorAll('#wiz button[id^=role_]')].map(b=>b.id))");
 if (edition === "trial") {
  ok(P("profile entry opens a picker with the surveyor role"), /role_surveyor/.test(roles));
  ok(P("trial picker shows only the surveyor role (other roles stay locked)"), JSON.parse(roles).filter(x => x !== "role_later").join() === "role_surveyor");
 } else ok(P("full: all 7 roles still listed"), JSON.parse(roles).filter(x => x !== "role_later").length === 7);
 await E("document.getElementById('role_surveyor')&&document.getElementById('role_surveyor').click();1"); await sleep(300);
 const items = await E("JSON.stringify([...document.querySelectorAll('#wiz button[id^=t_]')].map(b=>b.id))");
 ok(P("surveyor menu has the 10 survey screens"), JSON.parse(items).length === 10);
 await E("document.getElementById('t_points').click();1"); await sleep(300);
 ok(P("points screen opens"), (await E("!!document.getElementById('f_points_text')")) === true);
 await E("(()=>{const i=document.getElementById('f_points_text');i.value='ID,E,N\\nP1,0,0\\nP2,3,4\\n';i.dispatchEvent(new Event('input'))})()");
 await E("(()=>{const b=[...document.querySelectorAll('#wiz button')].find(x=>x.id.startsWith('a_points_'));b&&b.click()})()"); await sleep(200);
 await E("[...document.querySelectorAll('#wiz button')].pop().click();1"); await sleep(300);
 ok(P("back from a survey screen returns to the surveyor menu, not the project menu"), (await E("!!document.getElementById('t_between')&&!document.getElementById('t_pjcode')")) === true);
 await E("document.getElementById('t_between').click();1"); await sleep(300);
 await E("(()=>{const s=(i,v)=>{const e=document.getElementById(i);e.value=v;e.dispatchEvent(new Event('input'))};s('f_between_a','P1');s('f_between_b','P2')})()");
 await E("document.getElementById('a_between_calc').click();1"); await sleep(300);
 const o = await E("document.getElementById('tout').textContent");
 ok(P("between P1 and P2 gives 5 (3-4-5)"), /\b5(\.0+)?\b/.test(o));
 await E("document.getElementById('wiz')&&document.getElementById('wiz').remove();1");
 // trial project menu still the civil project screens
 if (edition === "trial") { await E("uiAct('trade');1"); await sleep(400); ok(P("project menu still the project inputs"), (await E("!!document.getElementById('t_pjcode')")) === true); ok(P("trial still blocks drawing tools"), (await E("(()=>{setTool('LINE');return tool})()")) !== "LINE"); }
 ch.kill();
}
(async () => { const w = process.argv[2]; if (!w || w === "full") await run("full", 21331); if (!w || w === "trial") { await sleep(500); await run("trial", 21332); } log.forEach(l => console.log(l)); console.log("failures=" + FAILS); })();
