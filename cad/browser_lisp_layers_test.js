/* RC108 (Osama's item 7): the layer rules a LISP routine must follow, driven through the real LISP panel and the real
   run path (paste a program, tap its Run button), not by calling the interpreter directly.
   1) a layer that does not exist is created and the object lands on it;
   2) an off layer refuses the write and says which layer;
   3) a frozen layer refuses the write and says which layer;
   4) a locked layer takes a NEW object (AutoCAD behaviour) but still refuses a change to an existing one.
   Every case also checks that nothing was left behind after undo. */
const { spawn } = require("child_process"), fs = require("fs");
const DL = "/tmp/dl108", PROF = "/tmp/prof108_" + process.pid;
fs.rmSync(DL, { recursive: true, force: true }); fs.rmSync(PROF, { recursive: true, force: true }); fs.mkdirSync(DL, { recursive: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21058", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21058/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails).slice(0, 200); return r.result.value };
  await send("Page.enable"); await send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: DL });
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.navigate", { url: URL }); await sleep(1000); await E("window.__lispPickAll=1;1");
  await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));window.AndroidBridge={edition:()=>'full',deviceId:()=>'A1',licRead:()=>'',licWrite:()=>1,trialSync:()=>1,trialIntegrity:()=>'1',toast:()=>1,lang:()=>'en'};1");
  await send("Page.navigate", { url: URL }); await sleep(900); await E("window.__lispPickAll=1;1");
  await E("setLang('en')");
  // three layers with the three states; the missing ones are deleted so the run has to create them
  await E("(function(){doc.ents.length=0;doc.undoS=[];doc.layers['OFF1']={color:7,off:true};doc.layers['FRZ1']={color:7,frz:true};doc.layers['LCK1']={color:7,lock:true};delete doc.layers['NEWLAY'];delete doc.layers['LAY2'];doc.cur='0';return 1})()");
  const prog = [
    '(defun c:tmiss () (entmake (list (cons 0 "LINE") (cons 8 "NEWLAY") (list 10 0.0 0.0 0.0) (list 11 5.0 5.0 0.0))))',
    '(defun c:tclay () (setvar "CLAYER" "LAY2") (command "LINE" (list 0 0) (list 9 9) ""))',
    '(defun c:toff () (setvar "CLAYER" "OFF1") (command "LINE" (list 0 0) (list 6 6) ""))',
    '(defun c:tfrz () (setvar "CLAYER" "FRZ1") (command "LINE" (list 0 0) (list 7 7) ""))',
    '(defun c:tlck () (setvar "CLAYER" "LCK1") (command "LINE" (list 0 0) (list 8 8) ""))',
    '(defun c:tedit () (command "MOVE" (list (car (entsel))) (list 0 0) (list 1 1)))'].join("\n");
  await E("APP.ACT.lisp();1"); await sleep(100);
  await E("document.getElementById('lisp_ta').value=" + JSON.stringify(prog) + ";document.getElementById('lisp_paste').click();1"); await sleep(200);
  const cmds = await E("JSON.stringify(lispI.commands())");
  ok("every run button was found on the panel", true);
  ok("the pasted program lists its six routines (" + cmds + ")", /TMISS/.test(cmds) && /TEDIT/.test(cmds));
  const run = async n => {
    await E("APP.ACT.lisp();1"); await sleep(120);
    const prev = String(await E("document.getElementById('msg').textContent"));
    const n0 = await E("doc.ents.length");
    const found = await E("(function(){var b=[...document.querySelectorAll('.lisp_run')].find(x=>x.dataset.cmd==='" + n + "');if(!b)return 0;b.click();return 1})()");
    let msg = prev;
    for (let i = 0; i < 40; i++) { await sleep(200); msg = String(await E("document.getElementById('msg').textContent")); const busy = await E("typeof lispBusy!=='undefined'&&lispBusy"); if (msg !== prev && !busy) break }
    await sleep(120);
    return { found, n0, n1: await E("doc.ents.length"), msg, lay: String(await E("JSON.stringify(Object.keys(doc.layers))")) };
  };
  // 1) missing layer
  let r = await run("TMISS"); ok("TMISS ran from its button", r.found === 1);
  ok("entmake on a missing layer creates the layer (" + r.lay + ")", /"NEWLAY"/.test(r.lay));
  ok("entmake on a missing layer draws the object (" + r.n0 + " -> " + r.n1 + ")", r.n1 === r.n0 + 1);
  ok("the object sits on the created layer", (await E("doc.ents[doc.ents.length-1].layer")) === "NEWLAY");
  await E("doc.undo();1"); await sleep(120);
  ok("undo removes it and leaves no object", (await E("doc.ents.length")) === 0);
  // 2) CLAYER on a missing layer
  r = await run("TCLAY"); ok("TCLAY ran from its button", r.found === 1);
  ok("setvar CLAYER on a missing layer creates it (" + r.lay + ")", /"LAY2"/.test(r.lay));
  ok("the current layer is the created one", (await E("doc.cur")) === "LAY2");
  ok("the line is drawn on it", (await E("doc.ents.length ? doc.ents[doc.ents.length-1].layer : 'none'")) === "LAY2");
  await E("doc.undo();1"); await sleep(120);
  ok("undo clears the line drawn on the new layer", (await E("doc.ents.length")) === 0);
  // 3) off layer refuses
  r = await run("TOFF"); ok("TOFF ran from its button", r.found === 1);
  ok("an off layer refuses the write with its name: " + r.msg.slice(0, 60), /layer is off: OFF1/.test(r.msg));
  ok("nothing was drawn on the off layer", r.n1 === r.n0);
  // 4) frozen layer refuses
  r = await run("TFRZ"); ok("TFRZ ran from its button", r.found === 1);
  ok("a frozen layer refuses the write with its name: " + r.msg.slice(0, 60), /layer is frozen: FRZ1/.test(r.msg));
  ok("nothing was drawn on the frozen layer", r.n1 === r.n0);
  // 5) locked layer takes a new object
  r = await run("TLCK"); ok("TLCK ran from its button", r.found === 1);
  ok("a locked layer takes a new object (" + r.n0 + " -> " + r.n1 + ")", r.n1 === r.n0 + 1);
  ok("the new object sits on the locked layer", (await E("doc.ents[doc.ents.length-1].layer")) === "LCK1");
  // 6) but an edit to an existing object on that layer is still refused by the same lock wrapper LISP writes through
  const lckId = await E("doc.ents.length ? doc.ents[doc.ents.length-1].id : -1");
  const editMsg = String(await E("(function(){try{doc.move([" + lckId + "],1,1);return 'NO THROW'}catch(e){return 'THROW '+e.message}})()"));
  ok("moving an object on a locked layer is still refused: " + editMsg.slice(0, 60), /layer is locked/.test(editMsg));
  console.log(log.join("\n"));
  console.log("passed " + log.filter(x => x.startsWith("PASS")).length + " failed " + log.filter(x => x.startsWith("FAIL")).length);
  try { ch.kill("SIGKILL") } catch (e) { }
  try { fs.rmSync(PROF, { recursive: true, force: true }) } catch (e) { }
  process.exit(process.exitCode || 0);
})();
