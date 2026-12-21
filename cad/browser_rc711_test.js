/* RC71.1 hotfix test: a pending LISP prompt must never make taps silent or leave a stuck prompt; stale picks are cleared; the error toast auto-dismisses. Desktop only. */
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
 await send("Page.navigate", { url: URL }); await sleep(900); await E("window.__lispPickAll=1;1"); await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await send("Page.navigate", { url: URL }); await sleep(1000); await E("window.__lispPickAll=1;1");
 if (edition === "trial") { await E("window.__trialNet&&window.__trialNet(Date.now())"); await sleep(700); await E("(document.getElementById('trialnoteok')||{click(){}}).click()"); }
 await E("setLang('en')"); await E("window.__err=null;window.addEventListener('error',e=>{window.__err=String(e.message)});1");
 await send("Page.navigate", { url: URL }); await sleep(2200); await E("window.__lispPickAll=1;1");
 if (edition === "full") {
  const REAL="/tmp/osa_orig.osacad"; /* optional: the owner's Basement drawing when present, else a small synthetic drawing */
  if (fs.existsSync(REAL)) {
   const b64 = fs.readFileSync(REAL).toString("base64");
   await E("window.__b64=''"); for (let k = 0; k < b64.length; k += 400000) await E("window.__b64+='" + b64.slice(k, k + 400000) + "';1");
   await E("(()=>{window.confirm=()=>true;const bin=atob(window.__b64),u=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);window.__f=new File([u],'Basement.osacad');openOsa(window.__f);return 1})()"); await sleep(6000);
   console.log("INFO real file entities " + await E("doc.ents.length"));
  } else { await E("doc.line([0,0],[10,0]);doc.line([0,5],[10,5]);draw();1"); console.log("INFO synthetic drawing"); }
  ok("drawing has entities", (await E("doc.ents.length")) > 0);
  const J=async x=>JSON.parse(await E("JSON.stringify("+x+")"));
  const S="({lp:!!lispPend,busy:lispBusy,pts:pts.length,sel:sel.size,bar:!!document.getElementById('lispbar'),msg:document.getElementById('msg').textContent})";
  await E("view={...view,init:1};fit();draw();window.__sp=W2S(doc.ents.find(e=>e.t==='LINE').a);lispFiles=lispFiles.filter(f=>!/rc711/.test(f.name));lispAdd('rc711.lsp','(defun c:ts () (getstring \"Name: \") (princ)) (defun c:te () (car 5))');1");
  // A typed prompt: tap is not silent
  await E("window.__r=null;lispRun('TS').then(r=>{window.__r=r});1"); await sleep(1500);
  let o=await J(S); ok("A prompt open, bar shown",o.lp&&o.bar);
  await E("tap(window.__sp);1"); o=await J(S); ok("A tap on a typed prompt says what to type (msg: "+o.msg.slice(0,60)+")",/Name/.test(o.msg)&&/Type the value/.test(o.msg)&&o.sel===0);
  // B prompt with its bar gone: tap selects and frees the run
  await E("document.getElementById('lispbar').remove();1"); await E("tap(window.__sp);1"); await sleep(1500); o=await J(S);
  ok("B bar gone: tap selects (sel="+o.sel+") and the prompt is dropped (lp="+o.lp+", busy="+o.busy+")",o.sel===1&&!o.lp&&!o.busy);
  // C stale picks cleared when a prompt starts
  await E("sel.clear();pts=[[1,1],[2,2]];window.__r=null;lispRun('TS').then(r=>{window.__r=r});1"); await sleep(1500); o=await J(S); ok("C stale picks cleared when the prompt starts (pts="+o.pts+")",o.pts===0);
  await E("lispAnswer({cancel:true});1"); await sleep(1500);
  // D error toast goes away
  await E("lispRun('TE');1"); await sleep(1500); o=await J(S); ok("D error toast shown ("+o.msg.slice(0,50)+")",/TE|error|stopped|car/i.test(o.msg)&&o.msg.length>0);
  await sleep(8500); o=await J(S); ok("D error toast auto-dismissed after 8 s (msg='"+o.msg+"')",o.msg==="");
  await E("sel.clear();tap(window.__sp);1"); o=await J(S); ok("E normal tap select still works",o.sel===1&&!o.busy);
 }
 ws.close(); ch.kill();
}
run("full", 23100+Math.floor(Math.random()*500)).then(()=>{console.log(log.join("\n"));process.exit(0)});
