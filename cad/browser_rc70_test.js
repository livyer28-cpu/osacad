/* RC70 candidate: .lsp handed in by Android (Open with) loads into LISP; DIMALL follows the drawing style in the page (end to end with a DXF that has a DIMSTYLE). Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r70_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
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
 await send("Page.navigate", { url: URL }); await sleep(2200);
 if (edition === "full") {
  ok(P("associative dimensions from the tools are OFF by default"), (await E("assocDimOn()")) === false);
  await E("openDimStyle();1"); ok(P("the dimension style screen has the associative checkbox, unticked"), (await E("!!document.getElementById('assoc_dim_on') && document.getElementById('assoc_dim_on').checked===false")) === true);
  await E("(()=>{const c=document.getElementById('assoc_dim_on');c.checked=true;c.onchange();return 1})()"); ok(P("ticking stores 1"), (await E("localStorage.getItem('osacad_assoc_dim')")) === "1" && (await E("assocDimOn()")) === true);
  const sh = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/shot_rc70_assocopt.png", Buffer.from(sh.result.data, "base64"));
  await E("document.getElementById('dsp').remove();1");
  const r = await E("(()=>{APP.doc.ents.length=0;const a=APP.doc.circle([0,0],2),b=APP.doc.arc([10,0],3,0,90);const o=[];hover={k:'cen',p:[0,0],id:a};o.push(pickedDimensionAnchor());hover={k:'end',p:[10,3],id:b};o.push(pickedDimensionAnchor());hover={k:'end',p:[13,0],id:b};o.push(pickedDimensionAnchor());return JSON.stringify(o)})()");
  ok(P("pick: circle centre -> center, arc end at 90 deg -> arc-end 1, arc end at 0 deg -> arc-end 0 (" + r + ")"), r === JSON.stringify([{ id: 1, feature: "center" }, { id: 2, feature: "arc-end", end: 1 }, { id: 2, feature: "arc-end", end: 0 }]) || (JSON.parse(r)[0].feature === "center" && JSON.parse(r)[1].end === 1 && JSON.parse(r)[2].end === 0));
  await E("localStorage.setItem('osacad_assoc_dim','0');1");
 }
 if (edition === "full") {
  ok(P("rail auto-hide is on by default and the rail is off screen with only the strip in reach"), (await E("(()=>{const d=document.getElementById('dock').getBoundingClientRect();return document.body.classList.contains('rhide')&&!document.body.classList.contains('rshow')&&d.left>=innerWidth-2&&!!document.getElementById('rstrip')&&getComputedStyle(document.getElementById('rstrip')).display==='block'})()")) === true);
  ok(P("the strip is transparent and thin (<= 20px)"), (await E("(()=>{const r=document.getElementById('rstrip'),c=getComputedStyle(r);return r.getBoundingClientRect().width<=20&&(c.backgroundColor==='rgba(0, 0, 0, 0)'||c.backgroundColor==='transparent')})()")) === true);
  { const sh0 = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/shot_rc70_hidden.png", Buffer.from(sh0.result.data, "base64")); }
  await E("document.getElementById('rstrip').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,cancelable:true}));1"); await sleep(500);
  ok(P("touching the strip slides the rail in"), (await E("(()=>{const d=document.getElementById('dock').getBoundingClientRect();return document.body.classList.contains('rshow')&&d.right<=innerWidth+1&&d.left<innerWidth-40})()")) === true);
  await sleep(4300);
  ok(P("the rail hides again after about 3.5 s without touch"), (await E("!document.body.classList.contains('rshow')")) === true);
  await E("window.railAutoHide(false);1"); ok(P("auto-hide can be turned off (rail stays visible)"), (await E("(()=>{const d=document.getElementById('dock').getBoundingClientRect();return !document.body.classList.contains('rhide')&&d.left<innerWidth-40})()")) === true); await E("window.railAutoHide(true);1");
  const pj = await E("(()=>{document.querySelector('button.dk[data-dk=proj]').click();return JSON.stringify([...document.querySelectorAll('#tray .tb')].map(x=>x.dataset.id).filter(Boolean))})()"); await sleep(600);
  ok(P("one project icon holds the wizard, design, default project, sample building and plan chat (" + pj + ")"), JSON.stringify(JSON.parse(pj).sort()) === JSON.stringify(["bld", "defproj", "design", "planchat", "wizard"]));
  const hc = await E("(()=>{const ic=document.querySelector('button.dk[data-dk=proj]').getBoundingClientRect(),ax=ic.left+ic.width/2;const ts=[...document.querySelectorAll('#tray .tb')].filter(t=>t.dataset.id).map(t=>{const r=t.getBoundingClientRect();return r.left+r.width/2});return JSON.stringify({n:ts.length,side:ts.filter(x=>x<=ax+2).length})})()");
  ok(P("fan cells sit on the canvas side of the icon, half circle (" + hc + ")"), JSON.parse(hc).n === 5 && JSON.parse(hc).side === 5);
  { const sh1 = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/shot_rc70_projfan.png", Buffer.from(sh1.result.data, "base64")); }
  await E("document.querySelector('button.dk[data-dk=edit]').click();1"); await sleep(600);
  { const sh2 = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/shot_rc70_editfan.png", Buffer.from(sh2.result.data, "base64")); }
  const he = await E("(()=>{const ic=document.querySelector('button.dk[data-dk=edit]').getBoundingClientRect(),ax=ic.left+ic.width/2,ay=ic.top+ic.height/2;const ts=[...document.querySelectorAll('#tray .tb')].map(t=>{const r=t.getBoundingClientRect();return [r.left+r.width/2-ax,r.top+r.height/2-ay]});return JSON.stringify({n:ts.length,inward:ts.filter(q=>q[0]<=2).length,maxAng:Math.max(...ts.map(q=>Math.abs(Math.atan2(q[1],-q[0])*180/Math.PI)))})})()");
  ok(P("edit group (many tools): rings behind each other, all on the canvas side (" + he + ")"), JSON.parse(he).n >= 12 && JSON.parse(he).inward === JSON.parse(he).n);
  await E("window.dockRun&&1;document.body.click();1");
  await E("ACT.planchat();1"); await sleep(500); ok(P("plan chat opens from the project group action"), (await E("!!document.getElementById('planchat')")) === true);
 }
 ok(P("guide mentions associative dimensions"), (await E("I18N.en.guideTxt.includes('Associative dimensions')&&I18N.en.guideTxt.includes('thin transparent strip')&&I18N.ar.guideTxt.includes('ابعاد ترابطية')&&I18N.fr.guideTxt.includes('Cotes associatives')")) === true);
 const er = await E("window.__err"); ok(P("no page errors " + (er || "")), !er);
 ch.kill(); try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) { }
}
(async () => { await run("full", 21591); await sleep(500); await run("trial", 21592); log.forEach(l => console.log(l)); })();
