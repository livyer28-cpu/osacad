// RC85 touchpad: with the stick on, the drawing itself is a trackpad. A touch anywhere drags the
// crosshair relatively, 1:1; a short touch places the point at the finger; the panel (direction, typed
// length, live angle, -1/+1 degree, confirm) is the only thing that commits a refined point.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_tp_" + process.pid + Date.now(), URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21071;
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
 ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 160); return r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 const touch = (type, x, y, pid) => E("(()=>{const cv=document.getElementById('cv');cv.dispatchEvent(new PointerEvent('" + type + "',{pointerId:" + pid + ",pointerType:'touch',isPrimary:" + (pid === 1) + ",bubbles:true,cancelable:true,clientX:" + x + ",clientY:" + y + "}));return 1})()");
 const tapAt = async (x, y) => { await touch("pointerdown", x, y, 1); await touch("pointerup", x, y, 1); await sleep(140); };
 await send("Page.enable"); await send("Runtime.enable");
 await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
 const pre = "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('bldgen_joy','1');";
 await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
 await send("Page.navigate", { url: URL }); await sleep(2600);

 ok("the stick is on for this run", (await E("APP.joy.on")) === true);
 const pn = await E("(()=>{const el=document.getElementById('joyp');return el?{shown:getComputedStyle(el).display,dir:!!document.getElementById('joydir'),len:!!document.getElementById('joylen'),ang:!!document.getElementById('joyangv'),m:!!document.getElementById('joym'),p1:!!document.getElementById('joyp1'),ok:!!document.getElementById('joyok')}:null})()");
 ok("the panel is up with direction, length, angle and the three buttons", pn && pn.shown !== "none" && pn.dir && pn.len && pn.ang && pn.m && pn.p1 && pn.ok);

 // 1. a short touch places the point exactly at the finger
 await E("(()=>{if(!APP.joy.on)APP.ACT.joy();APP.setTool('LINE');APP.draw();return 1})()"); await sleep(120);
 await tapAt(150, 400);
 const first = await E("(()=>{const v=APP.view();return {pts:pts.length,w:[(150-v.ox)/v.s,(v.oy-400)/v.s]}})()");
 ok("a short touch places the first point (pts " + (first && first.pts) + ")", first && first.pts === 1);
 await tapAt(300, 400);
 const seg = await E("(()=>{const e=APP.doc.ents[APP.doc.ents.length-1];if(!e||e.t!=='LINE')return null;return {a:e.a,b:e.b}})()");
 const w2 = await E("(()=>{const v=APP.view();return [(300-v.ox)/v.s,(v.oy-400)/v.s]})()");
 ok("the second touch places the point at the finger, not at the crosshair (" + JSON.stringify(seg && seg.b.map(v => +v.toFixed(3))) + ")", seg && Math.abs(seg.b[0] - w2[0]) < 1e-6 && Math.abs(seg.b[1] - w2[1]) < 1e-6);

 // 2. a drag moves the crosshair by exactly the finger delta, 1:1
 await E("(()=>{APP.setTool('LINE');APP.draw();return 1})()"); await sleep(80);
 const x0 = await E("APP.joy.x.slice()");
 await touch("pointerdown", 200, 500, 2);
 for (let i = 1; i <= 8; i++) await touch("pointermove", 200 + i * 10, 500 + i * 5, 2);
 const x1 = await E("APP.joy.x.slice()");
 ok("a drag moves the crosshair exactly as far as the finger, 1:1 (" + JSON.stringify([Math.round(x1[0] - x0[0]), Math.round(x1[1] - x0[1])]) + " for 80x40)", Math.abs((x1[0] - x0[0]) - 80) < 1 && Math.abs((x1[1] - x0[1]) - 40) < 1);
 ok("a drag places nothing by itself", (await E("APP.doc.ents.filter(e=>e.t==='LINE').length")) === 1);
 await touch("pointerup", 280, 540, 2); await sleep(120);

 // 3. the typed length keeps the radius exact and only the angle turns
 await E("(()=>{APP.setTool('LINE');APP.draw();return 1})()"); await sleep(80);
 await tapAt(120, 450);
 await E("(()=>{const i=document.getElementById('joylen');i.value='3.75';i.dispatchEvent(new Event('input'));return 1})()"); await sleep(120);
 const X = await E("APP.joy.x.slice()");
 await touch("pointerdown", 210, 520, 3);
 await touch("pointermove", 219, 514, 3);
 const a0 = await E("APP.joy.ang");
 for (let i = 2; i <= 6; i++) await touch("pointermove", 210 + i * 9, 520 - i * 6, 3);
 const a1 = await E("APP.joy.ang"), X2 = await E("APP.joy.x.slice()");
 await touch("pointerup", 264, 484, 3); await sleep(120);
 const rad = await E("(()=>{const v=APP.view(),b=APP.joy.base;if(!b)return null;const p=APP.joy.x;return Math.hypot((p[0]-v.ox)/v.s-b[0],(v.oy-p[1])/v.s-b[1])})()");
 ok("the typed length is the radius, exact, during a relative drag (" + (rad && rad.toFixed(6)) + ")", rad != null && Math.abs(rad - 3.75) < 1e-6);
 ok("the angle keeps changing while the length is locked (" + (a0 && a0.toFixed(3)) + " -> " + (a1 && a1.toFixed(3)) + ")", a1 != null && a0 != null && Math.abs(a1 - a0) > 0.01);

 // 4. the panel's own buttons: one whole degree, and confirm commits at the crosshair
 const aBefore = await E("APP.joy.ang");
 await E("document.getElementById('joyp1').click();1"); await sleep(120);
 const aPlus = await E("APP.joy.ang");
 const degPlus = aPlus * 180 / Math.PI, degBefore = aBefore * 180 / Math.PI;
 ok("the +1 degree button snaps to a whole degree and steps it by one (" + degBefore.toFixed(4) + " -> " + degPlus.toFixed(9) + ")", Math.abs(degPlus - Math.round(degPlus)) < 1e-9 && degPlus - degBefore >= 1 - 1e-9 && degPlus - degBefore < 1.5);
 const beforeN = await E("APP.doc.ents.length");
 const Xc = await E("APP.joy.x.slice()");
 await E("document.getElementById('joyok').click();1"); await sleep(200);
 const afterN = await E("APP.doc.ents.length");
 const last = await E("(()=>{const e=APP.doc.ents[APP.doc.ents.length-1];return e?{t:e.t,b:e.b}:null})()");
 const wc = await E("(()=>{const v=APP.view();return [(" + Xc[0] + "-v.ox)/v.s,(v.oy-" + Xc[1] + ")/v.s]})()");
 ok("the confirm button commits a point at the crosshair (" + (afterN - beforeN) + " entities, " + (last && JSON.stringify(last.b.map(v => +v.toFixed(3)))) + ")", afterN > beforeN && last && Math.abs(last.b[0] - wc[0]) < 1e-6 && Math.abs(last.b[1] - wc[1]) < 1e-6);

 // 5. two fingers still zoom, and with the stick off one finger pans again
 const s0 = await E("APP.view().s");
 await touch("pointerdown", 200, 500, 8); await touch("pointerdown", 240, 540, 9);
 for (let i = 1; i <= 5; i++) { await touch("pointermove", 200 - i * 8, 500 - i * 8, 8); await touch("pointermove", 240 + i * 8, 540 + i * 8, 9); }
 await touch("pointerup", 160, 460, 8); await touch("pointerup", 280, 580, 9); await sleep(150);
 const s1 = await E("APP.view().s");
 ok("two fingers still zoom with the stick on (" + (s0 && s0.toFixed(4)) + " -> " + (s1 && s1.toFixed(4)) + ")", s0 && s1 && Math.abs(s1 - s0) > 1e-6);

 await E("(()=>{if(APP.joy.on)APP.ACT.joy();return 1})()"); await sleep(150);
 ok("the stick is off", (await E("APP.joy.on")) === false);
 const v0 = await E("APP.view()");
 await touch("pointerdown", 200, 500, 11);
 for (let i = 1; i <= 6; i++) await touch("pointermove", 200 + i * 10, 500, 11);
 await touch("pointerup", 260, 500, 11); await sleep(150);
 const v1 = await E("APP.view()");
 ok("with the stick off one finger still pans the drawing", v0 && v1 && (Math.abs(v1.ox - v0.ox) > 0.5 || Math.abs(v1.oy - v0.oy) > 0.5));

 ok("no page errors", errs.length === 0);
 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
