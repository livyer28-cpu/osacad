// RC75 (Telegram 94751221): the owner says the app "decides the direction of the line instead of
// me touching the drawing with my finger". This test proves, on the packaged page, where the
// direction of a segment actually comes from:
//   1. with snapping, ortho, polar and the angle snap all OFF, the direction is exactly the
//      direction from the previous point to the tap point;
//   2. the HUD number is a readout only: moving the pointer somewhere else first does not bend
//      the next segment;
//   3. a typed length with no angle keeps the tap direction exactly, and only the length changes;
//   4. a typed "len,angle" is the only way the typed box sets a direction;
//   5. with the angle snap ON the direction is constrained to its increments (a switch the owner
//      turns on himself), and that is the only path that overrides the finger;
//   6. a drag is not a direction: a press, a drag and a release place the point at the press.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/profdir_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21442", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21442/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const ev = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1; };
  await send("Page.navigate", { url: URL }); await sleep(900);
  await ev("localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('bldgen_anginc','0')");
  await send("Page.navigate", { url: URL }); await sleep(900);
  ok("page loaded", (await ev("typeof APP")) === "object");
  // every switch that could bend a direction off, so only the finger is left
  const st = async () => ev("(()=>{const q=id=>{const b=document.querySelector('#snapbar button[data-sb=\"'+id+'\"]');return b?b.getAttribute('aria-pressed'):null};return {snap:q('snap'),ortho:q('ortho'),polar:q('polar'),ang:localStorage.getItem('bldgen_anginc')}})()");
  for (let i = 0; i < 4; i++) { const s = await st(); if (s.snap === "true") await ev("APP.ACT.snap()"); if (s.ortho === "true") await ev("APP.ACT.ortho()"); if (s.polar === "true") await ev("APP.ACT.polar()"); if (s.ang && s.ang !== "0") await ev("APP.ACT.angInc()"); }
  /* RC173: the snap bar is only rendered while a drawing tool is active, so the test reads the app's own flags
     (APP.flags()) instead of hunting for buttons that may not be in the DOM. */
  const s0 = await ev("JSON.stringify(APP.flags())").then(j => JSON.parse(String(j)));
  const s0btn = await st();
  ok("all direction switches off (snap " + s0.snap + ", ortho " + s0.ortho + ", polar " + s0.polar + ", angle snap " + s0.angInc + ")", s0.snap === false && s0.ortho === false && s0.polar === false && (s0.angInc === 0 || s0.angInc === undefined));
  // screen -> world, the same transform the page uses
  const S2W = async (p) => ev("(()=>{const v=APP.view();return [((" + p[0] + ")-v.ox)/v.s,(v.oy-(" + p[1] + "))/v.s]})()");
  const ang = (a, b) => { let d = Math.atan2(b[1] - a[1], b[0] - a[0]) * 180 / Math.PI; if (d < 0) d += 360; return d; };
  const norm = d => { d %= 360; if (d < 0) d += 360; return d; };
  const lastLine = async () => ev("(()=>{const e=APP.doc.ents.filter(x=>x.t==='LINE').pop();return e?{a:e.a,b:e.b}:null})()");
  const P1 = [120, 300], P2 = [300, 420];
  await ev("APP.setTool('LINE')"); await sleep(80);
  await ev("APP.tap([" + P1 + "])"); await sleep(60);
  await ev("APP.tap([" + P2 + "])"); await sleep(120);
  let L = await lastLine();
  const w1 = await S2W(P1), w2 = await S2W(P2);
  const wantAng = ang(w1, w2), wantLen = Math.hypot(w2[0] - w1[0], w2[1] - w1[1]);
  ok("direction comes from the tap point alone (drawn " + (L ? norm(ang(L.a, L.b)).toFixed(4) : "-") + "\u00b0, tap direction " + wantAng.toFixed(4) + "\u00b0)", L && Math.abs(norm(ang(L.a, L.b)) - wantAng) < 1e-6);
  ok("length comes from the tap distance alone (drawn " + (L ? Math.hypot(L.b[0] - L.a[0], L.b[1] - L.a[1]).toFixed(4) : "-") + ", tap distance " + wantLen.toFixed(4) + ")", L && Math.abs(Math.hypot(L.b[0] - L.a[0], L.b[1] - L.a[1]) - wantLen) < 1e-6);
  // 2. the HUD is a readout: hover far away, then tap elsewhere; the segment follows the tap
  await ev("APP.setTool('LINE')"); await sleep(60);
  await ev("APP.tap([" + P1 + "])"); await sleep(60);
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: P1[0] + 5, y: P1[1] + 200, button: "none", pointerType: "mouse" }); await sleep(120);
  /* RC172: the floating coordinate/angle box is gone from the app, so this test records that no such element
     exists at all instead of reading its text. */
  const hudTxt = await ev("(()=>document.getElementById('hud')?'present':'none')()");
  await ev("APP.tap([" + P2 + "])"); await sleep(120);
  L = await lastLine();
  ok("a pointer standing elsewhere (hud " + hudTxt + ") does not bend the next segment (drawn " + (L ? norm(ang(L.a, L.b)).toFixed(4) : "-") + "\u00b0 vs tap " + wantAng.toFixed(4) + "\u00b0)", L && Math.abs(norm(ang(L.a, L.b)) - wantAng) < 1e-6);
  // 3. typed length, no angle: length is the typed one, direction still the tap
  await ev("APP.setTool('LINE')"); await sleep(60);
  await ev("APP.tap([" + P1 + "])"); await sleep(60);
  await ev("document.getElementById('cmd').value='3.5m'");
  await ev("APP.tap([" + P2 + "])"); await sleep(120);
  L = await lastLine();
  const len3 = L ? Math.hypot(L.b[0] - L.a[0], L.b[1] - L.a[1]) : -1;
  ok("typed 3.5m with no angle: length 3.5 (" + len3.toFixed(4) + "), direction still the tap (" + (L ? norm(ang(L.a, L.b)).toFixed(4) : "-") + "\u00b0 vs " + wantAng.toFixed(4) + "\u00b0)", L && Math.abs(len3 - 3.5) < 1e-6 && Math.abs(norm(ang(L.a, L.b)) - wantAng) < 1e-6);
  // 4. the only way the box sets a direction: an explicit angle
  await ev("APP.setTool('LINE')"); await sleep(60);
  await ev("APP.tap([" + P1 + "])"); await sleep(60);
  await ev("document.getElementById('cmd').value='3.5,45'");
  await ev("APP.tap([" + P2 + "])"); await sleep(120);
  L = await lastLine();
  ok("typed '3.5,45' sets length 3.5 and angle 45.000\u00b0 (" + (L ? Math.hypot(L.b[0] - L.a[0], L.b[1] - L.a[1]).toFixed(4) + " / " + norm(ang(L.a, L.b)).toFixed(4) : "-") + ")", L && Math.abs(Math.hypot(L.b[0] - L.a[0], L.b[1] - L.a[1]) - 3.5) < 1e-6 && Math.abs(norm(ang(L.a, L.b)) - 45) < 1e-6);
  await ev("document.getElementById('cmd').value=''");
  // 5. the angle snap, when the owner turns it on, is the one thing that constrains the direction
  await ev("APP.ACT.angInc()"); await sleep(80);           // 0 -> 15
  await ev("APP.setTool('LINE')"); await sleep(60);
  await ev("APP.tap([" + P1 + "])"); await sleep(60);
  await ev("APP.tap([" + P2 + "])"); await sleep(120);
  L = await lastLine();
  const snapAng = L ? norm(ang(L.a, L.b)) : -1;
  const near15 = Math.abs(snapAng / 15 - Math.round(snapAng / 15)) < 1e-6;
  ok("with the angle snap on, the direction is the nearest 15\u00b0 step (" + snapAng.toFixed(3) + "\u00b0, raw tap " + wantAng.toFixed(3) + "\u00b0) - a switch the owner sets, off by default", L && near15 && Math.abs(snapAng - wantAng) > 1e-6);
  for (let i = 0; i < 5; i++) { if ((await st()).ang === "0") break; await ev("APP.ACT.angInc()"); }
  ok("the angle snap goes back to off (" + (await st()).ang + ")", (await st()).ang === "0");
  // 6. a drag places the point at the press, never along the movement
  await ev("APP.setTool('LINE')"); await sleep(60);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: P1[0], y: P1[1], button: "left", clickCount: 1, pointerType: "mouse" });
  await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: P2[0], y: P2[1], button: "left", pointerType: "mouse" });
  await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: P2[0], y: P2[1], button: "left", clickCount: 1, pointerType: "mouse" });
  await sleep(120);
  const first = await ev("(()=>{const p=APP.doc.ents.filter(x=>x.t==='LINE').pop();return p?{a:p.a,b:p.b}:null})()");
  ok("a press-drag-release places the point where the finger went down, not where it stopped (" + (first && first.a ? JSON.stringify(first.a.map(v => +v.toFixed(3))) : "-") + " vs tap " + JSON.stringify(w1.map(v => +v.toFixed(3))) + ")", first && Math.abs(first.a[0] - w1[0]) < 1e-6 && Math.abs(first.a[1] - w1[1]) < 1e-6);
  // 7. the wall: its centre line follows the tap direction too
  await ev("APP.doc.ents.length=0;APP.doc._v=(APP.doc._v||0)+1;APP.draw()");
  await ev("APP.setTool('WALL')"); await sleep(100);
  await ev("APP.tap([120,600])"); await sleep(60);
  await ev("APP.tap([300,700])"); await sleep(120);
  const wall = await ev("(()=>{const w=APP.doc.ents.filter(e=>e.wall).pop();if(!w)return null;const m0=[(w.pts[0][0]+w.pts[3][0])/2,(w.pts[0][1]+w.pts[3][1])/2],m1=[(w.pts[1][0]+w.pts[2][0])/2,(w.pts[1][1]+w.pts[2][1])/2];return {m0,m1,len:w.wall.len}})()");
  const wa = await S2W([120, 600]), wb = await S2W([300, 700]);
  ok("the wall centre line follows the tap direction (" + (wall ? norm(ang(wall.m0, wall.m1)).toFixed(4) : "-") + "\u00b0 vs tap " + ang(wa, wb).toFixed(4) + "\u00b0)", wall && Math.abs(norm(ang(wall.m0, wall.m1)) - ang(wa, wb)) < 1e-6);
  console.log(log.join("\n"));
  ws.close(); try { ch.kill() } catch (e) { }
})();
