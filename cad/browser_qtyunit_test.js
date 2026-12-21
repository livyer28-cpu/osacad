// 0.31.193 (Fakhri): the drawing-unit field of «جدول الكميات» and the shared unit table accept the Arabic names
// (م / سم / مم) and turn them into the Latin codes in one place (FORMWORK.normUnit), while the engine, the CSV and
// the PDF stay Latin. An empty or unknown unit is refused with a clear Arabic sentence, never assumed.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const PORT = 21190, PROF = "/tmp/prof_qtu__" + process.pid, PAGE = process.env.CAD_PAGE || (__dirname + "/cad.html"), URL = "file://" + PAGE;
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || ""); return r.result.value; };
  let f = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) f++; };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 1, mobile: true });
  const go = async () => { await send("Page.navigate", { url: URL }); await sleep(1200); };
  await go(); await E("localStorage.clear();localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'civil'}));1");
  await go(); await E('setLang("ar")'); await sleep(600);
  await E("(()=>{const D=doc;D.ents.length=0;D.undoS=[];D.layers={0:{color:7},SLAB:{color:3}};D.cur='SLAB';D.add({t:'PLINE',pts:[[0,0],[5,0],[5,4],[0,4]],closed:true,layer:'SLAB'});return 1})()");

  ok("the shared unit table accepts م / سم / مم", await E("(function(){var F=FORMWORK;return F.unitFactor('م')===1&&F.unitFactor('سم')===0.01&&F.unitFactor('مم')===0.001})()"));
  ok("and still accepts the Latin codes", await E("(function(){var F=FORMWORK;return F.unitFactor('m')===1&&F.unitFactor('cm')===0.01&&F.unitFactor('mm')===0.001})()"));
  ok("an unknown or empty unit is refused, never assumed", await E("(function(){var F=FORMWORK;return F.unitFactor('xyz')===null&&F.unitFactor('')===null&&F.unitFactor(null)===null})()"));
  ok("one place does the conversion: the engine still sees a Latin code", await E("(function(){return FORMWORK.normUnit('سم')==='cm'&&FORMWORK.normUnit('مم')==='mm'&&FORMWORK.normUnit('م')==='m'})()"));

  await E("uiAct('qtytable');1"); await sleep(500);
  /* 0.31.244: the unit field became the shared three-button control in 0.31.215 (a hidden input plus three cards), so there
     is no placeholder to read any more. The check now reads what the screen actually shows: the three unit cards. */
  ok("the unit control shows the three Arabic units", (await E("JSON.stringify(['qt_u_m','qt_u_cm','qt_u_mm'].map(i=>{const b=document.getElementById(i);return b?b.textContent.trim():null}))")) === JSON.stringify(["م","سم","مم"]));
  await E("(()=>{const i=document.getElementById('qt_u');i.value='سم';i.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('qt_go')&&document.getElementById('qt_go').click();return 1})()");
  await sleep(400);
  const ar = await E("(document.getElementById('qt_out')||{}).textContent||''");
  ok("typing «سم» produces a table (" + ar.replace(/\s+/g, " ").slice(0, 60) + ")", /\d/.test(ar) && !/غير معروفة/.test(ar));
  /* 0.31.194 (Osama, 2026-12-16): the table used to print the Latin labels "L=" and "A=" inside an Arabic screen.
     The labels are dictionary keys now (qtL / qtA): Arabic words in Arabic, Latin letters in English and French. */
  ok("the Arabic table carries no Latin L= / A= (" + ar.replace(/\s+/g, " ").slice(0, 70) + ")", !/[LA]=/.test(ar) && /طول=/.test(ar) && /مساحة=/.test(ar));
  ok("English and French keep the Latin labels", (await E("(I18N.en.qtL==='L'&&I18N.en.qtA==='A'&&I18N.fr.qtL==='L'&&I18N.fr.qtA==='A')")) === true);
  /* 0.31.194 (Osama, 2026-12-16): the formwork screen's unit select printed the Latin codes m / cm / mm on an Arabic
     screen. The labels are Arabic now and the option values stay Latin, because the engine reads the value. */
  await E("uiAct('formwork');1"); await sleep(600);
  const fu = await E("(()=>{const s=document.getElementById('fwunit');if(!s)return 'NO';const row=s.parentNode?s.parentNode.querySelectorAll('button'):[];return [...row].map(b=>b.id+'='+b.textContent.trim()).join('|')})()");
  /* 0.31.244: the formwork screen uses the same three-button control now (it was a select), so the check reads the cards:
     the label is Arabic and the value behind it stays the Latin code the engine reads. */
  ok("the formwork unit control shows Arabic names and keeps Latin values (" + fu + ")", fu.indexOf("fwunit_m") >= 0 && fu.indexOf("fwunit_cm") >= 0 && fu.indexOf("fwunit_mm") >= 0 && fu.indexOf("م") > 0 && fu.indexOf("سم") > 0 && fu.indexOf("مم") > 0);
  /* the engine, the CSV and the PDF stay Latin: the table's own note names the units in Latin letters */
  const latin = await E("(function(){try{return JSON.stringify(CAD.qtyTable(doc,{unit:'cm',title:'x'}).notes||[])}catch(e){return 'EXC'+e.message}})()");
  ok("the engine and its notes keep Latin units (cm / m2), not Arabic", /Lengths in cm/.test(latin) && !/[\u0600-\u06FF]/.test(latin));
  await E("(()=>{const i=document.getElementById('qt_u');i.value='';i.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('qt_go')&&document.getElementById('qt_go').click();return 1})()");
  await sleep(300);
  const empty = await E("(document.getElementById('qt_out')||{}).textContent||''");
  ok("an empty unit is refused with a message (" + empty.slice(0, 40) + ")", empty.trim().length > 0 && !/\d/.test(empty) && !/غير معروفة/.test(empty));
  await E("(()=>{const i=document.getElementById('qt_u');i.value='xyz';i.dispatchEvent(new Event('input',{bubbles:true}));document.getElementById('qt_go')&&document.getElementById('qt_go').click();return 1})()");
  await sleep(300);
  const bad = await E("(document.getElementById('qt_out')||{}).textContent||''");
  ok("an unknown unit is refused in Arabic (" + bad.slice(0, 50) + ")", /وحدة غير معروفة/.test(bad) && !/[A-Za-z]{3,}/.test(bad.replace(/m|cm|mm/g, "")));
  ch.kill(); process.exit(f ? 1 : 0);
})();
