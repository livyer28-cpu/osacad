// 0.31.225 (his request: «اقدر احدد المسافة مش اعرفها لو كاتب في شريط الاوامر... ولما اجى احدد المكان والاتجاه تظهر
// الزاوية عشان اعرف انا على الزاوية الصح»). Direct distance entry + the live angle. The tests drive the real canvas
// with mouse events at the same points a finger would touch, and read the app's own state.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_dde_" + process.pid, PORT = 21100 + (process.pid % 500), URL = "file://" + __dirname + "/cad.html";
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(200); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.text || ""); return r.result ? r.result.value : undefined; };
  const ok = (n, c, d) => { console.log((c ? "PASS " : "FAIL ") + n + (d ? " :: " + d : "")); if (!c) process.exitCode = 1; };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  await send("Page.navigate", { url: URL }); await sleep(900);
  await ev("localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('osacad_tour_v1','1')");
  await send("Page.navigate", { url: URL }); await sleep(1400);
  const mouse = (t, x, y) => send("Input.dispatchMouseEvent", { type: t, x, y, button: "left", clickCount: 1, pointerType: "mouse" });
  const click = async (x, y) => { await mouse("mousePressed", x, y); await mouse("mouseReleased", x, y); await sleep(60); };
  const move = async (x, y) => { await mouse("mouseMoved", x, y); await sleep(120); };
  await ev("setLang('ar')"); await ev("APP.fit()"); await sleep(300);
  const r = await ev("(()=>{const b=document.getElementById('cv').getBoundingClientRect();return [b.left,b.top,b.width,b.height]})()");
  const cx0 = r[0] + 110, cy0 = r[1] + 300;
  const setCmd = v => ev("(()=>{const i=document.getElementById('cmd');i.value=" + JSON.stringify(v) + ";i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()");

  // 1) the tool asks for the length in words
  await ev("APP.setTool('LINE')"); await sleep(150);
  const msg = await ev("document.getElementById('msg').textContent");
  // 0.31.225: the request is one line in the message card - a two-line card covered the point he was aiming at - and the
  // free-draw half of it lives in the command box placeholder, where it does not cover the drawing.
  ok("starting a length tool asks for the length in words", /اكتب الطول في شريط الأوامر/.test(String(msg)), msg);
  ok("the box itself says an empty box draws freely", (await ev("document.getElementById('cmd').placeholder")) === "اتركه فارغًا للرسم الحر");

  // 2) typed 5 + base point: the preview ends exactly 5 away, in the finger's direction
  await setCmd("5"); await click(cx0, cy0);
  ok("first tap sets the base point", (await ev("pts.length")) === 1);
  await move(cx0 + 120, cy0 - 120);                        // 45 degrees up-right
  const aim45 = JSON.parse(await ev("JSON.stringify({deg:aimDeg, p:aimedPoint(cursor), b:pts[0]})"));
  const len45 = Math.hypot(aim45.p[0] - aim45.b[0], aim45.p[1] - aim45.b[1]);
  ok("the preview is the typed length, not the finger distance", Math.abs(len45 - 5) < 1e-6, "len=" + len45);
  ok("the live angle reads 45 there", Math.abs(aim45.deg - 45) < 0.5, "deg=" + aim45.deg);

  // 3) an angle near a 15 degree step snaps to it
  const b0 = aim45.b;
  await move(cx0 + 140, cy0 - 135);                        // ~44 degrees: inside the 3 degree snap
  const near = JSON.parse(await ev("JSON.stringify({deg:aimDeg})"));
  ok("an angle within 3 degrees of a step snaps onto it", Math.abs(near.deg - 45) < 0.01, "deg=" + near.deg);
  await move(cx0 + 120, cy0 - 90);                         // ~36.8 degrees: no step nearby
  const free = JSON.parse(await ev("JSON.stringify({deg:aimDeg})"));
  ok("an angle away from a step is reported as it is", Math.abs(free.deg - 36.87) < 1, "deg=" + free.deg);

  // 4) the element is created at exactly the typed length
  await move(cx0 + 120, cy0 - 120); await click(cx0 + 120, cy0 - 120); await sleep(120);
  const line = JSON.parse(await ev("(()=>{const e=APP.doc.ents[APP.doc.ents.length-1];return JSON.stringify({t:e.t,a:e.a,b:e.b})})()"));
  const L = Math.hypot(line.b[0] - line.a[0], line.b[1] - line.a[1]);
  ok("the line is exactly 5 long", line.t === "LINE" && Math.abs(L - 5) < 1e-6, "len=" + L);

  // 5) an empty box means free drawing
  await ev("APP.setTool('LINE')"); await setCmd(""); await click(cx0, cy0 + 60);
  await move(cx0 + 60, cy0 + 60); await click(cx0 + 60, cy0 + 60); await sleep(120);
  const l2 = JSON.parse(await ev("(()=>{const e=APP.doc.ents[APP.doc.ents.length-1];return JSON.stringify({a:e.a,b:e.b})})()"));
  const L2 = Math.hypot(l2.b[0] - l2.a[0], l2.b[1] - l2.a[1]);
  ok("an empty box draws to the finger", L2 > 0.5 && Math.abs(L2 - 5) > 0.05, "len=" + L2);

  // 6) changing the tool empties the command bar
  await setCmd("7");
  await ev("APP.setTool('CIRCLE')"); await sleep(120);
  ok("changing the tool empties the command bar", (await ev("document.getElementById('cmd').value")) === "");

  // 7) a screenshot of the live angle for the record
  await ev("APP.setTool('LINE')"); await setCmd("5"); await click(cx0, cy0 - 120);
  await move(cx0 + 150, cy0 - 210); await sleep(200);
  const sh = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync("/downloads/dde-angle-0.31.225.png", Buffer.from(sh.result.data, "base64"));
  ok("the angle badge is drawn without an error", (await ev("typeof aimDeg")) === "number");
  await send("Browser.close").catch(() => { }); ch.kill(); process.exit(process.exitCode || 0);
})();
