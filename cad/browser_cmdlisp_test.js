// RC75 (Telegram 94973637): a LISP form typed in the command bar must reach the LISP engine.
// Before this fix every parenthesised form was handed to the CAD command parser and came back as
// "unknown command: (PRINC". A command defined through the engine must still run by its bare name.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/profcl_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21491", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21491/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const n = ++id; pend[n] = r; ws.send(JSON.stringify({ id: n, method: m, params: p })) });
  const ev = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1; };
  await send("Page.navigate", { url: URL }); await sleep(800); await E("window.__lispPickAll=1;1");
  await ev("localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");
  await send("Page.navigate", { url: URL }); await sleep(1100); await E("window.__lispPickAll=1;1");
  const type = async (v) => { await ev("(()=>{const c=document.getElementById('cmd');c.focus();c.value=" + JSON.stringify(v) + ";c.dispatchEvent(new Event('input',{bubbles:true}));return c.value})()"); await ev("document.getElementById('run').click()"); await sleep(350); return await ev("document.getElementById('msg').textContent"); };
  let m = await type('(princ "hi")');
  ok("a LISP form in the box runs instead of being read as a CAD command (" + JSON.stringify(m) + ")", !/أمر مش معروف|unknown command/i.test(m) && /hi/.test(m));
  m = await type('(setq xyz 5)');
  ok("a setq form runs without an error (" + JSON.stringify(m) + ")", !/أمر مش معروف|unknown command|error/i.test(m));
  m = await type('(princ (/ 1 0))');
  ok("a LISP error is reported in the message bar, not as an unknown command (" + JSON.stringify(m) + ")", !/أمر مش معروف|unknown command/i.test(m) && m.length > 0);
  m = await type('(defun c:zzz () (princ "ran-zzz"))');
  ok("a command defined through the engine loads (" + JSON.stringify(m) + ")", !/أمر مش معروف|unknown command/i.test(m));
  m = await type('ZZZ');
  ok("that command then runs by its bare name, the loaded-.lsp case (" + JSON.stringify(m) + ")", /ran-zzz/.test(m));
  m = await type('NOSUCHTOOL');
  ok("an unknown bare name still says there is no such tool (" + JSON.stringify(m) + ")", /مفيش أداة|no tool/i.test(m));
  // a drawing change from the box: the engine must really be drawing
  const n0 = await ev("APP.doc.ents.length");
  await type('(entmake (list (cons 0 "LINE") (cons 10 (list 0.0 0.0 0.0)) (cons 11 (list 2.0 0.0 0.0))))');
  const n1 = await ev("APP.doc.ents.length");
  ok("a form typed in the box can draw (" + n0 + " -> " + n1 + " entities)", n1 === n0 + 1);
  // a LISP command whose name an app tool already uses: told, not silently shadowed, and reachable
  await type('(defun c:WALL () (princ "lisp-wall-ran"))');
  m = await type('WALL');
  ok("typing WALL with a LISP WALL defined says the name is taken by the app tool (" + JSON.stringify(m) + ")", /LISP:WALL/.test(m) && /محجوز|taken/.test(m));
  m = await type('LISP:WALL');
  ok("LISP:WALL runs the LISP command instead (" + JSON.stringify(m) + ")", /lisp-wall-ran/.test(m));
  m = await type('LISP:NOSUCH');
  ok("LISP: with an undefined name says so (" + JSON.stringify(m) + ")", /NOSUCH/.test(m) && !/أمر مش معروف/.test(m));
  console.log(log.join("\n"));
  ws.close(); try { ch.kill() } catch (e) { }
})();
