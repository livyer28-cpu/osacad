/* RC41: one free dimension tool (DIMFREE) - tap point 1, tap point 2, tap where the dimension
   line goes; orientation follows the placement (pull perpendicular to a slanted line = aligned,
   above/below = horizontal, left/right = vertical) and the result is pinned on the drawing.
   It is the FIRST entry in the Measure dock menu, then DIST (quick measure, pins nothing),
   then radius, diameter, area, volume. Old commands (DIM, DIMLIN, DI) keep working. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_r41_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21195", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21195/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (m2, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m2, params: p })) });
 const ev = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 const tap = async (x, y) => { await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] }); await sleep(40); await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(200) };
 await ev("document.getElementById('dock').style.pointerEvents='none';1");
 const tapW = async (wx, wy) => { const s = JSON.parse(await ev("(()=>{const rc=document.getElementById('cv').getBoundingClientRect();const p=W2S([" + wx + "," + wy + "]);return JSON.stringify([rc.left+p[0],rc.top+p[1]])})()")); await tap(s[0], s[1]) };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2.625, mobile: true });
 const boot = async () => { await send("Page.navigate", { url: URL }); await sleep(900) };
 await boot(); await ev("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await boot(); await ev('setLang("en")'); await boot();
 await ev("window.__err=null;window.addEventListener('error',e2=>{window.__err=String(e2.message)});1");

 // menu order: free dimension first, then distance, radius, diameter, area, volume
 const order = await ev("DOCK_BASE.find(g=>g[0]==='measure')[2].slice(0,6).join(',')");
 ok("measure menu: DIMFREE,DIST,MEASRAD,MEASDIA,AREAPTS,VOL first (one Area tool, RC72e)", order === "DIMFREE,DIST,MEASRAD,MEASDIA,AREAPTS,VOL");
 ok("DIMLIN no longer a separate measure-menu entry", (await ev("DOCK_BASE.find(g=>g[0]==='measure')[2].includes('DIMLIN')")) === false);

 const prep = async () => { await ev("document.getElementById('dock').style.display='none';APP.doc.ents.length=0;APP.doc.push();APP.setTool('DIMFREE');view={s:8,ox:100,oy:400,init:1};snapOn=false;draw();1"); await sleep(150) };
 const dimText = async s2 => ev("APP.doc.ents.some(e=>e.t==='TEXT'&&e.layer==='DIM'&&e.s==='" + s2 + "')");

 // horizontal: two points on a horizontal line, pull up
 await prep(); await tapW(0, 0); await tapW(10, 0); await tapW(5, 3);
 ok("DIMFREE horizontal pins value 10", (await dimText("10")) === true);
 ok("DIMFREE horizontal lands on layer DIM", (await ev("APP.doc.ents.some(e=>e.t==='LINE'&&e.layer==='DIM')")) === true);

 // vertical: two points on a vertical line, pull right
 await prep(); await tapW(20, 0); await tapW(20, 8); await tapW(24, 4);
 ok("DIMFREE vertical pins value 8", (await dimText("8")) === true);

 // slanted, pull perpendicular: aligned dimension with the true length
 await prep(); await tapW(30, 0); await tapW(36, 8); await tapW(30.6, 5.8);
 ok("DIMFREE slanted + perpendicular pull pins aligned 10", (await dimText("10")) === true);

 // slanted, pull along an axis: projected linear dimension
 await prep(); await tapW(30, 0); await tapW(36, 8); await tapW(33, 10);
 ok("DIMFREE slanted + vertical pull pins projected 6", (await dimText("6")) === true);

 // DIST pins nothing on the drawing
 await ev("APP.doc.ents.length=0;APP.doc.push();APP.setTool('DIST');draw();1"); await sleep(150);
 await tapW(0, 0); await tapW(3, 4);
 ok("DIST result said (5)", /5(\.\d+)?/.test(await ev("document.getElementById('msg').textContent")));
 ok("DIST pins nothing", (await ev("APP.doc.ents.length")) === 0);

 // old commands keep working
 await ev("APP.doc.ents.length=0;APP.doc.push();1");
 await ev("APP.doc.cmd('DIMLIN 50,0 60,0 2 H');1");
 ok("DIMLIN command still works", (await dimText("10")) === true);
 await ev("APP.doc.ents.length=0;APP.doc.push();1");
 await ev("APP.doc.cmd('DIM 60,0 66,8 2');1");
 ok("DIM command still works", (await dimText("10")) === true);
 await ev("document.getElementById('cmd').value='DI';document.getElementById('run').click();1"); await sleep(150);
 ok("DI alias still launches DIST", (await ev("APP.tool")) === "DIST");
 await ev("document.getElementById('cmd').value='DIMFREE';document.getElementById('run').click();1"); await sleep(150);
 ok("typing DIMFREE launches the tool", (await ev("APP.tool")) === "DIMFREE");
 // RC42 device fix: pick feedback exactly like DIST - after point 2 the yellow
 // dashed preview (measLine) shows P1/P2 and the dimension text; it clears on placement
 await prep(); await tapW(0, 0);
 ok("DIMFREE after point 1: no preview yet (like DIST)", (await ev("measLine===null")) === true);
 await tapW(10, 0);
 ok("DIMFREE after point 2: DIST-style preview on", (await ev("!!measLine&&measLine.length===2&&measLine[0][0]===0&&measLine[1][0]===10")) === true);
 await tapW(5, 3);
 ok("DIMFREE after placement: preview cleared", (await ev("measLine===null")) === true);
 ok("DIMFREE still pins the value 10 after the feedback change", (await dimText("10")) === true);
 log.push("page-error: " + await ev("window.__err"));
 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})().catch(e => { console.error(e); process.exit(1) });
