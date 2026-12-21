// RC99: the take-off panel speaks Arabic on an Arabic screen, and the status bar no longer forces a
// monospace-only font stack on Arabic words (it split "مسافة" and "نهاية" into two pieces on screen).
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const PORT = 21160, PROF = "/tmp/prof_tkar__" + process.pid + Date.now(), PAGE = process.env.CAD_PAGE || (__dirname + "/cad.html"), URL = "file://" + PAGE;
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 200); return r.result.value };
 const log0 = []; const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable");
 await send("Emulation.setDeviceMetricsOverride", { width: 414, height: 736, deviceScaleFactor: 2, mobile: true });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'civil'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('osacad_sign',JSON.stringify({asked:1}));localStorage.removeItem('bldgen_cad');window.confirm=()=>true;window.__NOSIGN=1;" });
 await send("Page.navigate", { url: URL + "?test=1" }); await sleep(2600);
 log0.push("page: " + PAGE);
 ok("page booted in Arabic", (await E("LANG")) === "ar");

 // the two strings the shorts showed: both were correct in the source
 ok("DIST hint is intact in the source", (await E("I18N.ar.hint_DIST")) === "مسافة: المس نقطتين");
 ok("snap label for an end point is intact", (await E("I18N.ar.snap_end")) === "نهاية" && (await E("I18N.ar.st_snap")) === "التقاط");
 // the status bar must not hand Arabic to a monospace-only stack (that split the words on screen)
 const ff = await E("getComputedStyle(document.getElementById('stat')).fontFamily");
 ok("status bar font stack can shape Arabic: " + ff, !/^monospace/i.test(ff) && /system-ui/i.test(ff));
 const st = JSON.parse(await E("(()=>{const s=document.getElementById('stat'),c=getComputedStyle(s);return JSON.stringify({fs:parseFloat(c.fontSize),nowrap:c.whiteSpace,h:s.clientHeight})})()"));
 ok("status bar still compact (11px, single line): " + JSON.stringify(st), st.fs <= 11.5 && st.nowrap === "nowrap" && st.h <= 16);

 // a drawing with a slab and beams, on two layers
 await E("clearNew();1");
 await E("doc.layer('A-SLAB','#5cc8ff');doc.layer('A-BEAM','#ffcc55');doc.cur='A-SLAB';doc.pline([[0,0],[6,0],[6,5],[0,5]],true);doc.cur='A-BEAM';doc.line([0,1.7],[6,1.7]);doc.line([0,3.3],[6,3.3]);Object.keys(doc.layers).forEach(k=>{if(!doc.ents.some(e=>e.layer===k))delete doc.layers[k]});1");
 // the real menu route
 await E("document.querySelector('#dock [data-dk=measure]').click();1"); await sleep(250);
 await E("document.querySelector('#tray [data-id=takeoff]').click();1"); await sleep(400);
 ok("the take-off panel opens from the measure group", (await E("!!document.getElementById('tkp')")) === true);
 await E("(()=>{const u=document.getElementById('tk_unit');u.value='m';u.dispatchEvent(new Event('input'));return 1})()"); await sleep(500);
 ok("two layer rows: " + (await E("[...document.querySelectorAll('#tk_list > div')].map(d=>d.dataset.key).join('|')")), (await E("document.querySelectorAll('#tk_list > div').length")) === 2);
 await E("(()=>{const s=document.getElementById('tk_cls_0');s.value='concrete';s.dispatchEvent(new Event('change'));return 1})()"); await sleep(200);
 await E("(()=>{const i=document.getElementById('tk_thk_0');i.value='200';i.dispatchEvent(new Event('input'));return 1})()"); await sleep(200);
 await E("(()=>{const s=document.getElementById('tk_cls_1');s.value='formwork';s.dispatchEvent(new Event('change'));return 1})()"); await sleep(200);
 await E("(()=>{const i=document.getElementById('tk_h_1');i.value='600';i.dispatchEvent(new Event('input'));return 1})()"); await sleep(300);
 const r0 = await E("document.getElementById('tk_res_0').textContent"), r1 = await E("document.getElementById('tk_res_1').textContent");
 /* corrected 2026-12-15 (Fakhri's rule: no Latin in an Arabic screen): the units read م / م² / م³, not m / m2 / m3 */
 ok("slab row reads Arabic: " + r0, /المساحة/.test(r0) && /حجم الخرسانة/.test(r0) && /30/.test(r0) && /6[\s\u00A0]م³/.test(r0) && !/\bm3\b/.test(r0));
 ok("beam row reads Arabic: " + r1, /طول الخطوط/.test(r1) && /مساحة الشدة/.test(r1) && /12[\s\u00A0]م/.test(r1) && /7\.2[\s\u00A0]م²/.test(r1) && !/\bm2\b/.test(r1));
 ok("no English label is left in the results", !/Area \(closed|Concrete volume|Length of lines|Formwork area/.test(r0 + r1));
 /* corrected 2026-12-15 (Fakhri's text review): «تمام» was colloquial; the Arabic screen now says «مقبول» and the
   review mark says «تحتاج مراجعة». The check itself (both rows accepted, none under review) is unchanged. */
 ok("both rows are marked done, not under review", (await E("document.getElementById('tk_bd_0').textContent")) === "مقبول" && (await E("document.getElementById('tk_bd_1').textContent")) === "مقبول");
 // a blocked row must explain itself in Arabic too
 await E("(()=>{const s=document.getElementById('tk_cls_1');s.value='rebar';s.dispatchEvent(new Event('change'));return 1})()"); await sleep(300);
 const rb = await E("document.getElementById('tk_res_1').textContent");
 ok("blocked reasons are Arabic: " + rb, /ناقص:/.test(rb) && /قطر السيخ/.test(rb) && /عدد الأسياخ/.test(rb) && !/bar diameter|number of bars|missing:/.test(rb));
 // the weight label carries the divisor the user typed
 await E("(()=>{const d=document.getElementById('tk_d_1');d.value='16';d.dispatchEvent(new Event('input'));const n=document.getElementById('tk_n_1');n.value='4';n.dispatchEvent(new Event('input'));return 1})()"); await sleep(300);
 const kg = await E("document.getElementById('tk_res_1').textContent");
 ok("rebar weight label is Arabic and keeps the divisor: " + kg, /الوزن = d² ÷ 162 × الطول/.test(kg) && !/Weight =/.test(kg));
 // English screen keeps the core's English
 await E("setLang('en');uiAct('takeoff');1"); await sleep(300);
 await E("(()=>{const u=document.getElementById('tk_unit');u.value='m';u.dispatchEvent(new Event('input'));return 1})()"); await sleep(500);
 await E("(()=>{const s=document.getElementById('tk_cls_0');s.value='concrete';s.dispatchEvent(new Event('change'));return 1})()"); await sleep(200);
 await E("(()=>{const i=document.getElementById('tk_thk_0');i.value='200';i.dispatchEvent(new Event('input'));return 1})()"); await sleep(300);
 const en = await E("document.getElementById('tk_res_0').textContent");
 /* 0.31.275: the area label now names the deduction, so the English screen shows the core string with "net of holes" */
  ok("English screen still gets the core's English: " + en, /Area \(closed polylines net of holes \+ circles \+ full ellipses\)/.test(en) && /Concrete volume = area x thickness/.test(en) && !/المساحة/.test(en));
 ok("no page errors", (await E("String(window.__err||'')")) === "");
 console.log(log0[0]); console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
