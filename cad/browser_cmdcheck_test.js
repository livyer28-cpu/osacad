/* RC56 per-command execution check: every UI tool of the draw/modify/annotate/select/measure groups is run on a test drawing with a standard tap sequence; prints a table (executes = drawing changed or a result message appeared). Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { console.log((c?"PASS ":"FAIL ")+n); log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_cc_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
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
 const ids = JSON.parse(await E("JSON.stringify([...new Set(GROUPS.draw.concat(GROUPS.modify,GROUPS.annotate,GROUPS.select,['MEASRAD','MEASDIA','VOL','MEASOBJ','DIST','AREA','AREAPTS','DIMFREE']))])"));
 const prep = "doc.ents=[];doc.nid=1;doc.add({t:'LINE',a:[0,0],b:[10,0],layer:'0'});doc.add({t:'LINE',a:[10,0],b:[10,10],layer:'0'});doc.add({t:'LINE',a:[10,10],b:[0,10],layer:'0'});doc.add({t:'LINE',a:[0,10],b:[0,0],layer:'0'});doc.add({t:'CIRCLE',c:[5,5],r:2,layer:'0'});sel.clear();lispPend&&lispAnswer({cancel:true});closeTray();view={s:20,ox:60,oy:560,init:1};snapOn=false;draw();1";
 const tapW = async (x, y) => { const s = JSON.parse(await E("(()=>{const rc=document.getElementById('cv').getBoundingClientRect();const p=W2S([" + x + "," + y + "]);return JSON.stringify([p[0]+rc.left,p[1]+rc.top])})()")); await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: s[0], y: s[1], id: 1 }] }); await sleep(30); await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(60); };
 await E("document.getElementById('dock').style.display='none';1");
 const rows = [];
 const SEQ = {
  LINE:{t:[[1,1],[4,1]]}, RECTANG:{t:[[1,1],[4,4]]}, CIRCLE:{t:[[1,1],[3,1]]}, ARC:{t:[[2,2],[4,2],[2,4]]}, ELLIPSE:{t:[[2,2],[5,2],[2,3.5]]}, POLYGON:{t:[[2,2],[4,2]]},
  MOVE:{sel:[1],t:[[0,0],[3,3]]}, COPY:{sel:[1],t:[[0,0],[3,3]]}, ROTATE:{sel:[1],t:[[0,0],[5,5],[0,7]]}, MIRROR:{sel:[1],t:[[0,0],[5,5]]},
  OFFSET:{t:[[5,0],[5,2]]}, TRIM:{geo:[[[0,5],[10,5]],[[5,0],[5,10]]],sel:[2],t:[[8,5]]}, EXTEND:{geo:[[[0,5],[3,5]],[[5,0],[5,10]]],sel:[2],t:[[2.5,5]]}, FILLET:{geo:[[[0,0],[6,0]],[[8,2],[8,8]]],val:'1',t:[[3,0],[8,6]]}, CHAMFER:{geo:[[[0,0],[6,0]],[[8,2],[8,8]]],val:'1',t:[[3,0],[8,6]]},
  STRETCH:{t:[[9,9],[11,-1],[10,10],[12,12]]}, BREAK:{t:[[5,0],[5,0],[7,0]]}, DIMFREE:{t:[[0,0],[10,0],[5,-2]]}, DIMRAD:{t:[[7,5],[8,6]]}, DIMDIA:{t:[[7,5],[8,6]]},
  MEASRAD:{t:[[7,5]]}, MEASDIA:{t:[[7,5]]}, DIST:{t:[[0,0],[10,0]]}, AREA:{t:[[7,5]]}, MEASOBJ:{t:[[5,0]]}, MATCHPROP:{t:[[0,5],[10,5]]},
  SELECT:{t:[[5,0]]}, WINDOW:{t:[[-1,-1],[11,11]]}, AREAPTS:{t:[[0,0],[10,0],[10,10]]}
 };
 for (const id of ids) {
  const sq = SEQ[id]; if (!sq) { rows.push({ id, skipped: true }); console.log("CMD " + id + " | SKIP (needs typed input or a panel, covered by its own test)"); continue; }
  await E(prep); if (sq.geo) await E("doc.ents=[];doc.nid=1;"+JSON.stringify(sq.geo)+".forEach(g=>doc.add({t:'LINE',a:g[0],b:g[1],layer:'0'}));draw();1"); const n0 = await E("doc.ents.length"), h0 = await E("JSON.stringify(doc.ents)");
  if (sq.sel) await E("sel.clear();" + JSON.stringify(sq.sel) + ".forEach(i=>sel.add(i));draw();1");
  if (sq.val) { await E("setTool('" + id + "');1"); await E("(()=>{const c=document.getElementById('cmd');c.value='" + sq.val + "';document.getElementById('run').click();return 1})()"); await sleep(150); }
  const e1 = await E("(()=>{try{setTool('" + id + "');return 'ok'}catch(e){return 'EXC '+e.message}})()");
  for (const q of sq.t) await tapW(q[0], q[1]);
  await E("(()=>{try{const b=document.getElementById('lispbarenter');if(b&&b.offsetParent!==null)b.click()}catch(e){}return 1})()"); await sleep(120);
  const n1 = await E("doc.ents.length"), h1 = await E("JSON.stringify(doc.ents)");
  const msg = (await E("document.getElementById('msg').textContent")).replace(/\s+/g, " ").slice(0, 60);
  const changed = n1 !== n0 || h1 !== h0, readout = /DIST|المسافة|مساحة|نصف|قطر|Area|Radius|Dia/i.test(msg) || sq.t.length && ["DIST","AREA","MEASRAD","MEASDIA","MEASOBJ","SELECT","WINDOW","AREAPTS","DIMRAD","DIMDIA"].includes(id);
  rows.push({ id, changed, e1, readout });
  console.log("CMD " + id + " | " + (changed ? "CHANGED d=" + (n1 - n0) : "NO-CHANGE") + " | " + msg);
 }
 // ---- hunting-user flows
 await E("window.__errs=[];addEventListener('error',e=>window.__errs.push(e.message));addEventListener('unhandledrejection',e=>window.__errs.push(String(e.reason)));1");
 await E(prep);
 const cmdBox = async s => { await E("(()=>{const c=document.getElementById('cmd');c.value=" + JSON.stringify(s) + ";document.getElementById('run').click();return 1})()"); await sleep(80); return (await E("document.getElementById('msg').textContent")).replace(/\s+/g, " ").slice(0, 70); };
 const odd = ["LINE abc", "LINE 0,0", "CIRCLE 0,0 -5", "CIRCLE 0,0 0", "CIRCLE 0,0 1e308", "ARC 0,0 1 1 1", "TEXT 0,0 0 ", "POLYGON 0,0 1 2 x", "OFFSET x y", "MOVE", "ERASE 99999", "UNDO", "UNDO", "UNDO", "UNDO", "UNDO", "UNDO", "UNDO", "UNDO", "UNDO", "REDO", "", "   ", "قلم", "<script>alert(1)</script>", "LINE 1,1 1,1", "RECTANG 0,0 0,0", "ELLIPSE 0,0 1,0 0", "HATCH", "DIM 0,0 0,0", "A".repeat(3000)];
 for (const s of odd) { const m = await cmdBox(s); const alive = await E("typeof draw==='function'&&doc.ents.length>=0"); if (alive !== true) ok(P("app alive after odd input: " + s.slice(0, 30)), false); }
 ok(P("odd inputs (" + odd.length + "): no uncaught page error, app still responsive"), (await E("window.__errs.length")) === 0 && (await E("typeof draw==='function'")) === true);
 // draw -> select -> erase -> undo -> redo
 await E(prep); const a0 = await E("doc.ents.length");
 await E("setTool('LINE');1"); await tapW(1, 1); await tapW(4, 1); await E("setTool('SELECT');1"); await tapW(2.5, 1);
 const selN = await E("sel.size"); await cmdBox("ERASE"); const a1 = await E("doc.ents.length");
 await cmdBox("UNDO"); const a2 = await E("doc.ents.length"); await cmdBox("REDO"); const a3 = await E("doc.ents.length");
 ok(P("draw, select, erase, undo, redo (counts " + [a0, a0 + 1, a1, a2, a3].join("/") + ", selected " + selN + ")"), selN >= 1 && a1 === a0 && a2 === a0 + 1 && a3 === a0);
 // Back key closes layers on top of tool, never leaves stuck state
 await E("dockRun('layers');1"); await sleep(250); const bk = await E("(()=>{let n=0;while(window.__back()&&n<9)n++;return n})()");
 ok(P("Back key closes the layers panel (" + bk + " step(s)) and leaves no overlay"), (await E("document.querySelectorAll('.wiz').length")) === 0);
 // switch menus quickly, open and close trays, no stuck tray
 await E("document.getElementById('dock').style.display='';1");
 await E("['draw','edit','measure','layers','files','view'].forEach(k=>{const b=document.querySelector('button.dk[data-dk='+k+']');if(b)b.click()});closeTray();1"); await sleep(300);
 ok(P("rapid menu switching leaves no open tray"), (await E("[...document.querySelectorAll('#tray .tb')].filter(b=>getComputedStyle(b).visibility!=='hidden'&&getComputedStyle(b).opacity!=='0'&&b.offsetParent!==null).length")) === 0);
 // design project then undo
 await E("ACT.design();1"); await sleep(600); const wiz = await E("!!document.getElementById('wiz')||pendingDesign===true");
 ok(P("design project starts a flow (" + wiz + ")"), wiz === true);
 await E("for(let q=0;q<9&&window.__back();q++){}1");
 ok(P("no page errors during the flows"), (await E("window.__errs.length")) === 0);
 ok(P("every tool id could be started without a script error"), rows.every(r => r.skipped || r.e1 === "ok"));
 ch.kill();
}
(async () => { await run("full", 21371); console.log("failures=" + FAILS); })();
