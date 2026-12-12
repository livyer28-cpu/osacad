// RC75 (Telegram 94754987): WALL. A run is now ONE closed outline: at every corner each face ends
// in a single mitre point shared by the two segments, so no edge of the wall crosses another, no
// seam or stub is drawn across the corner, and nothing extends past the joint. Checked at 90 deg
// both ways (convex and concave) and at 45 deg. One undo still removes exactly one segment pair,
// the width is asked and remembered, and a typed length still works.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/profwall_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21441", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21441/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const ev = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/" + n, Buffer.from(r.result.data, "base64")); };
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1; };
  await send("Page.navigate", { url: URL }); await sleep(900);
  await ev("localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.removeItem('bldgen_wallw')");
  await send("Page.navigate", { url: URL }); await sleep(900);
  ok("page loaded", (await ev("typeof APP")) === "object");
  // geometry helpers, run inside the page so they see the real coordinates
  const analyse = async () => ev(`(() => {
    const W = APP.doc.ents.filter(e => e.wall);
    if (W.length !== 1) return { n: W.length };
    const e = W[0], P = e.pts, hw = e.wall.w / 2;
    const cross = (p, q, r, s) => { const d = (q[0]-p[0])*(s[1]-r[1]) - (q[1]-p[1])*(s[0]-r[0]); if (Math.abs(d) < 1e-12) return null;
      const u = ((r[0]-p[0])*(s[1]-r[1]) - (r[1]-p[1])*(s[0]-r[0]))/d, v = ((r[0]-p[0])*(q[1]-p[1]) - (r[1]-p[1])*(q[0]-p[0]))/d;
      return (u > 1e-7 && u < 1-1e-7 && v > 1e-7 && v < 1-1e-7) ? [p[0]+u*(q[0]-p[0]), p[1]+u*(q[1]-p[1])] : null; };
    const E = P.map((p, i) => [p, P[(i+1) % P.length]]);
    const crossings = [];
    for (let i = 0; i < E.length; i++) for (let j = i+1; j < E.length; j++) {
      if (j === i+1 || (i === 0 && j === E.length-1)) continue;
      const x = cross(E[i][0], E[i][1], E[j][0], E[j][1]); if (x) crossings.push([i, j]);
    }
    const dupes = [];
    for (let i = 0; i < P.length; i++) for (let j = i+1; j < P.length; j++) if (Math.hypot(P[i][0]-P[j][0], P[i][1]-P[j][1]) < 1e-9) dupes.push([i, j]);
    return { n: 1, closed: !!e.closed, t: e.t, pts: P.length, w: e.wall.w, hw, len: e.wall.len, segs: e.wall.segs, crossings, dupes, P };
  })()`);
  const mouse = (t, x, y) => send("Input.dispatchMouseEvent", { type: t, x, y, button: "left", clickCount: 1, pointerType: "mouse" });
  const click = async (x, y) => { await mouse("mousePressed", x, y); await mouse("mouseReleased", x, y); };
  const R = await ev("(()=>{const b=document.getElementById('cv').getBoundingClientRect();return [b.left,b.top,b.width,b.height]})()");
  await ev("APP.setTool('WALL')"); await sleep(120);
  const pre = await ev("document.getElementById('cmd').value");
  const hint = await ev("document.getElementById('msg').textContent");
  ok("WALL asks the width and pre-fills 25cm (box '" + pre + "', hint '" + hint.slice(0, 34) + "...')", /25/.test(pre) && /25/.test(hint));
  // ---- 90 deg turn, convex (east then south)
  await click(R[0] + 80, R[1] + 300);
  await click(R[0] + 300, R[1] + 300);
  await click(R[0] + 300, R[1] + 520);
  await sleep(220);
  let a = await analyse();
  ok("one run is one closed polyline (entities " + a.n + ", type " + a.t + ", closed " + a.closed + ", " + a.pts + " points for 2 segments)", a.n === 1 && a.t === "PLINE" && a.closed === true && a.pts === 6);
  ok("no edge of the wall crosses any other edge of the same wall at the 90 deg corner (" + a.crossings.length + " proper crossings)", a.crossings.length === 0);
  ok("no vertex is repeated, so each corner is a single point on each face (" + a.dupes.length + " duplicates)", a.dupes.length === 0);
  ok("each face ends in one mitre point: 6 points = 2 faces x (2 ends + 1 corner)", a.pts === 6);
  ok("both segment lengths are kept for takeoff (" + JSON.stringify(a.segs.map(v => +v.toFixed(3))) + ", total " + a.len.toFixed(3) + ")", a.segs.length === 2 && Math.abs(a.len - a.segs.reduce((x, y) => x + y, 0)) < 1e-9);
  // every face vertex sits exactly half a width from its segment's centre line
  const offs = await ev(`(() => { const e = APP.doc.ents.find(x => x.wall), P = e.pts, hw = e.wall.w/2;
    const segs = [[[80,300],[300,300]],[[300,300],[300,520]]];
    const S2W = p => { const v = APP.view(); return [(p[0]-v.ox)/v.s, (v.oy-p[1])/v.s]; };
    const d = (p, q, r) => Math.abs((q[0]-p[0])*(p[1]-r[1]) - (p[0]-r[0])*(q[1]-p[1])) / Math.hypot(q[0]-p[0], q[1]-p[1]);
    return P.map(p => { let best = 1e9; segs.forEach(s => { const A = S2W(s[0]), B = S2W(s[1]); best = Math.min(best, d(A, B, p)); }); return +best.toFixed(4); }); })()`);
  ok("every face vertex is exactly half a width from a centre line (" + JSON.stringify(offs) + " vs " + (a.hw) + ")", offs.every(o => Math.abs(o - a.hw) < 1e-4));
  await ev("(()=>{const v=APP.view();v.s=110;v.ox=-(a)})()".replace("(a)", "-6"));
  await ev("(()=>{const v=APP.view();v.ox=6;v.oy=340;APP.draw();return [v.s,v.ox,v.oy]})()"); await sleep(150);
  await shot("wall-corner-90-after.png");
  await ev("(()=>{const v=APP.view();v.s=20;v.ox=50;v.oy=380;APP.draw();return 1})()"); await sleep(80);
  // ---- 45 deg turn
  await ev("APP.doc.ents.length=0;APP.doc._v=(APP.doc._v||0)+1;APP.setTool('WALL');APP.draw()"); await sleep(120);
  await click(R[0] + 90, R[1] + 480);
  await click(R[0] + 270, R[1] + 480);
  await click(R[0] + 380, R[1] + 370);
  await sleep(200);
  a = await analyse();
  ok("45 deg turn: one closed outline of 6 points, no crossing, no repeated vertex (" + a.pts + " pts, " + a.crossings.length + " crossings, " + a.dupes.length + " dupes)", a.n === 1 && a.pts === 6 && a.crossings.length === 0 && a.dupes.length === 0);
  await ev("(()=>{const v=APP.view();v.s=110;v.ox=-40;v.oy=430;APP.draw();return 1})()"); await sleep(150);
  await shot("wall-corner-45-after.png");
  await ev("(()=>{const v=APP.view();v.s=20;v.ox=50;v.oy=380;APP.draw();return 1})()"); await sleep(80);
  // ---- concave turn (east then north, the inside is the other side)
  await ev("APP.doc.ents.length=0;APP.doc._v=(APP.doc._v||0)+1;APP.setTool('WALL');APP.draw()"); await sleep(120);
  await click(R[0] + 80, R[1] + 500);
  await click(R[0] + 300, R[1] + 500);
  await click(R[0] + 300, R[1] + 300);
  await sleep(200);
  a = await analyse();
  ok("concave 90 deg turn: one closed outline of 6 points, no crossing (" + a.pts + " pts, " + a.crossings.length + " crossings)", a.n === 1 && a.pts === 6 && a.crossings.length === 0);
  // ---- one undo removes exactly one segment pair
  const before = await ev("APP.doc.ents.find(e=>e.wall).pts.length");
  await ev("(()=>{try{APP.doc.undo();return 'ok'}catch(e){return 'err'}})()"); await sleep(150);
  const after = await ev("(()=>{const e=APP.doc.ents.find(e=>e.wall);return e?e.pts.length:0})()");
  ok("one undo removes exactly one segment pair (" + before + " points -> " + after + " points, one segment)", after === 4);
  // ---- the width is remembered, and a typed length still works
  await ev("APP.setTool('WALL')"); await sleep(100);
  const pre2 = await ev("document.getElementById('cmd').value");
  ok("the width is remembered across a new WALL start (box '" + pre2 + "')", /25/.test(pre2));
  await click(R[0] + 90, R[1] + 600);
  await ev("document.getElementById('cmd').value='3.5m'");
  await click(R[0] + 300, R[1] + 600); await sleep(160);
  await ev("document.getElementById('cmd').value=''");
  const seg1 = await ev("(()=>{const e=APP.doc.ents.filter(x=>x.wall).pop();return e?e.wall.segs[e.wall.segs.length-1]:null})()");
  ok("typed 3.5m gives a 3.5 long wall segment (" + (seg1 && seg1.toFixed(3)) + ")", seg1 && Math.abs(seg1 - 3.5) < 0.001);
  console.log(log.join("\n"));
  ws.close(); try { ch.kill() } catch (e) { }
})();
