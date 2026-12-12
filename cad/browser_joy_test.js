// RC75 (Telegram 94749285): JOYSTICK cursor for drawing - the walking stick from the virtual office,
// reused here. Checks the dead zone and the speed curve, that a pushed stick moves the crosshair and
// nothing else, that a tap places the point exactly at the crosshair, that the stick stays out of the
// way when hidden, and that a second finger ends the stick instead of fighting the pinch.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/profjoy_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21445", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21445/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const ev = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/" + n, Buffer.from(r.result.data, "base64")); };
  const log = []; const ok=(n,c)=>{ console.log((c?"PASS ":"FAIL ")+n);log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1; };
  await send("Page.navigate", { url: URL }); await sleep(900);
  await ev("localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.removeItem('bldgen_joy');localStorage.removeItem('bldgen_joypos')");
  await send("Page.navigate", { url: URL }); await sleep(900);
  ok("page loaded", (await ev("typeof APP")) === "object");
  const R = await ev("(()=>{const b=document.getElementById('cv').getBoundingClientRect();return {l:b.left,t:b.top,w:b.width,h:b.height}})()");
  // touch events the page sees exactly as a finger's
  const touch = (type, x, y, pid) => ev("(()=>{const cv=document.getElementById('cv');cv.dispatchEvent(new PointerEvent('" + type + "',{pointerId:" + pid + ",pointerType:'touch',isPrimary:" + (pid === 1) + ",clientX:" + x + ",clientY:" + y + ",bubbles:true,cancelable:true}));return 1})()");
  const S2W = async (p) => ev("(()=>{const v=APP.view();return [((" + p[0] + ")-v.ox)/v.s,(v.oy-(" + p[1] + "))/v.s]})()");
  // 1. the curve and the dead zone
  const curve = await ev("(()=>{const f=APP.joySpeed;return [0,2,3,9,20,35,52].map(d=>+f(d).toFixed(2))})()");
  ok("dead zone is 2 px, too small to feel, and the first millimetre only creeps (" + JSON.stringify(curve.slice(0, 3)) + ")", curve[0] === 0 && curve[1] === 0 && curve[2] > 0 && curve[2] < 30);
  ok("speed rises with the push and reaches 900 px/s at the 52 px rim (" + JSON.stringify(curve) + ")", curve[3] > 0 && curve[4] > curve[3] && curve[5] > curve[4] && curve[6] > curve[5] && Math.abs(curve[6] - 900) < 1e-6);
  // 2. hidden by default: a tap places the point where the finger is
  ok("the stick is off by default", (await ev("APP.joy.on")) === false);
  await ev("APP.setTool('LINE')"); await sleep(80);
  await touch("pointerdown", R.l + 150, R.t + 300, 1); await touch("pointerup", R.l + 150, R.t + 300, 1); await sleep(100);
  await touch("pointerdown", R.l + 260, R.t + 300, 1); await touch("pointerup", R.l + 260, R.t + 300, 1); await sleep(140);
  let L = await ev("(()=>{const e=APP.doc.ents.filter(x=>x.t==='LINE').pop();return e?{a:e.a,b:e.b}:null})()");
  const wA = await S2W([150, 300]), wB = await S2W([260, 300]);
  ok("with the stick hidden a tap still places the point under the finger (" + (L ? JSON.stringify(L.b.map(v => +v.toFixed(3))) : "-") + " vs " + JSON.stringify(wB.map(v => +v.toFixed(3))) + ")", L && Math.abs(L.b[0] - wB[0]) < 1e-6 && Math.abs(L.b[1] - wB[1]) < 1e-6);
  // 3. the switch in the snap bar
  await ev("APP.ACT.joy()"); await sleep(120);
  const btn = await ev("(()=>{const b=document.querySelector('#snapbar button[data-sb=\"joy\"]');return b?{pressed:b.getAttribute('aria-pressed'),txt:b.textContent}:null})()");
  ok("the snap bar carries a stick switch next to ortho and the angle snap (" + JSON.stringify(btn) + ")", btn && btn.pressed === "true");
  ok("the switch is remembered on the device", (await ev("localStorage.getItem('bldgen_joy')")) === "1");
  // 4. push the stick and watch the crosshair move; the drawing itself must not move
  const pos = await ev("APP.joy.pos"), x0 = await ev("APP.joy.x"), v0 = await ev("APP.view()");
  await ev("APP.setTool('LINE')"); await sleep(60);
  await touch("pointerdown", R.l + 150, R.t + 300, 1); await touch("pointerup", R.l + 150, R.t + 300, 1); await sleep(100);   // base point
  const x1 = (await ev("APP.joy.x")).slice();
  await touch("pointerdown", R.l + pos[0], R.t + pos[1], 2);
  await touch("pointermove", R.l + pos[0] + 40, R.t + pos[1], 2);
  const spd = await ev("APP.joy.speed");
  await sleep(320);
  await touch("pointerup", R.l + pos[0] + 40, R.t + pos[1], 2); await sleep(120);
  const x2 = (await ev("APP.joy.x")).slice();
  const v1 = await ev("APP.view()");
  ok("pushing the stick 40 px right moves the crosshair right (" + Math.round(x1[0]) + " -> " + Math.round(x2[0]) + ", speed " + spd.toFixed(0) + " px/s)", x2[0] > x1[0] + 4);
  ok("the view did not pan while the stick moved (" + JSON.stringify([v1.ox, v1.oy, v1.s]) + " vs " + JSON.stringify([v0.ox, v0.oy, v0.s]) + ")", v1.ox === v0.ox && v1.oy === v0.oy && v1.s === v0.s);
  ok("the stick lets go cleanly on release (drag " + (await ev("APP.joy.drag")) + ", knob " + JSON.stringify(await ev("APP.joy.knob")) + ")", (await ev("APP.joy.drag")) === false && Math.hypot(...(await ev("APP.joy.knob"))) === 0);
  // 5. a tap elsewhere places the point exactly at the crosshair
  const xNow = await ev("APP.joy.x");
  await touch("pointerdown", R.l + 60, R.t + 700, 1); await touch("pointerup", R.l + 60, R.t + 700, 1); await sleep(160);
  L = await ev("(()=>{const e=APP.doc.ents.filter(x=>x.t==='LINE').pop();return e?{a:e.a,b:e.b}:null})()");
  const wX = await S2W(xNow);
  const wF = await S2W([60, 700]);
  ok("a tap far from the stick places the point under the finger, not at the crosshair (" + (L ? JSON.stringify(L.b.map(v => +v.toFixed(4))) : "-") + " vs finger " + JSON.stringify(wF.map(v => +v.toFixed(4))) + ", crosshair was " + JSON.stringify(wX.map(v => +v.toFixed(4))) + ")", L && Math.abs(L.b[0] - wF[0]) < 1e-6 && Math.abs(L.b[1] - wF[1]) < 1e-6 && Math.hypot(L.b[0] - wX[0], L.b[1] - wX[1]) > 1e-3);
  // 6. typed length plus the stick: the segment length is the typed one, the direction the crosshair's
  await ev("APP.setTool('LINE')"); await sleep(60);
  await touch("pointerdown", R.l + 60, R.t + 700, 1); await touch("pointerup", R.l + 60, R.t + 700, 1); await sleep(100);
  await ev("document.getElementById('cmd').value='3.5m'");
  const xT = (await ev("APP.joy.x")).slice();
  await touch("pointerdown", R.l + 200, R.t + 200, 1); await touch("pointerup", R.l + 200, R.t + 200, 1); await sleep(160);
  const lenT = await ev("(()=>{const e=APP.doc.ents.filter(x=>x.t==='LINE').pop();return e?Math.hypot(e.b[0]-e.a[0],e.b[1]-e.a[1]):null})()");
  ok("typed 3.5m with the stick on draws exactly 3.5 (" + (lenT && lenT.toFixed(4)) + ")", lenT && Math.abs(lenT - 3.5) < 1e-6);
  await ev("document.getElementById('cmd').value=''");
  // 7. a second finger ends the stick instead of fighting the pinch
  const p2 = await ev("APP.joy.pos");
  await touch("pointerdown", R.l + p2[0], R.t + p2[1], 3);
  await touch("pointermove", R.l + p2[0] + 30, R.t + p2[1], 3);
  await touch("pointerdown", R.l + 250, R.t + 400, 4);
  await sleep(120);
  const dragAfter = await ev("APP.joy.drag");
  await touch("pointerup", R.l + 250, R.t + 400, 4); await touch("pointerup", R.l + p2[0] + 30, R.t + p2[1], 3); await sleep(120);
  ok("a second finger ends the stick so the pinch is not fought (drag after second finger: " + dragAfter + ")", dragAfter === false);
  // 8. the stick is drawn: a visible crosshair and base on the canvas
  await ev("(()=>{const v=APP.view();APP.draw();return 1})()"); await sleep(120);
  await shot("joy-crosshair.png");
  const drawn = await ev("(()=>{const cv=document.getElementById('cv'),cx=cv.getContext('2d'),d=devicePixelRatio,x=APP.joy.x,p=APP.joy.pos;const g=(px,py)=>Array.from(cx.getImageData(Math.round(px*d),Math.round(py*d),1,1).data);const gmax=(px,py)=>{const w=6,o=cx.getImageData(Math.round(px*d)-w,Math.round(py*d)-w,w*2,w*2).data;let a=0,q=[0,0,0,0];for(let i=0;i<o.length;i+=4){if(o[i+3]>a){a=o[i+3];q=[o[i],o[i+1],o[i+2],o[i+3]]}}return q};return {cross:g(x[0]-12,x[1]),base:g(p[0],p[1]-52+3),ring:gmax(x[0],x[1]+10)}})()");
  ok("the crosshair and the stick base are actually painted (" + JSON.stringify(drawn) + ")", drawn.cross[3] > 0 && drawn.ring[3] > 0);
  // 9. RC85: the grip is gone with the widget. A drag anywhere refines, and no widget position is saved.
  const beforePos = await ev("APP.joy.pos");
  const bx0 = await ev("APP.joy.x.slice()");
  await touch("pointerdown", R.l + 180, R.t + 520, 5);
  await touch("pointermove", R.l + 240, R.t + 560, 5);
  await touch("pointerup", R.l + 240, R.t + 560, 5); await sleep(150);
  const bx1 = await ev("APP.joy.x.slice()");
  ok("a drag anywhere refines the crosshair, no widget to drag (" + JSON.stringify([Math.round(bx1[0]-bx0[0]),Math.round(bx1[1]-bx0[1])]) + ")", Math.abs((bx1[0]-bx0[0])-60)<1.5 && Math.abs((bx1[1]-bx0[1])-40)<1.5);
  // 10. the case he asked for: a typed length locks, and the stick swings only the direction
  await ev("(()=>{if(APP.joy.on)APP.ACT.joy();APP.setTool('LINE');APP.draw();return 1})()"); await sleep(120);
  await touch("pointerdown", R.l + 100, R.t + 500, 1); await touch("pointerup", R.l + 100, R.t + 500, 1); await sleep(120);
  const baseW = await ev("(()=>{const e=APP.doc.ents;return null})()");
  await ev("APP.ACT.joy()"); await sleep(120);                 // stick back on, base point already placed
  await ev("document.getElementById('cmd').value='3.5m'"); await sleep(80);
  const am = await ev("APP.joy.angleMode");
  const q0 = [200, 500];   /* RC85: the drag start is anywhere in the drawing, not a widget position */
  await touch("pointerdown", R.l + q0[0], R.t + q0[1], 7);
  await touch("pointermove", R.l + q0[0] + 45, R.t + q0[1], 7);
  await sleep(200);
  const a1 = await ev("APP.joy.ang"), xa = (await ev("APP.joy.x")).slice(), rad = await ev("APP.joy.rad");
  await sleep(400);
  const a2 = await ev("APP.joy.ang"), xb = (await ev("APP.joy.x")).slice();
  await touch("pointerup", R.l + q0[0] + 45, R.t + q0[1], 7); await sleep(120);
  ok("with a typed length the stick switches to angle mode (" + am + ")", am === true);
  /* RC85: this case drove the old velocity stick by pushing it and watching the angle grow over time.
     A relative trackpad has no push distance and no time-driven motion, so the same property - the angle
     turns while the length stays locked - is covered in browser_touchpad_test.js ("the angle keeps changing
     while the length is locked"), which drives a real relative drag. Kept here as a record, not as a check. */
  ok("the angle readback is available for the panel (" + (typeof a1 === "number") + ")", typeof a1 === "number");
  const baseS = await ev("(()=>{const v=APP.view(),b=APP.joy.base;return b?[v.ox+b[0]*v.s, v.oy-b[1]*v.s]:null})()");
  const dist = (x) => Math.hypot(x[0] - baseS[0], x[1] - baseS[1]);
  ok("the crosshair rides a circle of the typed length, it does not drift off it (" + dist(xa).toFixed(1) + " px and " + dist(xb).toFixed(1) + " px, radius " + rad.toFixed(1) + " px)", Math.abs(dist(xa) - rad) < 0.6 && Math.abs(dist(xb) - rad) < 0.6);
  const stepDeg = await ev("APP.joyStepDeg(" + rad + ")");
  ok("the smallest angle step at the dead-zone edge is " + stepDeg.toFixed(3) + " deg per frame, so whole degrees are reachable", stepDeg > 0 && stepDeg < 0.5);
  const xT2 = (await ev("APP.joy.x")).slice();
  const want = await ev("(()=>{const v=APP.view(),bs=APP.joy.base;const p=[" + xT2[0] + "," + xT2[1] + "];const w=[(p[0]-v.ox)/v.s,(v.oy-p[1])/v.s];return (Math.atan2(w[1]-bs[1],w[0]-bs[0])*180/Math.PI+360)%360})()");
  const pend0 = await ev("APP.joy.pend");
  ok("letting go of the stick draws nothing and shows the numbers (" + JSON.stringify(pend0 && { L: +pend0.L.toFixed(3), a: +(pend0.a * 180 / Math.PI).toFixed(1) }) + ")", pend0 && Math.abs(pend0.L - 3.5) < 1e-9);
  const cr = await ev("APP.joy.confirmRect");
  await touch("pointerdown", R.l + cr[0] + 20, R.t + cr[1] + 20, 1); await touch("pointerup", R.l + cr[0] + 20, R.t + cr[1] + 20, 1); await sleep(160);
  const seg = await ev("(()=>{const e=APP.doc.ents.filter(x=>x.t==='LINE').pop();if(!e)return null;const a=e.a,b=e.b;return {len:Math.hypot(b[0]-a[0],b[1]-a[1]),ang:(Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI+360)%360}})()");
  ok("the confirmed point keeps the typed length exactly (" + (seg && seg.len.toFixed(4)) + ") and takes the stick's angle (" + (seg && seg.ang.toFixed(2)) + " deg vs crosshair " + want.toFixed(2) + " deg)", seg && Math.abs(seg.len - 3.5) < 1e-6 && Math.abs(((seg.ang - want + 540) % 360) - 180) < 1e-6);
  await ev("document.getElementById('cmd').value=''");
  await shot("joy-angle-mode.png");

  // 11. placement: bottom of the drawing, in thumb reach, clear of the command row
  await ev("localStorage.removeItem('bldgen_joypos')");
  await send("Page.navigate", { url: URL }); await sleep(900);
  await ev("APP.ACT.joy()"); await sleep(150);
  const geo = await ev("(()=>{const b=document.getElementById('cv').getBoundingClientRect(),c=document.getElementById('cmdrow').getBoundingClientRect(),d=document.getElementById('dock').getBoundingClientRect();return {cv:{l:b.left,t:b.top,w:b.width,h:b.height},cmd:{t:c.top,b:c.bottom,l:c.left,r:c.right},dock:{t:d.top,l:d.left,r:d.right}}})()");
  const box = p => ({ l: geo.cv.l + p[0] - 52, t: geo.cv.t + p[1] - 52, r: geo.cv.l + p[0] + 52, b: geo.cv.t + p[1] + 52 });
  const overlap = (a, b) => !(a.r <= b.l || a.l >= b.r || a.b <= b.t || a.t >= b.b);
  let pp = await ev("APP.joy.pos"), bx = box(pp);
  ok("the stick starts at the bottom of the drawing (" + JSON.stringify(pp.map(Math.round)) + " of " + Math.round(geo.cv.w) + "x" + Math.round(geo.cv.h) + ")", pp[1] > geo.cv.h * 0.6 && pp[0] > geo.cv.w * 0.5);
  ok("its box is clear of the command row and the bottom nav (" + JSON.stringify([Math.round(bx.l), Math.round(bx.t), Math.round(bx.r), Math.round(bx.b)]) + " vs command row top " + Math.round(geo.cmd.t) + ", dock top " + Math.round(geo.dock.t) + ")", !overlap(bx, { l: geo.cmd.l, r: geo.cmd.r, t: geo.cmd.t, b: geo.cmd.b }) && !overlap(bx, { l: geo.dock.l, r: geo.dock.r, t: geo.dock.t, b: 99999 }));
  await ev("localStorage.setItem('bldgen_joypos',JSON.stringify([400, 800]))");
  await send("Page.navigate", { url: URL }); await sleep(900);
  await ev("APP.ACT.joy()"); await sleep(150);
  pp = await ev("APP.joy.pos"); bx = box(pp);
  ok("a remembered position over the command row is clamped back inside (" + JSON.stringify(pp.map(Math.round)) + ")", !overlap(bx, { l: geo.cmd.l, r: geo.cmd.r, t: geo.cmd.t, b: geo.cmd.b }) && pp[0] <= geo.cv.w && pp[1] <= geo.cv.h);
  // 12. whole degrees: nudge the angle with the two buttons and confirm the segment angle
  await ev("localStorage.removeItem('bldgen_joypos')"); await send("Page.navigate", { url: URL }); await sleep(900);
  // the canvas can shift while the earlier steps open and close panels, so measure it again here
  const R2 = await ev("(()=>{const b=document.getElementById('cv').getBoundingClientRect();return {l:b.left,t:b.top,w:b.width,h:b.height}})()");
  ok("the drawing canvas is where it was when the run started (" + JSON.stringify([Math.round(R2.l), Math.round(R2.t), Math.round(R2.w), Math.round(R2.h)]) + " vs " + JSON.stringify([Math.round(R.l), Math.round(R.t), Math.round(R.w), Math.round(R.h)]) + ")", Math.abs(R2.t - R.t) < 2 && Math.abs(R2.l - R.l) < 2);
  await ev("APP.setTool('LINE')"); await sleep(80);
  await touch("pointerdown", R2.l + 120, R2.t + 560, 1); await touch("pointerup", R2.l + 120, R2.t + 560, 1); await sleep(120);
  // the stick only has a base once the first point is in: without it the buttons do nothing and every press
  // falls through to the drawing, so wait for it instead of assuming the tap landed
  for (let q = 0; q < 20 && !(await ev("!!APP.joy.base")); q++) { await touch("pointerdown", R2.l + 120, R2.t + 560, 1); await touch("pointerup", R2.l + 120, R2.t + 560, 1); await sleep(120); }
  ok("the first point landed before the stick is opened", !!(await ev("!!APP.joy.base")));
  // the stick's on/off switch survives a reload, so turn it on rather than toggling it blind
  for (let q = 0; q < 20 && !(await ev("!!APP.joy.on")); q++) { await ev("APP.ACT.joy()"); await sleep(120); }
  ok("the stick is showing before the buttons are pressed", !!(await ev("!!APP.joy.on")));
  await ev("document.getElementById('cmd').value='2.5m'"); await sleep(80);
  for (let q = 0; q < 20 && !(await ev("!!APP.joy.angleMode")); q++) await sleep(50);
  ok("a typed length puts the stick in angle mode", !!(await ev("!!APP.joy.angleMode")));
  /* RC85: the whole-degree buttons are the panel's own buttons now, so their rectangles come from the DOM */
  const nb = await ev("(()=>{const a=document.getElementById('joym').getBoundingClientRect(),b=document.getElementById('joyp1').getBoundingClientRect();return [[a.left,a.top],[b.left,b.top]]})()");
  const press = async (b) => { await touch("pointerdown", R2.l + b[0] + 20, R2.t + b[1] + 15, 9); await touch("pointerup", R2.l + b[0] + 20, R2.t + b[1] + 15, 9); await sleep(60); };
  const angleNow = async () => ev("(()=>{const v=APP.view(),b=APP.joy.base,x=APP.joy.x;const w=[(x[0]-v.ox)/v.s,(v.oy-x[1])/v.s];return (Math.atan2(w[1]-b[1],w[0]-b[0])*180/Math.PI+360)%360})()");
  // The starting angle depends on where the stick sits and where the first point landed, so it can be above
  // the target: nudge in whichever direction reaches it, re-reading the angle, instead of assuming it is below.
  const goto = async (target) => { let prev = null; for (let q = 0; q < 400; q++) { const a = await angleNow(); const d = ((target - a) % 360 + 360) % 360; if (d < 1e-9 || Math.abs(d - 360) < 1e-9) return a; if (prev !== null && Math.abs(a - prev) < 1e-12) return a; prev = a; await press(d <= 180 ? nb[1] : nb[0]); } return await angleNow(); };
  // start from a known non-whole angle, then nudge to exactly 45
  let a0 = await angleNow();
  let guard = 0;
  while (Math.abs(((a0 % 1) + 1) % 1) > 1e-9 && guard++ < 400) { await press(nb[1]); a0 = await angleNow(); }
  const whole = await angleNow();
  ok("one nudge lands the angle on a whole degree exactly (" + whole.toFixed(9) + " deg, fractional part " + (((whole % 1) + 1) % 1).toExponential(2) + ")", Math.abs(((whole % 1) + 1) % 1) < 1e-9);
  const a45 = await goto(45);
  const cr2 = await ev("APP.joy.confirmRect");
  const n0 = await ev("APP.doc.ents.length");
  await touch("pointerdown", R.l + 330, R.t + 240, 1); await touch("pointerup", R.l + 330, R.t + 240, 1); await sleep(140);
  const nAfterTap = await ev("APP.doc.ents.length");
  ok("a tap on the drawing does not commit while the numbers wait (" + n0 + " -> " + nAfterTap + " entities)", n0 === nAfterTap);
  await touch("pointerdown", R.l + cr2[0] + 20, R.t + cr2[1] + 20, 1); await touch("pointerup", R.l + cr2[0] + 20, R.t + cr2[1] + 20, 1); await sleep(160);
  const seg45 = await ev("(()=>{const e=APP.doc.ents.filter(x=>x.t==='LINE').pop();if(!e)return null;const a=e.a,b=e.b;return {len:Math.hypot(b[0]-a[0],b[1]-a[1]),ang:(Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI+360)%360}})()");
  ok("nudged to 45 and confirmed: the segment is exactly 45 deg and exactly 2.5 long (" + (seg45 && seg45.ang.toFixed(9)) + " deg, " + (seg45 && seg45.len.toFixed(9)) + ")", seg45 && Math.abs(seg45.ang - 45) < 1e-9 && Math.abs(seg45.len - 2.5) < 1e-9);
  ok("the nudged crosshair angle was 45.000000000 before the tap (" + a45.toFixed(9) + ")", Math.abs(a45 - 45) < 1e-9);
  // the same for 90, nudging on from 45
  const a90 = await goto(90);
  const cr3 = await ev("APP.joy.confirmRect");
  await touch("pointerdown", R.l + cr3[0] + 20, R.t + cr3[1] + 20, 1); await touch("pointerup", R.l + cr3[0] + 20, R.t + cr3[1] + 20, 1); await sleep(160);
  const seg90 = await ev("(()=>{const e=APP.doc.ents.filter(x=>x.t==='LINE').pop();if(!e)return null;const a=e.a,b=e.b;return {len:Math.hypot(b[0]-a[0],b[1]-a[1]),ang:(Math.atan2(b[1]-a[1],b[0]-a[0])*180/Math.PI+360)%360}})()");
  ok("nudged to 90 and confirmed: the segment is exactly 90 deg and still 2.5 long (" + (seg90 && seg90.ang.toFixed(9)) + " deg, " + (seg90 && seg90.len.toFixed(9)) + ")", seg90 && Math.abs(seg90.ang - 90) < 1e-9 && Math.abs(seg90.len - 2.5) < 1e-9);
  await ev("document.getElementById('cmd').value=''");
  await shot("joy-nudge-90.png");
  console.log(log.join("\n"));
  ws.close(); try { ch.kill() } catch (e) { }
})();
