// Osama's item 7: before any LISP program runs, the layers it may work on are chosen («تحديد الكل» / «إلغاء الكل»),
// and the program works on the chosen layers only. This test proves an entity on an excluded layer is not touched.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_lp_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
const PROG = ['(defun c:tdelall ( / s i ) (setq s (ssget "X")) (if s (progn (setq i 0) (while (< i (sslength s)) (entdel (ssname s i)) (setq i (1+ i))))))',
              '(defun c:tdrawone () (command "LINE" (list 0 0) (list 3 3) ""))'].join("\n");
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21101", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21101/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 1, mobile: true });
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync((process.env.SHOTDIR || "/tmp/") + n, Buffer.from(r.result.data, "base64")); };
  const log = [], ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.navigate", { url: URL }); await sleep(1000);
  await E("localStorage.clear();localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));window.AndroidBridge={edition:()=>'full',deviceId:()=>'A1',licRead:()=>'',licWrite:()=>1,trialSync:()=>1,trialIntegrity:()=>'1',toast:()=>1,lang:()=>'ar'};1");
  await send("Page.navigate", { url: URL }); await sleep(900);
  await E("(()=>{const st=document.createElement('style');st.textContent='#tourcard,#tourring,#coach{display:none !important}';document.head.appendChild(st);1})()");
  await E('setLang("ar")');
  // two layers, one line each
  await E("(()=>{const D=doc;D.ents.length=0;D.undoS=[];D.layers={0:{color:7},A:{color:3},B:{color:5}};D.cur='A';D.add({t:'LINE',a:[0,0],b:[5,0],layer:'A'});D.add({t:'LINE',a:[0,2],b:[5,2],layer:'B'});return D.ents.length})()");
  await E("APP.ACT.lisp();1"); await sleep(150);
  await E("document.getElementById('lisp_ta').value=" + JSON.stringify(PROG) + ";document.getElementById('lisp_paste').click();1"); await sleep(250);
  ok("the test program is loaded", (await E("JSON.stringify(lispI.commands())")).includes("TDELALL"));

  const openPick = async cmd => { await E("(()=>{try{lispRun('" + cmd + "');return 1}catch(e){return 'ERR '+e.message}})()"); await sleep(400); return E("(()=>{const w=document.getElementById('wiz');return w?w.getAttribute('data-ver'):'none'})()"); };
  const layerRows = async () => JSON.parse(await E("JSON.stringify([...document.querySelectorAll('#wiz label')].map(l=>{const n=l.querySelector('span[data-layer]');return {t:n?n.dataset.layer:'',on:l.querySelector('input').checked}}))"));

  ok("the layer screen opens before the program runs", (await openPick("TDELALL")) === "layerspick");
  const rows = await layerRows();
  ok("every layer of the drawing is listed with its own box (" + rows.map(r => r.t).join(",") + ")", rows.length === 3 && rows.every(r => r.on));
  ok("it has Select all, Clear all, Run and Cancel", (await E("['lp_all','lp_none','lp_run','lp_cancel'].every(i=>!!document.getElementById(i))")) === true);
  ok("the counter says how many are chosen: " + (await E("document.getElementById('lp_count').textContent")), /3/.test(await E("document.getElementById('lp_count').textContent")));
  await shot("layerpick-ar.png");

  // clear all, then check only layer A
  // search box: a drawing with many layers is filtered, and Select all acts on the visible rows
  { const many = await E("(()=>{for(let i=0;i<40;i++)doc.layers['L'+i]={color:7};return Object.keys(doc.layers).length})()");
    await E("document.getElementById('lp_cancel').click();1"); await sleep(200);
    ok("the screen lists every layer of a big drawing (" + many + ")", (await openPick("TDRAWONE")) === "layerspick" && (await layerRows()).length === many);
    ok("it has a search box", (await E("!!document.getElementById('lp_q')")) === true);
    await E("(()=>{const q=document.getElementById('lp_q');q.value='L3';q.dispatchEvent(new Event('input',{bubbles:true}));1})()"); await sleep(150);
    const vis = (await layerRows()).filter(r => r.on !== undefined);
    const shown = await E("JSON.stringify([...document.querySelectorAll('#wiz label')].filter(l=>l.style.display!=='none').length)");
    ok("typing narrows the list to the matching layers (" + shown + " of " + many + ")", shown >= 1 && shown < many);
    await E("(()=>{const q=document.getElementById('lp_q');q.value='zzzz';q.dispatchEvent(new Event('input',{bubbles:true}));1})()"); await sleep(150);
    ok("a search with no match says so", (await E("getComputedStyle(document.getElementById('lp_empty')).display")) !== "none");
    await E("(()=>{const q=document.getElementById('lp_q');q.value='';q.dispatchEvent(new Event('input',{bubbles:true}));1})()"); await sleep(120);
    ok("clearing the search brings every layer back", (await E("[...document.querySelectorAll('#wiz label')].filter(l=>l.style.display!=='none').length")) === many);
    await E("document.getElementById('lp_cancel').click();1"); await sleep(200);
    await openPick("TDELALL"); }
  await E("document.getElementById('lp_none').click();1"); await sleep(120);
  ok("Clear all unchecks every layer", (await layerRows()).every(r => !r.on));
  await E("(()=>{const l=[...document.querySelectorAll('#wiz label')].find(x=>x.querySelector('span[data-layer=\"A\"]'));l.querySelector('input').click();1})()"); await sleep(120);
  await E("document.getElementById('lp_run').click();1"); await sleep(900);
  const after = JSON.parse(await E("JSON.stringify(doc.ents.map(e=>e.layer))"));
  ok("the program erased what was on the chosen layer A", !after.includes("A"));
  ok("the line on the excluded layer B is untouched (" + after.join(",") + ")", after.includes("B") && after.length === 1);

  // cancel: nothing runs, nothing changes
  const n0 = await E("doc.ents.length");
  ok("the layer screen opens again for the next run", (await openPick("TDRAWONE")) === "layerspick");
  await E("document.getElementById('lp_cancel').click();1"); await sleep(500);
  ok("Cancel runs nothing and leaves the drawing alone", (await E("doc.ents.length")) === n0 && !(await E("!!document.getElementById('wiz')")));
  ok("it says why nothing ran: " + (await E("document.getElementById('msg').textContent")).slice(0, 60), /لم يتم التشغيل/.test(await E("document.getElementById('msg').textContent")));

  // with no layer chosen the run button refuses
  await openPick("TDRAWONE"); await E("document.getElementById('lp_none').click();1"); await sleep(100);
  await E("document.getElementById('lp_run').click();1"); await sleep(150);
  ok("Run with nothing chosen is refused with a message", /طبقة/.test(await E("document.getElementById('lp_msg').textContent")) && (await E("!!document.getElementById('wiz')")) === true);
  await E("document.getElementById('lp_cancel').click();1"); await sleep(300);

  console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
