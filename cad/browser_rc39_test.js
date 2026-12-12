/* RC39: VOL table state (regions, heights, deductions) persists across a page reload, validated by
   polyline points (never by id alone), and measure tools (DIST/AREA/AREAPTS/MEASRAD/MEASDIA/MEASOBJ)
   get a share button that sends the canvas + result caption as measure.png. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_r39_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21191", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21191/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (m2, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m2, params: p })) });
 const ev = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 const tap = async (x, y) => { await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] }); await sleep(40); await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(200) };
 const tapW = async (wx, wy) => { const s = JSON.parse(await ev("(()=>{const rc=document.getElementById('cv').getBoundingClientRect();const p=W2S([" + wx + "," + wy + "]);return JSON.stringify([rc.left+p[0],rc.top+p[1]])})()")); await tap(s[0], s[1]) };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2.625, mobile: true });
 const boot = async () => { await send("Page.navigate", { url: URL }); await sleep(900) };
 await boot(); await ev("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await boot(); await ev('setLang("en")'); await boot();
 await ev("APP.doc.ents.length=0;APP.doc.insunits=6;APP.doc.push();1"); await ev("window.__err=null;window.addEventListener('error',e2=>{window.__err=String(e2.message)});1");

 // region 1 by touch, heights and deductions in the table
 await ev("APP.setTool('VOL');1"); await ev("view={s:20,ox:60,oy:460,init:1};draw();1"); await sleep(300);
 await tapW(0, 0); await tapW(10, 0); await tapW(10, 10); await tapW(0, 10); await tapW(0, 0);
 ok("region 1 committed", await ev("APP.doc.ents.some(e=>e.t==='PLINE'&&e.closed&&e.pts.length===4)"));
 await ev("document.getElementById('fab_table').click();1"); await sleep(300);
 await ev("(()=>{const q=document.querySelectorAll('#volt table tr')[1].querySelectorAll('input');q[0].value='2.5';q[0].dispatchEvent(new Event('input'));q[1].value='5';q[1].dispatchEvent(new Event('input'));})();1"); await sleep(150);
 ok("volume 100x2.5-5 = 245", (await ev("document.querySelectorAll('#volt table tr')[1].children[4].textContent")) === "245");
 ok("state saved to localStorage", (await ev("(()=>{const a=JSON.parse(localStorage.getItem('bldgen_vol:drawing.dxf')||'null');return !!(a&&a.regs&&a.regs.length===1&&a.h['1']==='2.5'&&a.d['1']==='5')})()")) === true);

 // reload the page: the drawing comes back from autosave, the VOL state must come back with it
 await boot(); await ev('setLang("en")'); await boot(); await sleep(400); await ev("window.__err=null;window.addEventListener('error',e2=>{window.__err=String(e2.message)});1");
 ok("drawing restored after reload", await ev("APP.doc.ents.some(e=>e.t==='PLINE'&&e.closed&&e.pts.length===4)"));
 await ev("APP.setTool('VOL');1"); await sleep(200);
 await ev("document.getElementById('fab_table').click();1"); await sleep(300);
 ok("table reopens with region 1 after reload", (await ev("document.querySelectorAll('#volt table tr').length")) >= 2);
 ok("height input restored to 2.5", (await ev("document.querySelectorAll('#volt table tr')[1].querySelectorAll('input')[0].value")) === "2.5");
 ok("deduction input restored to 5", (await ev("document.querySelectorAll('#volt table tr')[1].querySelectorAll('input')[1].value")) === "5");
 ok("volume still 245 after reload", (await ev("document.querySelectorAll('#volt table tr')[1].children[4].textContent")) === "245");
 ok("numbering continues at 2 after reload", await ev("volSeq>=1 && (()=>{pts=[[20,0],[30,0],[30,5],[20,5]];volCommit();return volRegs.some(r=>r.n===2)})()"));
 await ev("document.getElementById('volt_close').click();1");

 // a different drawing must not inherit the old regions (points do not match)
 await ev("APP.doc.ents.length=0;APP.doc.push();APP.doc.pline([[500,500],[510,500],[510,510],[500,510]],true);1"); await sleep(200);
 await ev("volLoadedFor='';volTable();1"); await sleep(300);
 ok("different drawing: old region not attached", (await ev("document.querySelectorAll('#volt table tr').length")) === 2 && (await ev("document.querySelectorAll('#volt table tr')[1].children[0].textContent")) !== "1" || (await ev("document.querySelectorAll('#volt table tr').length")) === 1);
 ok("different drawing: empty state message or fresh table", (await ev("document.getElementById('volt').textContent")).includes("No regions") || (await ev("document.querySelectorAll('#volt table tr').length")) === 2);
 await ev("document.getElementById('volt_close').click();1");

 // per-file keys: another file name must not see this file's regions; the legacy shared key migrates once
 await ev("APP.doc.ents.length=0;APP.doc.push();APP.doc.pline([[50,50],[60,50],[60,60],[50,60]],true);1"); await sleep(150);
 await ev("localStorage.removeItem('bldgen_vol:drawing.dxf');localStorage.removeItem('bldgen_vol');volRegs=[];volH={};volD={};volSeq=0;volLoadedFor='';volAdopt(APP.doc.ents.find(e2=>e2.t==='PLINE'&&e2.closed));1");
 await ev("volH['1']='3';volSave();1");
 ok("per-file key written for drawing.dxf", (await ev("(()=>{const a=JSON.parse(localStorage.getItem('bldgen_vol:drawing.dxf')||'null');return !!(a&&a.regs&&a.regs.length===1&&a.h['1']==='3')})()")) === true);
 await ev("fname='other.dxf';volLoadedFor='';volLoad();1");
 ok("other file name sees no regions", (await ev("volRegs.length")) === 0);
 ok("drawing.dxf state untouched", (await ev("(()=>{const a=JSON.parse(localStorage.getItem('bldgen_vol:drawing.dxf')||'null');return !!(a&&a.regs&&a.regs.length===1&&a.h['1']==='3')})()")) === true);
 await ev("fname='drawing.dxf';volLoadedFor='';volLoad();1");
 ok("back on drawing.dxf: region and height restored", (await ev("volRegs.length===1&&volH['1']==='3'")) === true);
 await ev("(()=>{const a=localStorage.getItem('bldgen_vol:drawing.dxf');localStorage.setItem('bldgen_vol',a);localStorage.removeItem('bldgen_vol:drawing.dxf');volRegs=[];volH={};volD={};volSeq=0;volLoadedFor='';})();1");
 await ev("volLoad();1");
 ok("legacy shared key migrated and removed", (await ev("volRegs.length===1&&volH['1']==='3'&&localStorage.getItem('bldgen_vol')===null")) === true);
 await ev("volSave();1");
 ok("migrated state re-saved under the per-file key", (await ev("!!localStorage.getItem('bldgen_vol:drawing.dxf')")) === true);

 // measure share: DIST by touch, then the share button sends measure.png with the result caption
 await ev("APP.doc.ents.length=0;APP.doc.push();APP.doc.pline([[0,0],[3,4]],false);APP.setTool('DIST');view={s:40,ox:120,oy:400,init:1};draw();1"); await sleep(300);
 await ev("window.__ft=[];const ofill=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t2,x2,y2,m2){window.__ft.push(String(t2));return ofill.call(this,t2,x2,y2,m2)};1");
 await tapW(0, 0); await tapW(3, 4);
 const msg = await ev("document.getElementById('msg').textContent");
 ok("DIST result said (5)", /5(\.\d+)?/.test(msg));
 ok("fab_share exists for DIST", await ev("!!document.getElementById('fab_share')"));
 await ev("window.__sh=null;window.__NOSIGN=1;window.AndroidBridge={saveB64:(n2,b2)=>{window.__sh={n:n2,b:b2.length,png:b2.slice(0,16)};return 'saved to /x/'+n2},shareLast:n2=>{window.__shShare=n2;return 'share sheet requested'}};1");
 await ev("document.getElementById('fab_share').click();1"); await sleep(300);
 const sh = JSON.parse(await ev("JSON.stringify(window.__sh)"));
 ok("share saved measure.png through saveB64", sh && sh.n === "measure.png");
 ok("share payload is a real PNG", sh && sh.png.indexOf("iVBORw0KGgo") === 0);
 ok("share sheet requested for measure.png", (await ev("window.__shShare")) === "measure.png");
 const ft = JSON.parse(await ev("JSON.stringify(window.__ft)"));
 ok("share image caption carries the result text", ft.some(x => /5(\.\d+)?/.test(x) && x.length > 3));
 // share button on the other measure tools
 for (const tl of ["AREA", "AREAPTS", "MEASRAD", "MEASDIA", "MEASOBJ"]) {
   await ev("APP.setTool('" + tl + "');1"); await sleep(250);
   ok("fab_share exists for " + tl, await ev("!!document.getElementById('fab_share')"));
 }
 ok("no share button for a draw tool", await ev("APP.setTool('LINE');1").then(() => sleep(200)).then(() => ev("!document.getElementById('fab_share')")));
 log.push("page-error: " + await ev("window.__err"));
 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})().catch(e => { console.error(e); process.exit(1) });
