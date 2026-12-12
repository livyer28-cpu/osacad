// RC75 (Telegram 94753122): the live HUD. Two defects from his phone screenshot:
//   a) the box was clipped by the screen edge, so only the tail of the value showed;
//   b) it read 0.0 deg while the wall ran down the screen.
// This test renders the HUD near each of the four edges at two zoom levels and asserts the whole
// box is inside the viewport and clear of the command row, then checks the angle for east, west,
// up and down, and that a pick on the previous point hides the box instead of showing 0.0 deg.
// Convention: 0 deg = east, counter-clockwise positive, 0 to 360, measured from the last point.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/profhud2_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21443", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21443/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const ev = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/" + n, Buffer.from(r.result.data, "base64")); };
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1; };
  await send("Page.navigate", { url: URL }); await sleep(900);
  await ev("localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");
  await send("Page.navigate", { url: URL }); await sleep(900);
  ok("page loaded", (await ev("typeof APP")) === "object");
  const move = (x, y) => send("Input.dispatchMouseEvent", { type: "mouseMoved", x, y, button: "none", pointerType: "mouse" });
  const R = await ev("(()=>{const b=document.getElementById('cv').getBoundingClientRect();return {l:b.left,t:b.top,w:b.width,h:b.height,vw:innerWidth,vh:innerHeight}})()");
  // the HUD's own rectangle against the viewport and the command row
  const hud = async () => ev("(()=>{const h=document.getElementById('hud');if(!h||h.style.display==='none')return {shown:false};const r=h.getBoundingClientRect(),c=document.getElementById('cmd').getBoundingClientRect();return {shown:true,txt:h.textContent,x:r.left,y:r.top,r:r.right,b:r.bottom,vw:innerWidth,vh:innerHeight,cmdTop:c.top}})()");
  const inside = h => h.shown && h.x >= 0 && h.y >= 0 && h.r <= h.vw && h.b <= h.vh;
  await ev("APP.setTool('LINE')"); await sleep(80);
  // a base point in the middle, so the HUD has something to measure from
  await ev("APP.tap([200,400])"); await sleep(80);
  const zooms = [{ name: "fit", s: null }, { name: "zoomed in 4x", s: 80 }];
  for (const z of zooms) {
    if (z.s) { await ev("(()=>{const v=APP.view();v.s=" + z.s + ";APP.draw();return v.s})()"); await sleep(120); }
    const zs = await ev("APP.view().s");
    const pts = [
      { n: "left edge", x: R.l + 3, y: R.t + 300 },
      { n: "right edge", x: R.l + R.w - 3, y: R.t + 320 },
      { n: "top edge", x: R.l + 200, y: R.t + 2 },
      { n: "bottom edge", x: R.l + 210, y: R.t + R.h - 6 }
    ];
    for (const p of pts) {
      await move(p.x, p.y); await sleep(140);
      const h = await hud();
      ok("HUD fully inside the viewport at the " + p.n + " (scale " + zs + ", box " + (h.shown ? [Math.round(h.x), Math.round(h.y), Math.round(h.r), Math.round(h.b)].join(",") : "-") + ", viewport " + R.vw + "x" + R.vh + ")", inside(h));
      ok("HUD clear of the command row at the " + p.n + " (box bottom " + (h.shown ? Math.round(h.b) : "-") + " vs command top " + (h.shown ? Math.round(h.cmdTop) : "-") + ")", h.shown && h.b <= h.cmdTop);
    }
  }
  // the angle: from the last point (200,400) towards each of the four directions
  await ev("(()=>{const v=APP.view();v.s=20;APP.draw();return 1})()"); await sleep(100);
  const dirs = [
    { n: "east", x: 200 + 160, y: 400, want: "0.0" },
    { n: "west", x: 200 - 160, y: 400, want: "180.0" },
    { n: "up", x: 200, y: 400 - 160, want: "90.0" },
    { n: "down", x: 200, y: 400 + 160, want: "270.0" }
  ];
  for (const d of dirs) {
    await move(R.l + d.x, R.t + d.y); await sleep(150);
    const h = await hud();
    ok("the HUD reads " + d.want + " deg going " + d.n + " (" + (h.shown ? h.txt : "(hidden)") + ")", h.shown && h.txt.trim().endsWith(d.want + "\u00b0"));
  }
  await shot("hud-down-270.png");
  // a pick on the previous point has no direction: the box goes away instead of reading 0.0
  await move(R.l + 200, R.t + 400); await sleep(150);
  const h0 = await hud();
  ok("a pick on the previous point hides the HUD instead of showing 0.0 deg (" + (h0.shown ? h0.txt : "hidden") + ")", !h0.shown);
  // and the wall: the readout follows the centre line of the segment being drawn
  await ev("APP.setTool('WALL')"); await sleep(100);
  await ev("APP.tap([160,300])"); await sleep(80);
  await move(R.l + 160, R.t + 520); await sleep(150);
  const hw = await hud();
  ok("while drawing a wall the HUD reads 270.0 deg down the screen (" + (hw.shown ? hw.txt : "(hidden)") + ")", hw.shown && hw.txt.trim().endsWith("270.0\u00b0"));
  console.log(log.join("\n"));
  ws.close(); try { ch.kill() } catch (e) { }
})();
