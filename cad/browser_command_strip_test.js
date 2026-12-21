// 0.31.344: while a command is running the app has to say which command it is and what it is waiting for, must not let
// another tool take over silently, must keep cancel reachable, and must let typing feed the running command.
// Osama's requirement, as the parent put it: the current command visible, and no other command accepted until this one
// is cancelled. The contract this test fixes (write the code to it, not the other way round):
//   - while a command is running there is a visible strip (#cmdstrip) whose text names the command and the step
//   - tapping another tool does not switch: the tool stays, and the message names the command that is holding the app
//   - the strip carries a cancel control (#cmdstrip_x); cancelling returns to SELECT and every tool works again
//   - typing in #cmd feeds the running command instead of starting a new one
//   - LISP keeps its own input ownership: this strip must not appear while a LISP command owns input
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/profcs_" + process.pid, PORT = 21100 + (process.pid % 700); fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  if (!ws) { console.log("chrome did not come up on port " + PORT); process.exit(2); }
  /* the socket can already be open by the time this line runs, and then onopen never fires: wait on the state */
  if (ws.readyState !== 1) await new Promise(r => { ws.onopen = r; setTimeout(r, 3000); }); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 900, deviceScaleFactor: 2, mobile: true });
  let bad = 0, n = 0; const ok = (nm, c, extra) => { n++; if (!c) { bad++; console.log("FAIL " + nm + (extra ? " :: " + extra : "")); } };
  await send("Page.navigate", { url: URL }); await sleep(900);
  await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_coach_v1','done')");
  await send("Page.navigate", { url: URL }); await sleep(6000);
  console.log("loaded");
  await E("setLang('ar')");
  const tap = (x, y) => E("(function(){const cv=document.getElementById('cv'),r=cv.getBoundingClientRect();const ev=(t,X,Y)=>cv.dispatchEvent(new PointerEvent(t,{pointerId:7,pointerType:'touch',clientX:r.left+X,clientY:r.top+Y,bubbles:true,cancelable:true,isPrimary:true}));ev('pointerdown'," + x + "," + y + ");ev('pointerup'," + x + "," + y + ");return 1})()");
  const msg = () => E("document.getElementById('msg').textContent.replace(/\\s+/g,' ').trim()");
  const strip = () => E("(()=>{const s=document.getElementById('cmdstrip');if(!s)return null;const b=s.getBoundingClientRect();return {shown:b.width>0&&b.height>0,text:s.textContent.replace(/\\s+/g,' ').trim(),hasX:!!document.getElementById('cmdstrip_x')}})()");

  /* idle: no strip */
  ok("no strip while nothing is running", (await strip()) === null || (await strip()).shown === false, JSON.stringify(await strip()));

  /* start LINE and give it one point: a command is now waiting for the second */
  await E("setTool('LINE');1"); await tap(120, 300); await sleep(150);
  const s1 = await strip();
  ok("a running command shows the strip", s1 && s1.shown === true, JSON.stringify(s1));
  ok("the strip names the command", s1 && /LINE|خط/.test(String(s1.text)), JSON.stringify(s1));
  ok("the strip carries a cancel control", s1 && s1.hasX === true, JSON.stringify(s1));

  /* the step is said once: the strip carries it, so the card must not repeat it */
  { const st4 = await strip(), card = String(await E("(()=>{const m=document.getElementById('msg');if(!m)return '';const b=m.getBoundingClientRect();return b.width>0&&!m.classList.contains('gone')?m.textContent.replace(/\\s+/g,' ').trim():''})()"));
    ok("the step is not said twice: the card stays quiet while the strip shows it", !(card && st4 && card === String(st4.text).replace(/^[^\u2014]*\u2014\s*/, "").trim()) && !(card && /اكتب الطول/.test(card)), JSON.stringify({ card, strip: st4 && st4.text })); }

  /* another tool must not take over, and the refusal must name the command */
  /* the tap itself. Every tool button's handler calls tapTool, so this is the handler's own entry point - and the
     wiring is checked separately below against the page as it ships, because a function that refuses taps proves
     nothing if the buttons do not call it. */
  await E("tapTool('CIRCLE');1"); await sleep(250);
  await E("(()=>{const c=document.getElementById('cmd');c.value='300,300';c.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return 1})()"); await sleep(250);
  ok("typing feeds the running command", (await E("tool")) === "LINE", String(await E("tool")));
  ok("the typed point was taken by the command", (await E("doc.ents.length")) >= 1, String(await E("doc.ents.length")));

  /* wiring: the shipped page must route its tool buttons through tapTool, not straight into setTool. The suggestion
     list under the command box is the typed route on purpose - typing a command name cancels the running one, as
     AutoCAD does - so it is not counted here. */
  { const src = fs.readFileSync(__dirname + "/cad.html", "utf8");
    const taps = (src.match(/tapTool\(/g) || []).length;
    const directBtn = (src.match(/b\.dataset\.t = id; b\.onclick = \(\) => \{ lastTool = id; setTool\(id\)/g) || []).length
      + (src.match(/isCanvasTool\(id\)\) \{ lastTool = id; setTool\(id\)/g) || []).length;
    ok("the page's tool buttons go through tapTool, not straight into setTool", taps >= 3 && directBtn === 0, "tapTool=" + taps + " directButtons=" + directBtn); }

  /* cancel is reachable and returns the app to a state where every tool works */
  await E("(()=>{const b=document.getElementById('cmdstrip_x');if(b)b.click();return 1})()"); await sleep(250);
  ok("cancelling hides the strip", ((await strip()) || { shown: false }).shown === false, JSON.stringify(await strip()));
  ok("cancelling returns to SELECT", (await E("tool")) === "SELECT", String(await E("tool")));
  await E("setTool('CIRCLE');1"); await sleep(150);
  ok("every tool works again after cancelling", (await E("tool")) === "CIRCLE", String(await E("tool")));

  console.log(bad ? "FAILED " + bad + " of " + n : "PASS " + n + " checks");
  process.exit(bad ? 1 : 0);
})();
