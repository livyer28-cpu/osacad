// RC77 (Telegram 95522023): the length lock belongs to the command box. An empty box means no lock, a
// number locks the next tap, and clearing the box releases it immediately and says so. He was left with
// a box he had emptied and a status line still claiming "الطول مقفول: 5".
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/proflen2_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21650", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21650/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const n = ++id; pend[n] = r; ws.send(JSON.stringify({ id: n, method: m, params: p })) });
  const ev = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value; };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1; };
  const boot = async () => {
    await send("Page.navigate", { url: URL }); await sleep(1200);
    await ev("localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_lang','ar')");
    await send("Page.navigate", { url: URL }); await sleep(1200);
    await ev("APP.doc.ents.length=0;APP.setTool('LINE');1"); await sleep(120);
  };
  const install = () => ev(`(() => {
    window.__t = {};
    window.__t.R = document.getElementById('cv').getBoundingClientRect();
    window.__t.tap = (x, y) => { const cv = document.getElementById('cv'); const o = { pointerId: 1, pointerType: 'touch', isPrimary: true, bubbles: true, clientX: window.__t.R.left + x, clientY: window.__t.R.top + y }; cv.dispatchEvent(new PointerEvent('pointerdown', o)); cv.dispatchEvent(new PointerEvent('pointerup', o)); };
    window.__t.box = v => { const c = document.getElementById('cmd'); c.value = v; c.dispatchEvent(new Event('input', { bubbles: true })); };
    window.__t.msg = () => document.getElementById('msg').textContent;
    window.__t.lastLen = () => { const e = APP.doc.ents.filter(x => x.t === 'LINE').pop(); return e ? +Math.hypot(e.b[0]-e.a[0], e.b[1]-e.a[1]).toFixed(6) : null; };
    window.__t.scale = () => APP.view().s;
    return 1; })()`);
  const tapAt = async (x, y) => { await ev(`window.__t.tap(${x},${y});1`); await sleep(150); };

  await boot(); await install();
  ok("box starts empty", (await ev("document.getElementById('cmd').value")) === "");
  ok("nothing claims a locked length at start (" + String(await ev("window.__t.msg()")).slice(0, 40) + ")", !/مقفول|locked/i.test(await ev("window.__t.msg()")));
  await tapAt(100, 500); await tapAt(200, 600);
  const s1 = await ev("window.__t.scale()"), l1 = await ev("window.__t.lastLen()");
  const want1 = +(Math.hypot(100, 100) / s1).toFixed(6);
  ok("with an empty box the segment ends at the finger (" + l1 + " vs finger " + want1 + ")", l1 != null && Math.abs(l1 - want1) < 0.01);

  await boot(); await install();
  await tapAt(100, 500);                     // first point, as he had when he typed the number
  await ev("window.__t.box('50');1"); await sleep(150);
  const m2 = String(await ev("window.__t.msg()"));
  ok("typing 50 says the length is locked and where it comes from (" + m2.slice(0, 60) + ")", /مقفول/.test(m2) && /50/.test(m2) && /خانة/.test(m2));
  await tapAt(300, 300);
  const l2 = await ev("window.__t.lastLen()");
  ok("the tap uses the typed length exactly (" + l2 + ")", l2 != null && Math.abs(l2 - 50) < 1e-6);
  await ev("window.__t.box('');1"); await sleep(150);
  const m3 = String(await ev("window.__t.msg()"));
  ok("clearing the box says the lock is released, at once (" + m3.slice(0, 60) + ")", /مش مقفول|not locked/i.test(m3) && !/الطول مقفول/.test(m3));
  await tapAt(100, 500); await tapAt(200, 600);
  const s2 = await ev("window.__t.scale()"), l3 = await ev("window.__t.lastLen()");
  const want2 = +(Math.hypot(100, 100) / s2).toFixed(6);
  ok("after clearing, the next segment ends at the finger, not at 50 (" + l3 + " vs finger " + want2 + ")", l3 != null && Math.abs(l3 - want2) < 0.01 && Math.abs(l3 - 50) > 1);
  ok("no lock is claimed while the box is empty (" + String(await ev("window.__t.msg()")).slice(0, 40) + ")", !/الطول مقفول/.test(await ev("window.__t.msg()")));
  ws.close(); ch.kill("SIGKILL");
})();
