/* RC72b: no sample plan at first launch; message card auto-fades. Desktop only. */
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
 await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__NOSIGN=1;window.AndroidBridge={edition:()=>"full",save:()=>"ok",saveB64:()=>"ok",shareLast:()=>"ok",openOrder:u=>{}};` });
 await send("Page.navigate", { url: URL }); await sleep(900); await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await send("Page.navigate", { url: URL }); await sleep(1000);
 if (edition === "trial") { await E("window.__trialNet&&window.__trialNet(Date.now())"); await sleep(700); await E("(document.getElementById('trialnoteok')||{click(){}}).click()"); }
 await E("setLang('en')"); await E("window.__err=null;window.addEventListener('error',e=>{window.__err=String(e.message)});1");
 await send("Page.navigate", { url: URL }); await sleep(2200);
 if (edition === "full") {
  const J=async x=>JSON.parse(await E("JSON.stringify("+x+")"));
  ok("first launch on the phone (bridge present, nothing saved) no longer loads a sample plan ("+await E("doc.ents.length")+" entities)", (await E("doc.ents.length"))===0);
  await E("say('hello');1");
  ok("message card is visible right after say()", (await E("!document.getElementById('msg').classList.contains('gone')"))===true);
  await sleep(12800);
  ok("message card fades out 12 s after the last message, text kept in the page", (await E("document.getElementById('msg').classList.contains('gone')&&document.getElementById('msg').textContent==='hello'"))===true && (await E("getComputedStyle(document.getElementById('msg')).opacity"))==="0");
  await E("say('again');1");
  ok("a new message shows the card again", (await E("!document.getElementById('msg').classList.contains('gone')"))===true);
  await sleep(6000); await E("say('again2');1"); await sleep(8000);
  ok("a newer message restarts the 12 s timer (card still visible 8 s after it)", (await E("!document.getElementById('msg').classList.contains('gone')"))===true);
 }
 ws.close(); ch.kill();
}
run("full", 23600+Math.floor(Math.random()*300)).then(()=>{console.log(log.join("\n"));process.exit(0)});
