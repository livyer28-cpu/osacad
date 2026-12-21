/* RC50: ANY open*() / closePop / locked tap cancels the pick (generic loop). (RC49: pick cancel on panels/menus/trays, cancel message after a refused replace, saved wizard values used by generate, floor plan corner wording. (RC48 base: design "generate" asks for an insertion point, draws there and zooms to it; level difference signed numbers. (base: reviewer minors of RC45 (whole-number never shows 0 for a non-zero value, arrow style on DIMRAD/DIMDIA, saved-style guard), the design entry expands an options list instead of launching, and hardware Back (__back) closes every panel like the in-app close/back. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { console.log((c?"PASS ":"FAIL ")+n); log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r55_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + port, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + port + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const P = n => "[" + edition + "] " + n;
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__NOSIGN=1;" });
 if (edition === "trial") await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__integ="1";window.AndroidBridge={edition:()=>"trial",trialIntegrity:()=>window.__integ,trialSync:()=>{},save:()=>"ok",saveB64:()=>"ok",shareLast:()=>"ok",openOrder:u=>{}};` });

 await send("Page.navigate", { url: URL }); await sleep(900); await E("window.__lispPickAll=1;1"); await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_sign',JSON.stringify({asked:1}))"); await send("Page.navigate", { url: URL }); await sleep(1000); await E("window.__lispPickAll=1;1");
 if (edition === "trial") { await E("window.__trialNet&&window.__trialNet(Date.now())"); await sleep(700); await E("(document.getElementById('trialnoteok')||{click(){}}).click()"); }
 await E("__lz('engine');1");
 const eds = edition === "trial" ? [null] : [null, "simple", "trades", "eng"];
 for (const ed of eds) {
  if (ed) { await E("localStorage.setItem('osacad_edition_user','" + ed + "');1"); await send("Page.navigate", { url: URL }); await sleep(1000); await E("window.__lispPickAll=1;1"); await E("__lz('engine');1"); }
  const tag = P("edition " + (ed || "default") + ": ");
  await E("doc.ents=[];doc.nid=1;doc.add({t:'LINE',a:[0,0],b:[5,0],layer:'0'});doc.add({t:'LINE',a:[0,2],b:[5,2],layer:'0'});sel.clear();draw();1");
  ok(tag + "erase is not lock-marked", (await E("!(window.__LK&&window.__LK('erase'))")) === true);
  await E("(()=>{const dk=document.querySelector('button.dk[data-dk=edit]');if(dk)dk.click()})()"); await sleep(400);
  const first = await E("(()=>{const bs=[...document.querySelectorAll('button')].filter(b=>b.dataset.id&&b.offsetParent!==null&&['erase','SELECT','MOVE','COPY','ROTATE'].includes(b.dataset.id));return bs.length?bs[0].dataset.id:'none'})()");
  ok(tag + "Erase is the FIRST button of the Edit tray (got " + first + ")", first === "erase");
  const nolk = await E("[...document.querySelectorAll('button')].some(b=>b.dataset.id==='erase'&&b.offsetParent!==null&&!b.classList.contains('lk')&&!b.classList.contains('locked'))");
  ok(tag + "Erase button visible with no lock mark", nolk === true);
  await E("sel.clear();sel.add(1);draw();(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.dataset.id==='erase');b.click()})()"); await sleep(300);
  ok(tag + "tap on Erase deletes the selected line", (await E("doc.ents.length")) === 1);
  await E("document.getElementById('b_undo').click();1"); await sleep(200);
  ok(tag + "undo brings it back", (await E("doc.ents.length")) === 2);
  await E("sel.clear();sel.add(2);draw();(()=>{const i=document.getElementById('cmd');i.value='ERASE';document.getElementById('run').click()})()"); await sleep(300);
  ok(tag + "typed ERASE deletes the selection", (await E("doc.ents.length")) === 1);
  await E("document.getElementById('b_undo').click();sel.clear();sel.add(1);draw();(()=>{const i=document.getElementById('cmd');i.value='E';document.getElementById('run').click()})()"); await sleep(300);
  ok(tag + "typed E (alias) deletes the selection", (await E("doc.ents.length")) === 1);
  await E("sel.clear();draw();(()=>{const b=[...document.querySelectorAll('button')].find(b=>b.dataset.id==='erase');b.click()})()"); await sleep(200);
  ok(tag + "Erase with nothing selected deletes nothing", (await E("doc.ents.length")) === 1);
 }
 if (edition === "trial") { const lk = await E("JSON.stringify(['SELECT','MOVE','COPY','ROTATE','MIRROR','OFFSET','TRIM','EXTEND','LINE','PLINE','RECTANG','CIRCLE','ARC','TEXT','erase','layers','props','save','sharedxf','lisp','savedwg','convert','plot','fit','zin','zout','snap'].filter(x=>window.__LK(x)))"); console.log("TRIAL-LOCKED " + lk); }

 // loupe + prompt bar
 await E("localStorage.removeItem('osacad_loupe');doc.ents=[];doc.nid=1;setTool('SELECT');sel.clear();draw();1");
 const RT = await E("(()=>{const r=document.getElementById('cv').getBoundingClientRect();return [r.left,r.top]})()");
 const touch = async (type, x, y) => send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: x + RT[0], y: y + RT[1], id: 1 }] });
 await touch("touchStart", 150, 300); await sleep(400);
 ok(P("SELECT tool, no prompt: a held touch does NOT show the loupe (pan stays instant)"), (await E("!!(g&&g.prec)")) === false); await touch("touchEnd");
 await E("window.__ans=null;lispAsk({kind:'point',msg:'Pick centre: '}).then(a=>window.__ans=a);1"); await sleep(100);
 await touch("touchStart", 150, 300); await sleep(400);
 ok(P("LISP point prompt: a held touch shows the loupe"), (await E("!!(g&&g.prec)")) === true);
 await touch("touchEnd"); await sleep(150);
 ok(P("release answers the prompt with a point"), (await E("JSON.stringify(window.__ans)")).indexOf('"pt"') > 0);
 await E("lispCmdName='SP';lispAsk({kind:'entsel',msg:'Select objects:'});1"); await sleep(100);
 const bar = JSON.parse(await E("JSON.stringify({what:document.getElementById('lispbarwhat').textContent,en:document.getElementById('lispbarenter').textContent,top:document.getElementById('lispbar').getBoundingClientRect().top,ub:document.getElementById('b_undo').getBoundingClientRect().bottom,cancel:!!document.getElementById('lispbarcancel')})"));
 ok(P("select-objects bar: command name + instruction, button says Done"), /^SP: /.test(bar.what) && /Done|تم|Terminé/.test(bar.en));
 ok(P("bar sits below the top buttons (top " + Math.round(bar.top) + " >= " + Math.round(bar.ub) + ")"), bar.top >= bar.ub - 1);
 await E("lispAnswer({cancel:true});1");
 await E("setLang('ar');lispCmdName='SP';lispAsk({kind:'point',msg:''});1"); await sleep(100);
 const ar = await E("document.getElementById('lispbarwhat').textContent+'|'+document.getElementById('lispbarenter').textContent");
 ok(P("Arabic point prompt says what to do in Arabic: " + ar), /SP: اضغط النقطة/.test(ar) && /تخطي/.test(ar));
 await E("lispAnswer({cancel:true});setLang('en');1");
 // selection made before the command is used (pickfirst)
 await E("doc.ents=[];doc.nid=1;doc.add({t:'LINE',a:[0,0],b:[5,0],layer:'0'});sel.clear();sel.add(1);draw();1");
 await E("lispFiles=lispFiles.filter(f=>f.name!=='pf.lsp');lispAdd('pf.lsp','(defun c:pf () (setq ss (ssget)) (princ (sslength ss)))');1");
 await E("lispRun('PF');1"); await sleep(300);
 ok(P("ssget with a selection already made does not ask again"), (await E("!lispPend&&!lispBusy")) === true && /\b1\b/.test(await E("document.getElementById('msg').textContent")));

 // stakeout export screen
 await E("doc.ents=[];doc.nid=1;doc.add({t:'PLINE',pts:[[10,20],[30,20],[30,40]],closed:false,layer:'SITE'});doc.add({t:'INSERT',name:'PEG',p:[5,6],layer:'0',s:1,r:0});sel.clear();draw();window.__dl=[];1");
 await E("window.AndroidBridge=window.AndroidBridge||{};const _sv=window.AndroidBridge.save;window.AndroidBridge.save=(n,t)=>{window.__dl.push([n,t]);return 'saved '+n};1");
 ok(P("stake button not lock-marked"), (await E("!(window.__LK&&window.__LK('stake'))")) === true);
 await E("uiAct('stake');1"); await sleep(300);
 ok(P("stake panel opens, class wiz"), (await E("document.getElementById('skxp')&&document.getElementById('skxp').className==='wiz'")) === true);
 ok(P("counts the whole drawing: 4 points"), /4/.test(await E("document.getElementById('sk_info').textContent")));
 await E("document.getElementById('sk_go').click();1"); await sleep(200);
 ok(P("nothing is written until order, unit and start are typed"), (await E("window.__dl.length")) === 0 && /\S/.test(await E("document.getElementById('sk_out').textContent")));
 await E("(()=>{const s=(i,v)=>{const e=document.getElementById(i);e.value=v;e.dispatchEvent(new Event('input'));e.dispatchEvent(new Event('change'))};s('sk_order','EN');s('sk_unit','m');s('sk_start','1')})()");
 await E("document.getElementById('sk_go').click();1"); await sleep(300);
 const f = JSON.parse(await E("JSON.stringify(window.__dl[0]||null)"));
 ok(P("CSV saved as stakeout_points.csv with the typed header and 4 rows"), !!f && f[0] === "stakeout_points.csv" && /Units: m/.test(f[1]) && /\n1,10\.000000,20\.000000,,SITE\n/.test(f[1]) && /\n4,5\.000000,6\.000000,,PEG\n/.test(f[1]));
 await E("document.getElementById('skxp').remove();sel.clear();sel.add(2);draw();uiAct('stake');1"); await sleep(200);
 ok(P("with a selection only that entity counts (1 point)"), /1/.test(await E("document.getElementById('sk_info').textContent")) && !/4/.test(await E("document.getElementById('sk_info').textContent")));
 await E("document.getElementById('skxp').remove();sel.clear();1");
 ch.kill();
}
(async () => { const w = process.argv[2]; if (!w || w === "full") await run("full", 21351); if (!w || w === "trial") { await sleep(500); await run("trial", 21352); } log.forEach(l => console.log(l)); console.log("failures=" + FAILS); })();
