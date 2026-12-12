// RC74x (Telegram 94729395): live length/angle HUD and angle snap while a draw command waits
// for a point, plus typed length[,angle]. Also measures what the HUD costs per pointer move.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/profhud_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21119", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21119/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const ev = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync((process.env.SHOTDIR || "/tmp/") + n, Buffer.from(r.result.data, "base64")); };
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1; };
  await send("Page.navigate", { url: URL }); await sleep(900);
  await ev("localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");
  await send("Page.navigate", { url: URL }); await sleep(900);
  const mouse = (t, x, y) => send("Input.dispatchMouseEvent", { type: t, x, y, button: "left", clickCount: 1, pointerType: "mouse" });
  const click = async (x, y) => { await mouse("mousePressed", x, y); await mouse("mouseReleased", x, y); };
  ok("page loaded", (await ev("typeof APP")) === "object");
  const R = await ev("(()=>{const b=document.getElementById('cv').getBoundingClientRect();return [b.left,b.top,b.width,b.height]})()");
  await ev("APP.setTool('LINE')");
  await click(R[0] + 80, R[1] + 500);
  await mouse("mouseMoved", R[0] + 240, R[1] + 340); await sleep(120);
  const hud = await ev("(()=>{const h=document.getElementById('hud');if(!h)return null;const r=h.getBoundingClientRect();return {t:h.textContent,d:getComputedStyle(h).display,x:r.left,y:r.top,w:r.width,h:r.height,right:r.right}})()");
  ok("HUD appears while LINE waits for the second point (" + (hud && hud.t) + ")", hud && hud.d === "block" && /^\d+\.\d{3}\s+\d+\.\d°$/.test(hud.t));
  const dist = await ev("(()=>{const h=document.getElementById('hud').getBoundingClientRect();return [h.left,h.top,h.width,h.height]})()");
  ok("HUD sits next to the finger, not on it", Math.abs(dist[0] - (R[0] + 240)) < 120 && Math.abs(dist[1] - (R[1] + 340)) < 120);
  await shot("hud-live.png");

  // angle snap: cycle to 45 and check the readout is a multiple of 45
  await ev("ACT.angInc()"); await ev("ACT.angInc()"); await ev("ACT.angInc()");   // 0 -> 15 -> 30 -> 45
  const inc = await ev("(()=>{const b=[...document.querySelectorAll('#snapbar button')].find(x=>x.id==='snapbar_anginc'||/Angle|قفل/.test(x.textContent));return b?b.textContent:'none'})()");
  await mouse("mouseMoved", R[0] + 300, R[1] + 400); await sleep(120);
  const h2 = await ev("document.getElementById('hud').textContent");
  const ang = parseFloat(h2.split(/\s+/)[1]);
  ok("angle snap 45 snaps the direction (" + h2 + ")", Math.abs(ang % 45) < 0.05 || Math.abs((ang % 45) - 45) < 0.05);
  ok("snap bar shows the increment (" + inc + ")", /45/.test(String(inc)));

  // near the right edge the HUD flips so it stays on screen
  await mouse("mouseMoved", R[0] + R[2] - 6, R[1] + 300); await sleep(120);
  const hudR = await ev("(()=>{const h=document.getElementById('hud').getBoundingClientRect();return [h.right,h.top,h.bottom]})()");
  ok("near the right edge the HUD flips inside the canvas", hudR[0] <= R[0] + R[2] - 2);

  // typed length then angle locks both
  await ev("document.getElementById('cmd').value='3.5,45'");
  await click(R[0] + 380, R[1] + 200); await sleep(120);
  const seg = await ev("(()=>{const e=APP.doc.ents.filter(e=>e.t==='LINE').pop();return e?[e.a,e.b,Math.hypot(e.b[0]-e.a[0],e.b[1]-e.a[1]),Math.atan2(e.b[1]-e.a[1],e.b[0]-e.a[0])*180/Math.PI]:null})()");
  ok("typed 3.5,45 draws a 3.5 long line at 45 deg (len " + (seg && seg[2].toFixed(3)) + ", ang " + (seg && seg[3].toFixed(2)) + ")",
     seg && Math.abs(seg[2] - 3.5) < 0.001 && Math.abs(seg[3] - 45) < 0.01);

  // his exact state: LINE active, a point placed, 50 typed in the command box -> the HUD
  // must show the locked 50 and the direction the next tap would take
  await ev("APP.setTool('LINE')");
  await click(R[0] + 90, R[1] + 620);
  await ev("document.getElementById('cmd').value='50'");
  await mouse("mouseMoved", R[0] + 300, R[1] + 430); await sleep(150);
  const h3 = await ev("document.getElementById('hud').textContent");
  ok("typed 50 shows as the locked length in the HUD (" + h3 + ")", /^50\.000 \*\s+\d+\.\d\u00b0$/.test(h3));
  await shot("hud-typed50.png");

  // his exact bug (Telegram 94737188): a bare 50 in the box, then a canvas tap, with no
  // تنفيذ press at all -> the line must be 50 long, direction from the tap
  await ev("APP.setTool('LINE')");
  await click(R[0] + 120, R[1] + 600);
  await ev("document.getElementById('cmd').value='50'");
  await click(R[0] + 330, R[1] + 470); await sleep(150);
  const s50 = await ev("(()=>{const e=APP.doc.ents.filter(e=>e.t==='LINE').pop();return [Math.hypot(e.b[0]-e.a[0],e.b[1]-e.a[1]),Math.atan2(e.b[1]-e.a[1],e.b[0]-e.a[0])*180/Math.PI]})()");
  ok("bare 50 + tap draws 50 with no run press (len " + s50[0].toFixed(3) + ", ang " + s50[1].toFixed(1) + ")", Math.abs(s50[0] - 50) < 0.001);
  // same with a unit
  await ev("APP.setTool('LINE')");
  await click(R[0] + 120, R[1] + 560);
  await ev("document.getElementById('cmd').value='3.5m'");
  await click(R[0] + 300, R[1] + 470); await sleep(150);
  const s35 = await ev("(()=>{const e=APP.doc.ents.filter(e=>e.t==='LINE').pop();return Math.hypot(e.b[0]-e.a[0],e.b[1]-e.a[1])})()");
  ok("3.5m + tap draws 3.5 drawing units (len " + s35.toFixed(3) + ")", Math.abs(s35 - 3.5) < 0.001);

  // cost per pointer move
  await ev("window.__hudMs={n:0,sum:0,max:0}");
  const t0 = Date.now();
  for (let i = 0; i < 60; i++) await mouse("mouseMoved", R[0] + 100 + i * 2, R[1] + 380);
  const wall = (Date.now() - t0) / 60;
  const q = await ev("window.__hudMs");
  ok("HUD cost per move: " + (q.sum / Math.max(1, q.n)).toFixed(3) + " ms avg, " + q.max.toFixed(2) + " ms max, " + wall.toFixed(1) + " ms per dispatched move end to end",
     q.n > 20 && q.sum / q.n < 1.0);
  await shot("hud-after.png");
  console.log(log.join("\n"));
  ws.close(); try { ch.kill() } catch (e) { }
})();
