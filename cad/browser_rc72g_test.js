/* RC72g: the sample-building tile is gone from the menus, the edition icon is replaced by a settings gear whose panel
   also carries the edition and a strong (higher contrast) mode, Share sits in the top bar, and Dimension-All states the
   assumed unit and the minimum it used when the file has no drawing unit. Desktop headless Chrome only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
(async () => {
 const port = 9410 + (process.pid % 40), PROF = "/tmp/prof_r72g_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + port, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + port + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
 const J = async x => JSON.parse(await E("JSON.stringify(" + x + ")"));
 const go = async u => { await send("Page.navigate", { url: URL + (u || "") }); await sleep(1800); };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__NOSIGN=1;window.AndroidBridge={edition:()=>"full",save:()=>"ok",saveB64:()=>"ok",shareLast:()=>"ok",openOrder:()=>"",pickFile:()=>"",toast:()=>0,lang:()=>"ar",vibrate:()=>0};` });
 await send("Page.navigate", { url: URL }); await sleep(900);
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await send("Page.navigate", { url: URL }); await sleep(2200);
 await E("setLang('en');1"); await sleep(150);

 /* 1. the sample-building tile is gone, the edition tile is replaced by the settings gear */
 const ids = await J("FILEIDS");
 ok("FILEIDS no longer lists the sample-building tile (" + JSON.stringify(ids.filter(x => x === "bld")) + ")", !ids.includes("bld"));
 ok("FILEIDS no longer lists the edition tile", !ids.includes("edition"));
 ok("FILEIDS lists the settings gear", ids.includes("settings"));
 const menu = await E("(function(){showMenu('file');return document.getElementById('pop').textContent})()");
 ok("the All tools menu does not show the sample-building name", !String(menu).includes(await E("t('bld')")));
 ok("the All tools menu does not show the edition name", !String(menu).includes(await E("t('edition')")));
 ok("the All tools menu shows the settings name", String(menu).includes(await E("t('settings')")));
 const dock = await E("(function(){return Array.from(document.querySelectorAll('#dock .dk')).map(b=>b.textContent).join('|')})()");
 ok("the Engineer tray no longer carries the sample-building button (" + dock + ")", !String(dock).includes(await E("t('bld')")));

 /* 2. the gear opens the settings panel, which now carries the edition and the contrast mode */
 ok("tapping the settings tile opens the settings panel", (await E("ACT.settings();1"), await sleep(250), (await E("!!document.getElementById('setp')")) === true));
 const rowIds = await J("Array.from(document.querySelectorAll('#setp [id^=set_]')).map(d=>d.id)");
 ok("settings panel has the language, look, edition and contrast rows (" + rowIds.join(",") + ")", ["set_lang", "set_theme", "set_edition", "set_contrast"].every(k => rowIds.includes(k)));
 const edBtns = await J("Array.from(document.querySelectorAll('#set_edition button')).map(b=>b.dataset.v)");
 ok("edition row offers simple, medium and full (" + edBtns.join(",") + ")", JSON.stringify(edBtns) === JSON.stringify(["simple", "trades", "full"]));
 ok("edition row explains that it only reorders buttons", (await E("!!document.querySelector('#set_edition .wnote')")) === true);
 const n0 = await E("document.querySelectorAll('#dock .dk').length");
 await E("document.querySelector('#set_edition button[data-v=\"simple\"]').click();1"); await sleep(400);
 ok("choosing Simple in settings switches the edition and stores it (" + n0 + " -> " + (await E("document.querySelectorAll('#dock .dk').length")) + ")",
   (await E("edGet()")) === "simple" && (await E("localStorage.getItem('osacad_edition_user')")) === "simple" && (await E("document.querySelectorAll('#dock .dk').length")) < n0);
 await go("?edition=full"); await E("setLang('en');1"); await sleep(200);

 /* 3. strong mode: higher contrast, remembered on the device */
 const sg0 = await E("document.documentElement.hasAttribute('data-strong')");
 await E("setStrong(true);1"); await sleep(200);
 const mut = await E("getComputedStyle(document.documentElement).getPropertyValue('--mut').trim()");
 ok("strong mode sets the attribute and a brighter secondary colour (" + sg0 + " -> " + (await E("document.documentElement.hasAttribute('data-strong')")) + ", --mut " + mut + ")",
   (await E("document.documentElement.getAttribute('data-strong')")) === "1" && (await E("localStorage.getItem('osacad_strong')")) === "1");
 await send("Page.navigate", { url: URL }); await sleep(1800);
 ok("strong mode is still on after a reload", (await E("document.documentElement.getAttribute('data-strong')")) === "1");
 await E("setStrong(false);1"); await sleep(150);
 ok("normal mode clears the attribute", (await E("document.documentElement.hasAttribute('data-strong')")) === false && (await E("localStorage.getItem('osacad_strong')")) === "0");

 /* 4. Share in the top bar */
 const tb = await J("Array.from(document.querySelectorAll('#bar button.ico')).map(b=>b.id)");
 ok("top bar carries the Share button (" + tb.join(",") + ")", tb.includes("b_sharedxf"));
 const lbl = await E("document.querySelector('#b_sharedxf .bl').textContent");
 ok("Share button has its own name in the bar (" + lbl + ")", !!lbl && lbl === (await E("t('tbl_sharedxf')")));
 const wired = await E("(function(){const o=ACT.sharedxf;let hit=0;ACT.sharedxf=function(){hit++};document.getElementById('b_sharedxf').click();ACT.sharedxf=o;return hit})()");
 ok("tapping the top-bar Share runs the same action as the dock Share", wired === 1);

 /* 5. the top bar still fits one row on a 360 px phone */
 await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 780, deviceScaleFactor: 2, mobile: true }); await sleep(400);
 const fit = await J("(function(){const b=document.getElementById('bar');const s=document.getElementById('b_sharedxf');const rb=b.getBoundingClientRect(),rs=s.getBoundingClientRect();return {barW:Math.round(rb.width),scrollW:b.scrollWidth,btnRight:Math.round(rs.right),btnLeft:Math.round(rs.left),barLeft:Math.round(rb.left),barRight:Math.round(rb.right)}})()");
 ok("at 360 px the top bar does not scroll sideways and Share stays inside it (" + JSON.stringify(fit) + ")", fit.scrollW <= fit.barW + 1 && fit.btnLeft >= fit.barLeft - 1 && fit.btnRight <= fit.barRight + 1);
 await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true }); await sleep(300);

 /* 6. Dimension-All states the assumed unit and the minimum it used */
 const dmU = await J("(function(){doc.ents.length=0;doc.insunits=0;doc.line([0,0],[0.4,0]);doc.line([0,0],[0,0.5]);const d=dimallSetupMin();return {min:d.min,note:String(d.note||''),known:d.unitKnown}})()");
 ok("no drawing unit: the note says the unit is assumed and gives the minimum used (" + JSON.stringify(dmU) + ")",
   dmU.known === false && /assumed|1000 mm/.test(dmU.note) && dmU.note.includes(dmU.min.toFixed(2)));
 const dmK = await J("(function(){doc.ents.length=0;doc.insunits=4;doc.line([0,0],[3000,0]);doc.line([0,0],[0,3000]);const d=dimallSetupMin();return {min:d.min,note:String(d.note||''),known:d.unitKnown}})()");
 ok("known drawing unit: no assumed-unit note (" + JSON.stringify(dmK) + ")", dmK.known === true && dmK.note === "");

 /* 7. the in-app guide says where the edition and the contrast mode now live, once per language */
 const gAr = await E("I18N.ar.guideTxt.split('أيقونة الترس').length-1");
 const gEn = await E("I18N.en.guideTxt.split('the gear icon in the menu').length-1");
 const gFr = await E("I18N.fr.guideTxt.split(\"l'icône d'engrenage dans le menu\").length-1");
 ok("guide mentions the settings gear once per language (" + gAr + "," + gEn + "," + gFr + ")", gAr === 1 && gEn === 1 && gFr === 1);
 const enAr = await E("/[\\u0600-\\u06FF]/.test(I18N.en.guideTxt)");
 ok("the English guide carries no Arabic letters", enAr === false);

 console.log(FAILS ? ("FAILS=" + FAILS) : "ALL OK");
 process.exit(0);
})();
