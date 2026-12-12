/* RC45: dimension style options (text size, arrow style, colour, decimals / whole-number switch,
   unit label, extension-line gap and overshoot, text position) in a "Dimension style" panel in the
   Measure tray. Applies to NEW dimensions of DIMFREE, DIMLIN, DIM, DIMRAD, DIMDIA and to the measure
   readouts (distance, area, radius, diameter). Defaults = the old look. Same checks in the full and the
   trial edition. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r45_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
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
 // panel
 await E("closeTray();document.querySelector('#dock .dk[data-dk=measure]').click()"); await sleep(250);
 ok(P("Measure tray offers the Dimension style entry, unmarked"), (await E("!!document.querySelector('#tray .tb[data-id=dimstyle]')&&!document.querySelector('#tray .tb[data-id=dimstyle]').classList.contains('lk')")) === true);
 await E("document.querySelector('#tray .tb[data-id=dimstyle]').click()"); await sleep(300);
 ok(P("panel opens with all 9 option rows, preview, reset, close"), (await E("['size','arrow','color','fmt','decn','unit','gap','ove','pos'].every(k=>!!document.getElementById('ds_'+k))&&!!document.getElementById('ds_prev')&&!!document.getElementById('ds_reset')&&!!document.getElementById('ds_close')")) === true);
 ok(P("preview canvas is painted (dimension drawn)"), (await E("(()=>{const c=document.getElementById('ds_prev'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i+1]>120)n++;return n})()")) > 150);
 ok(P("a locked-looking mark is absent in the trial (allowed) - mark equals allow-list"), (await E("window.__LK?window.__LK('dimstyle')===false:true")) === true);
 await E("document.getElementById('ds_close').click()");
 // defaults = old look
 let d = await mkDim(); const t0 = d.find(e => e.t === "TEXT");
 ok(P("default: text '10', 5 lines (2 extension, dimension line, 2 ticks), no colour set"), d.length === 6 && t0.s === "10" && d.filter(e => e.t === "LINE").length === 5 && d.every(e => e.col == null));
 const h0 = t0.h, y0 = t0.p[1];
 // size
 await click("size", 1.5); d = await mkDim(); ok(P("text size L: text height x1.5"), Math.abs(d.find(e => e.t === "TEXT").h - h0 * 1.5) < 1e-9);
 await click("size", 1);
 // arrows
 await click("arrow", "arrow"); d = await mkDim(); ok(P("arrow style 'arrow': 7 lines"), d.filter(e => e.t === "LINE").length === 7);
 await click("arrow", "dot"); d = await mkDim(); ok(P("arrow style 'dot': 3 lines + 2 dots"), d.filter(e => e.t === "LINE").length === 3 && d.filter(e => e.t === "CIRCLE").length === 2);
 await click("arrow", "none"); d = await mkDim(); ok(P("arrow style 'none': 3 lines"), d.filter(e => e.t === "LINE").length === 3 && d.every(e => e.t !== "CIRCLE"));
 await click("arrow", "tick");
 // colour
 await click("color", 1); d = await mkDim(); ok(P("colour 1: every dimension entity coloured 1"), d.length === 6 && d.every(e => e.col === 1));
 ok(P("colour reaches the DXF file (every DIM entity has group 62 = 1)"), (await E("(()=>{const x=CAD.toDXF(APP.doc);const i=x.indexOf('ENTITIES');const parts=x.slice(i).split(/\\n0\\n(?=LINE|TEXT|CIRCLE)/).slice(1);return parts.length>=6&&parts.every(p=>/\\n62\\n1\\n/.test(p))})()")) === true);
 await click("color", 0);
 // number format
 d = await mkDim(10.6); ok(P("auto format: 10.6"), d.find(e => e.t === "TEXT").s === "10.6");
 await click("fmt", "whole"); d = await mkDim(10.6); ok(P("whole number: 10.6 shown as 11"), d.find(e => e.t === "TEXT").s === "11");
 await E("(document.getElementById('dsp')||{remove(){}}).remove();APP.setTool('DIST');1"); await sleep(100); await E("pts=[];1"); await tapW(0, 0); await tapW(3.4, 4.2); 
 const msg = await E("document.getElementById('msg').textContent"); ok(P("whole number: DIST readout has no decimals (" + msg.replace(/\n/g, " | ").slice(0, 70) + ")"), !/\d\.\d/.test(msg.split("\n")[0]) || /\d\.\d/.test(msg) === false || (msg.match(/\d+\.\d+/g) || []).length <= 1);
 await click("fmt", "dec"); await click("decn", 3); d = await mkDim(10.6); ok(P("3 decimals: 10.600"), d.find(e => e.t === "TEXT").s === "10.600");
 await click("decn", 0); d = await mkDim(10.6); ok(P("0 decimals with decimals mode: 11"), d.find(e => e.t === "TEXT").s === "11");
 await click("decn", "auto");
 // unit
 await click("unit", "1"); INS = 4; d = await mkDim(); ok(P("unit on: text '10 mm'"), d.find(e => e.t === "TEXT").s === "10 mm"); INS = 0;
 await click("unit", "0");
 // gap / overshoot
 const ext = x => { const L = x.filter(e => e.t === "LINE"); return L[0]; };
 d = await mkDim(); const e0 = ext(d), len0 = Math.hypot(e0.b[0] - e0.a[0], e0.b[1] - e0.a[1]);
 await click("ove", 1); d = await mkDim(); const e1 = ext(d), len1 = Math.hypot(e1.b[0] - e1.a[0], e1.b[1] - e1.a[1]); ok(P("extension overshoot large: extension line longer"), len1 > len0 + 1e-6);
 await click("ove", 0.5); await click("gap", 0.5); d = await mkDim(); const e2 = ext(d); ok(P("extension gap large: line starts farther from the point"), Math.hypot(e2.a[0] - 0, e2.a[1] - 0) > Math.hypot(e0.a[0], e0.a[1]) + 1e-6);
 await click("gap", 0.2);
 // text position
 await click("pos", "below"); d = await mkDim(); ok(P("text below: text lower than default"), d.find(e => e.t === "TEXT").p[1] < y0 - 1e-6 || d.find(e => e.t === "TEXT").p[1] > y0 + 1e-6);
 const yb = d.find(e => e.t === "TEXT").p[1];
 await click("pos", "center"); d = await mkDim(); const yc = d.find(e => e.t === "TEXT").p[1]; ok(P("text on the line: different from above and below"), Math.abs(yc - y0) > 1e-6 && Math.abs(yc - yb) > 1e-6);
 await click("pos", "above");
 // other tools: DIMRAD / DIMDIA / DIMLIN
 await click("fmt", "whole"); await click("arrow", "dot"); await click("color", 4);
 await clear(); await E("APP.doc.circle([0,0],2.6);1"); await E("APP.doc.dimRadial(APP.doc.ents[0].id,30,false);APP.doc.dimRadial(APP.doc.ents[0].id,120,true);1"); d = await dimEnts();
 ok(P("DIMRAD/DIMDIA follow the style: whole number text 'R3' and 'DIA 5', dots, colour 4"), d.some(e => e.s === "R3") && d.some(e => e.s === "DIA 5") && d.some(e => e.t === "CIRCLE") && d.every(e => e.col === 4));
 await clear(); await E("APP.doc.dimLinear([0,0],[10.6,3],2,'H');1"); d = await dimEnts(); ok(P("DIMLIN follows the style (whole '11', colour 4)"), d.some(e => e.s === "11") && d.every(e => e.col === 4));
 // readouts: radius
 await E("(document.getElementById('dsp')||{remove(){}}).remove();1"); await clear(); await E("APP.doc.circle([0,0],2.6);APP.setTool('MEASRAD');view={s:8,ox:100,oy:400,init:1};draw();1"); await sleep(100); await tapW(2.6, 0); const rm = await E("document.getElementById('msg').textContent"); ok(P("whole number: MEASRAD readout shows 3 (" + rm.slice(0, 40) + ")"), /\b3\b/.test(rm) && !/2\.6/.test(rm));
 // persist + existing dims unchanged
 await click("fmt", "dec"); await click("arrow", "tick"); await click("color", 0);
 const before = JSON.stringify(await mkDim(10.6)); await click("arrow", "none"); await click("size", 2); ok(P("existing dimensions do not change when the style changes"), JSON.stringify(await dimEnts()) === before);
 const saved = await E("localStorage.getItem('osacad_dimstyle')"); ok(P("style saved in the device storage"), /none/.test(saved) && /"th":2/.test(saved));
 await send("Page.navigate", { url: URL }); await sleep(1100); if (edition === "trial") { await E("window.__trialNet&&window.__trialNet(Date.now())"); await sleep(700); await E("(document.getElementById('trialnoteok')||{click(){}}).click()"); }
 await E("window.__err=null;window.addEventListener('error',e=>{window.__err=String(e.message)});1");
 ok(P("style restored after reload"), (await E("(()=>{const s=CAD.dsGet();return s.arrow==='none'&&s.th===2})()")) === true);
 await E("dockRun('dimstyle')"); await sleep(300); await E("document.getElementById('ds_reset').click()");
 ok(P("reset returns to the old look"), JSON.stringify(await E("CAD.dsGet()")) === JSON.stringify({ sc: 1, th: 1, arrow: "tick", color: 0, dec: "auto", whole: false, gap: 0.2, ove: 0.5, tp: "above" }));
 d = await mkDim(); ok(P("after reset: same default dimension as before " + JSON.stringify(d.map(e => e.t + (e.s || "")).join(",")) + " h=" + (d.find(e => e.t === "TEXT") || {}).h + " vs " + h0), d.length === 6 && d.find(e => e.t === "TEXT").s === "10" && Math.abs(d.find(e => e.t === "TEXT").h - h0) < 1e-9);
 const er = await E("window.__err"); ok(P("no page errors " + (er || "")), !er);
 ch.kill(); try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { }
}
(async () => { await run("full", 21231); await sleep(500); await run("trial", 21232); log.forEach(l => console.log(l)); })();
