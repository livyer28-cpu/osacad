// Regression: on some Android WebViews offsetX/offsetY of touch pointer events are wrong, which shifted the
// precision loupe (and any point placed with it) away from the finger while taps still worked. The app must take
// pointer positions from clientX/clientY - canvas rect instead. These synthetic events carry deliberately garbage
// offsetX/offsetY (would place points near the canvas corner) and correct clientX/clientY; every committed point
// and the loupe pick must still land exactly on the client position.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_loff_"+process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21042", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21042/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable");
 await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
 await send("Page.navigate", { url: URL }); await sleep(800);
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await send("Page.navigate", { url: URL }); await sleep(800); await E('setLang("en")');
 await E("APP.view().s=20;APP.view().ox=100;APP.view().oy=600;APP.draw();1");
 // helper injected once: synth() dispatches a pointer event whose offsetX/offsetY are garbage on purpose
 await E(`window.synth=(type,x,y,id)=>{const r=cv.getBoundingClientRect();const ev=new PointerEvent(type,{pointerId:id||7,pointerType:"touch",isPrimary:true,clientX:r.left+x,clientY:r.top+y,bubbles:true,cancelable:true});Object.defineProperty(ev,"offsetX",{get:()=>3});Object.defineProperty(ev,"offsetY",{get:()=>7});cv.dispatchEvent(ev);return true};1`);
 const near = (p, x, y, tol = 1e-9) => p && Math.abs(p[0] - x) < tol && Math.abs(p[1] - y) < tol;
 // view s=20 ox=100 oy=600: screen (240,320) is world (7,14); screen (264,320) is world (8.2,14)
 // 1. plain synthetic tap with garbage offsets must commit the client position
 await E("APP.setTool('CIRCLE');1");
 await E("synth('pointerdown',240,320);1"); await sleep(40); await E("synth('pointerup',240,320);1"); await sleep(120);
 ok("loupe did not open on a quick tap", (await E("!(g&&g.prec)")) === true);
 // 2. hold: precision mode must pick the client point (exact), not the garbage offset (3,7)
 await E("synth('pointerdown',240,320);1"); await sleep(400);
 ok("precision mode opened on hold", (await E("!!(g&&g.prec)")) === true);
 const prec1 = JSON.parse(await E("JSON.stringify(g&&g.prec)"));
 ok("loupe pick is the client point [240,320] (saw " + JSON.stringify(prec1) + ")", near(prec1, 240, 320));
 // 3. drag with garbage offsets must move the pick to the new client point
 await E("synth('pointermove',264,320);1"); await sleep(120);
 const prec2 = JSON.parse(await E("JSON.stringify(g&&g.prec)"));
 ok("dragged pick is the new client point [264,320] (saw " + JSON.stringify(prec2) + ")", near(prec2, 264, 320));
 // 4. release commits the dragged client point as the circle's second point: world (8.2,14)
 await E("synth('pointerup',264,320);1"); await sleep(120);
 const cir = JSON.parse(await E("JSON.stringify((()=>{const c=APP.doc.ents.filter(e=>e.t==='CIRCLE');const e=c[c.length-1];return e?[e.c,e.r]:null})())"));
 ok("circle center is the tapped client point world (7,14): " + JSON.stringify(cir), cir && near(cir[0], 7, 14));
 ok("circle radius is 1.2: the precision commit landed at world (8.2,14): " + (cir && cir[1]), cir && Math.abs(cir[1] - 1.2) < 1e-9);
 // 5. a plain tap after precision still commits the client point (starts the next circle; no snap targets near)
 await E("synth('pointerdown',240,320);1"); await sleep(40); await E("synth('pointerup',240,320);1"); await sleep(120);
 ok("still exactly one circle (tap only queued a point)", (await E("APP.doc.ents.filter(e=>e.t==='CIRCLE').length")) === 1);
 // 6. the loupe crosshair world point equals the finger world point (S2W of the client position)
 await E("synth('pointerdown',300,260);1"); await sleep(400);
 const cc = JSON.parse(await E("JSON.stringify(g&&g.prec&&S2W(g.prec))"));
 ok("loupe world point is S2W(300,260)=(10,17): " + JSON.stringify(cc), near(cc, 10, 17));
 await E("synth('pointerup',300,260);1"); await sleep(120);
 // 7. pinch with garbage offsets: spreading two fingers from 60 px to 120 px apart must double the zoom exactly
 const s0 = await E("APP.view().s");
 await E("synth('pointerdown',200,400,7);1"); await sleep(60);
 await E("synth('pointerdown',260,400,8);1"); await sleep(60);
 await E("synth('pointermove',320,400,8);1"); await sleep(120);
 const s1 = await E("APP.view().s");
 ok("pinch 60->120 px doubles the zoom exactly (saw ratio " + (s1 / s0) + ")", Math.abs(s1 / s0 - 2) < 1e-9);
 ok("no loupe during a two-finger gesture", (await E("!(g&&g.prec)")) === true);
 await E("synth('pointerup',320,400,8);1"); await sleep(60); await E("synth('pointerup',200,400,7);1"); await sleep(120);
 ok("pinch committed no entity", (await E("APP.doc.ents.filter(e=>e.t==='CIRCLE').length")) === 2);
 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
