/* RC65: box select by drag (Osama wording by default, AutoCAD way by switch), select by layer, quick dimension text edit, Settings screen. Full and trial edition, desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r65_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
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
 await sleep(1500); await E("(document.getElementById('sgp')||{remove(){}}).remove();1");
 await E("APP.doc.ents.length=0;APP.doc.layers={'0':{color:7}};APP.doc.layer('A',3);APP.doc.layer('B',5);APP.doc.cur='0';APP.doc.add({t:'LINE',a:[1,1],b:[2,2],layer:'A'});APP.doc.add({t:'LINE',a:[3,1],b:[9,1],layer:'A'});APP.doc.add({t:'LINE',a:[30,30],b:[31,31],layer:'B'});APP.setTool('SELECT');view={s:20,ox:60,oy:300,init:1};snapOn=false;draw();1");
 const sref = () => E("(()=>{const rc=document.getElementById('cv').getBoundingClientRect();const f=(x,y)=>{const p=W2S([x,y]);return [rc.left+p[0],rc.top+p[1]]};return JSON.stringify({a:f(0,0),b:f(5,5),far:f(0.5,6)})})()").then(JSON.parse);
 const drag = async (from, to, shot) => { await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: from[0], y: from[1], id: 1 }] }); await sleep(40); const n = 8; for (let k = 1; k <= n; k++) { await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: from[0] + (to[0] - from[0]) * k / n, y: from[1] + (to[1] - from[1]) * k / n, id: 1 }] }); await sleep(30); } if (shot) { await sleep(150); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 1, mobile: true }); await sleep(150); const sc = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/shot_rc65_" + shot + "_" + edition + ".png", Buffer.from(sc.result.data, "base64")); } await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(250); };
 const selIds = () => E("JSON.stringify([...sel].map(i=>APP.doc.get(i).b[0]).sort((a,b)=>a-b))").then(JSON.parse);
 let R = await sref(); const bx = [R.a[0] - 20, R.a[1] + 20], ex = [R.b[0], R.b[1] - 4 * 20 + 20 - 0];
 // box from lower-left (-1,-1) to upper-right (5,5): world line (3,1)-(9,1) crosses the right edge
 const p1 = [R.a[0] - 20, R.a[1] + 20], p2 = [R.b[0], R.b[1]];
 await drag(p1, p2); ok(P("without arming, a one-finger drag only pans (nothing selected)"), (await selIds()).length === 0);
 await E("view={s:20,ox:60,oy:300,init:1};draw();1"); R = await sref(); const q1 = [R.a[0] - 20, R.a[1] + 20], q2 = [R.b[0], R.b[1]];
 await E("dockRun('boxsel')"); await sleep(200);
 ok(P("Box select is armed and the button shows it"), (await E("boxArmed")) === true);
 await drag(q1, q2, "right"); let ids = await selIds();
 ok(P("drag RIGHT (default, Osama's wording): everything the box touches, 2 lines " + JSON.stringify(ids)), ids.length === 2);
 ok(P("the mode switched off after one box"), (await E("boxArmed")) === false);
 await E("sel.clear();dockRun('boxsel')"); await sleep(150); await drag(q2, q1, "left"); ids = await selIds();
 ok(P("drag LEFT (default): only what is fully inside, 1 line " + JSON.stringify(ids)), ids.length === 1 && ids[0] === 2);
 await E("localStorage.setItem('osacad_boxmode','acad');sel.clear();dockRun('boxsel')"); await sleep(150); await drag(q1, q2); ids = await selIds();
 ok(P("AutoCAD setting: drag RIGHT = fully inside, 1 line"), ids.length === 1 && ids[0] === 2);
 await E("sel.clear();dockRun('boxsel')"); await sleep(150); await drag(q2, q1); ids = await selIds();
 ok(P("AutoCAD setting: drag LEFT = touching, 2 lines"), ids.length === 2);
 await E("localStorage.removeItem('osacad_boxmode');sel.clear();dockRun('boxsel')"); await sleep(150);
 await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: q1[0], y: q1[1], id: 1 }] }); await sleep(40); await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(250);
 ok(P("a plain tap while armed still works (empty tap, armed stays on)"), (await E("boxArmed")) === true); await E("boxArmed=false;1");
 // select by layer
 await E("sel.clear();dockRun('selbylayer')"); await sleep(200); ok(P("Select by layer sets the tool"), (await E("tool")) === "SELBYLAYER");
 R = await sref(); const m = JSON.parse(await E("(()=>{const rc=document.getElementById('cv').getBoundingClientRect();const p=W2S([1.5,1.5]);return JSON.stringify([rc.left+p[0],rc.top+p[1]])})()"));
 await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: m[0], y: m[1], id: 1 }] }); await sleep(40); await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(300);
 ok(P("tapping a line on layer A selects both lines of A, not B"), (await selIds()).length === 2 && (await E("[...sel].every(i=>APP.doc.get(i).layer==='A')")) === true);
 await E("APP.doc.layers.B.lock=true;sel.clear();openSelLayer();1"); await sleep(200);
 ok(P("empty tap opens the layer list with counts and states"), (await E("document.querySelector('#slp [data-layer=B]').textContent")).includes("(1)") && (await E("document.querySelector('#slp [data-layer=B]').textContent")).includes("locked"));
 await E("const sc_=document.querySelector('#slp [data-layer=B]');sc_.click()"); await sleep(200);
 ok(P("a locked layer is not selected and the message says so"), (await E("sel.size")) === 0 && /locked/.test(await E("document.getElementById('msg').textContent")));
 await E("APP.doc.layers.B.lock=false;1");
 // dim text edit
 await E("dockRun('dimtext')"); await sleep(200); ok(P("no dimension text selected: the panel says so"), (await E("!!document.getElementById('dt_none')")) === true); await E("document.getElementById('dt_close').click()");
 await E("APP.doc.ents.length=0;APP.doc.dimAligned([0,0],[10,0],3);const t_=APP.doc.ents.find(e=>e.t==='TEXT');window.__t=t_.id;window.__h0=t_.h;window.__p0=t_.p.slice();sel.clear();sel.add(t_.id);draw();dockRun('dimtext');1"); await sleep(250);
 await E("(()=>{document.getElementById('dt_h').value='3';document.getElementById('dt_dx').value='2';document.getElementById('dt_dy').value='-1';document.getElementById('dt_apply').click()})()"); await sleep(250);
 ok(P("dimension text height 3 and moved by (2,-1)"), (await E("(()=>{const e=APP.doc.get(window.__t);return e.h===3&&Math.abs(e.p[0]-(window.__p0[0]+2))<1e-9&&Math.abs(e.p[1]-(window.__p0[1]-1))<1e-9})()")) === true);
 await E("document.getElementById('dt_h').value='0';document.getElementById('dt_apply').click()"); await sleep(150); ok(P("height 0 refused with a message"), (await E("document.getElementById('dt_out').textContent.length>0")) === true && (await E("APP.doc.get(window.__t).h")) === 3);
 await E("document.getElementById('dt_close').click()");
 // settings
 await E("dockRun('settings')"); await sleep(250); ok(P("Settings screen has language, theme, magnifier, snap, box rows and a Dimension style button"), (await E("['lang','theme','loupe','snap','box'].every(k=>!!document.getElementById('set_'+k))&&!!document.getElementById('set_dimstyle')")) === true);
 await E("document.querySelector('#set_box button[data-v=acad]').click()"); await sleep(200); ok(P("selection mode switch is stored"), (await E("localStorage.getItem('osacad_boxmode')")) === "acad" && (await E("document.querySelector('#set_box button[data-v=acad]').classList.contains('on')")) === true);
 await E("document.querySelector('#set_box button[data-v=osama]').click()"); await sleep(200); ok(P("and switches back"), (await E("localStorage.getItem('osacad_boxmode')")) === "osama");
 await E("document.querySelector('#set_snap button[data-v=nea]').click()"); await sleep(200); ok(P("snap type toggle works from Settings"), (await E("snapTypes.has('nea')")) === true);
 { await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 1, mobile: true }); await sleep(200); const sc = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/shot_rc65_settings_" + edition + ".png", Buffer.from(sc.result.data, "base64")); }
 await E("document.getElementById('set_dimstyle').click()"); await sleep(250); ok(P("Dimension style button opens the dimension style screen"), (await E("!!document.getElementById('dsp')&&!document.getElementById('setp')")) === true);
 const er = await E("window.__err"); ok(P("no page errors " + (er || "")), !er);
 ch.kill(); try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { }
}
(async () => { await run("full", 21281); await sleep(500); await run("trial", 21282); log.forEach(l => console.log(l)); })();
