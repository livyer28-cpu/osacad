/* RC69 adds the guide button check below. RC68: .lsp handed in by Android (Open with) loads into LISP; DIMALL follows the drawing style in the page (end to end with a DXF that has a DIMSTYLE). Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r68_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + port, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + port + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const P = n => "[" + edition + "] " + n;
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true });
 if (edition === "trial") await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__integ="1";window.__NOSIGN=1;window.AndroidBridge={edition:()=>"trial",trialIntegrity:()=>window.__integ,trialSync:()=>{},save:()=>"ok",saveB64:()=>"ok",shareLast:()=>"ok",openOrder:u=>{}};` });
 await send("Page.navigate", { url: URL }); await sleep(900); await E("window.__lispPickAll=1;1"); await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await send("Page.navigate", { url: URL }); await sleep(1000); await E("window.__lispPickAll=1;1");
 if (edition === "trial") { await E("window.__trialNet&&window.__trialNet(Date.now())"); await sleep(700); await E("(document.getElementById('trialnoteok')||{click(){}}).click()"); }
 await E("setLang('en')"); await E("window.__err=null;window.addEventListener('error',e=>{window.__err=String(e.message)});1");
 await send("Page.navigate", { url: URL }); await sleep(2200); await E("window.__lispPickAll=1;1");
 if (edition === "full") {
  ok(P("no LISP panel forced at start (startup panel was dropped on request)"), (await E("!document.getElementById('lispp')")) === true);
  // a .lsp handed in by Android (open with): same path as the shell's takeIncoming
  await E("(()=>{const src='(defun c:HELLO () (princ \"hi\"))';window.AndroidBridge={takeIncoming:()=>JSON.stringify({name:'my tool.LSP',b64:btoa(src)})};return window.__incoming()})()");
  await sleep(500);
  ok(P(".lsp from Open with is added to the LISP files"), (await E("lispFiles.some(f=>f.name==='my tool.LSP'&&f.src.includes('HELLO'))")) === true);
  ok(P("the LISP panel opens on it"), (await E("!!document.getElementById('lispp')")) === true);
  const sh = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/shot_rc69_lspopen.png", Buffer.from(sh.result.data, "base64"));
  await E("document.getElementById('lispx').click()");
  await E("window.AndroidBridge={takeIncoming:()=>JSON.stringify({name:'bad.lsp',b64:btoa('(defun c:X (')})};window.__incoming()"); await sleep(300);
  ok(P("a broken .lsp is refused, not added"), (await E("!lispFiles.some(f=>f.name==='bad.lsp')")) === true);
  // DIMALL end to end with a DIMSTYLE in the drawing: mm, DIMTXT 2.5
  await E("APP.doc.ents.length=0;APP.doc.xraw={blocks:[],dimstyles:[{name:'STANDARD',pairs:[[2,'STANDARD'],[3,' mm'],[40,1],[140,2.5],[144,1],[271,1]]}]};APP.doc.add({t:'LINE',a:[0,0],b:[1000,0],layer:'0'});1");
  const r = await E("(async()=>{lispAdd('t1.lsp','(defun c:T1 () (command \"_.DIMALIGNED\" (list 0 0) (list 1000 0) (list 500 100)))');await lispRun('T1');const t=APP.doc.ents.filter(e=>e.t==='TEXT')[0];return t?t.h+'|'+t.s:'none'})()");
  ok(P("DIMALIGNED from LISP in the page: text height 2.5 and '1000.0 mm' from the drawing style regardless of zoom (" + r + ")"), r === "2.5|1000.0 mm");
 } else {
  ok(P("trial: no LISP panel at start"), (await E("!document.getElementById('lispp')")) === true);
 }
 ok(P("guide ar/en/fr mention the LISP start panel and drawing-style dimensions"), (await E("I18N.en.guideTxt.includes('.lsp file received in WhatsApp')&&I18N.ar.guideTxt.includes('ملف .lsp جاي من واتساب')&&I18N.fr.guideTxt.includes('fichier .lsp reçu')")) === true);
 await E("window.__yt=null;window.AndroidBridge={openTraining:u=>{window.__yt=u}};openGuide();document.getElementById('guideyt').click();1");
 ok(P("guide button passes the exact playlist URL to the bridge"), (await E("window.__yt")) === "https://www.youtube.com/playlist?list=PLOeMwTQI7w0E");
 const sh2 = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/shot_rc69_guide.png", Buffer.from(sh2.result.data, "base64"));
 const er = await E("window.__err"); ok(P("no page errors " + (er || "")), !er);
 ch.kill(); try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { }
}
(async () => { await run("full", 21591); await sleep(500); await run("trial", 21592); log.forEach(l => console.log(l)); })();
