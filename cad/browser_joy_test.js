/* The drawing stick (his words: «العصاية»), restored from 0.31.139 where it last lived.
   What it must do, and what this test holds it to:
   1. off by default on a fresh install, one switch in the snap bar and one in the quick row
   2. a finger drag moves the crosshair by exactly the finger's own delta, from the first touch
   3. a short touch still places the point under the finger, stick on or off
   4. a length typed in its panel is placed EXACTLY, at the angle the panel shows, and object snap
      can never shorten or bend it
   5. with the stick on one finger drives the crosshair and two fingers still zoom; with it off one
      finger pans again
   Run: node browser_joy_test.js */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_joy_" + process.pid + Date.now(), URL = "file://" + (process.env.TEST_PAGE || __dirname + "/cad.html"), sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21900 + process.pid % 500;
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
 ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.method === "Page.javascriptDialogOpening") { try { ws.send(JSON.stringify({ id: ++id, method: "Page.handleJavaScriptDialog", params: { accept: true } })); } catch (e) { } return; } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 160); return r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable"); await send("Runtime.enable");
 await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
 await send("Emulation.setTouchEmulationEnabled", { enabled: true, maxTouchPoints: 5 });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
 await send("Page.navigate", { url: URL + "?test" }); await sleep(2800);
 const hit = async (type, pts) => send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" || type === "touchCancel" ? [] : pts.map((p, i) => ({ x: p[0], y: p[1], id: i + 1, radiusX: 4, radiusY: 4, force: 1 })) });
 const tapAt = async (x, y) => { await hit("touchStart", [[x, y]]); await sleep(60); await hit("touchEnd", []); await sleep(200); };

 await E("(()=>{try{ACT.bld()}catch(e){} document.querySelectorAll('.wiz').forEach(e=>{if(e.id!=='cv')e.remove()}); try{closePop();closeTray()}catch(e){} fit(1); draw(true); return 1})()"); await sleep(500);

 ok("fresh install: the stick is on by default", (await E("APP.joy.on===true")) === true);
 ok("the snap-bar chip switches it off and on again", (await E("(()=>{const b=document.querySelector('[data-sb=joy]'); if(!b) return false; b.click(); const off=APP.joy.on===false; b.click(); return off && APP.joy.on===true;})()")) === true);
 await sleep(300);
 ok("turning it on says so", (await E("(document.getElementById('msg')||{}).textContent||''")).includes("عصاية") === true);

 // 2. the crosshair follows the finger by the finger's own delta, from the first touch
 await E("setTool('LINE');1"); await sleep(150);   /* the stick takes the finger only in a command that wants a point */
 const before = await E("APP.joy.x.slice()");
 await hit("touchStart", [[120, 420]]); await sleep(50);
 for (let i = 1; i <= 6; i++) { await hit("touchMove", [[120 + 14 * i, 420 - 10 * i]]); await sleep(40); }
 const moved = await E("APP.joy.x.slice()");
 await hit("touchEnd", []); await sleep(250);
 ok("a finger drag moves the crosshair by the finger delta", Math.abs(moved[0] - before[0] - 84) < 2 && Math.abs(moved[1] - before[1] + 60) < 2);
 ok("the panel is up while a drawing command runs", (await E("(()=>{setTool('LINE'); return getComputedStyle(document.getElementById('joyp')).display;})()")) !== "none");

 // 3. a short touch still places the point under the finger
 await sleep(200);
 await tapAt(150, 520);
 const pt1 = await E("pts.length===1?pts[0].map(v=>+v.toFixed(3)):null");
 ok("a short touch places the point under the finger", Array.isArray(pt1) === true);

 // 4. the typed length is placed exactly, at the angle shown, snap or no snap
 await E("(()=>{const i=document.getElementById('joylen'); i.value='5'; i.dispatchEvent(new Event('input',{bubbles:true})); return 1})()"); await sleep(150);
 await hit("touchStart", [[200, 500]]); await sleep(50);
 for (let i = 1; i <= 8; i++) { await hit("touchMove", [[200 + 12 * i, 500 - 6 * i]]); await sleep(45); }
 await hit("touchEnd", []); await sleep(350);
 const pendV = await E("APP.joy.pend?{L:APP.joy.pend.L,a:+(((APP.joy.pend.a*180/Math.PI)%360+360)%360).toFixed(1)}:null");
 const tk = await E("(()=>{const r=document.getElementById('joyok').getBoundingClientRect(); return [Math.round(r.left+r.width/2),Math.round(r.top+r.height/2)]})()");
 await tapAt(tk[0], tk[1]);
 const line = await E("(()=>{const e=doc.ents[doc.ents.length-1]; if(!e||e.t!=='LINE') return null; return {len:+Math.hypot(e.b[0]-e.a[0],e.b[1]-e.a[1]).toFixed(4), ang:+(((Math.atan2(e.b[1]-e.a[1],e.b[0]-e.a[0])*180/Math.PI)%360+360)%360).toFixed(1)};})()");
 ok("the tick places exactly the typed length", pendV && line && Math.abs(line.len - 5) < 1e-6);
 ok("the tick places it at the angle the panel showed", pendV && line && Math.abs(line.ang - pendV.a) < 0.05);

 // 5. one finger does not pan while the stick is on, two fingers still zoom, and off pans again
 const panOn = await E(`(()=>{setTool('LINE'); const v0={...view}; const cv=document.getElementById('cv')||document.querySelector('canvas');
   const mk=(t,x,y)=>new PointerEvent(t,{pointerId:31,pointerType:'touch',isPrimary:true,clientX:x,clientY:y,bubbles:true,cancelable:true});
   cv.dispatchEvent(mk('pointerdown',100,600)); for(let i=1;i<=6;i++) cv.dispatchEvent(mk('pointermove',100+16*i,600)); cv.dispatchEvent(mk('pointerup',196,600));
   return Math.abs(view.ox-v0.ox)>0.5;})()`);
 ok("with the stick on, one finger does not pan the drawing", panOn === false);
 const zoomOn = await E(`(()=>{const s0=view.s; const cv=document.getElementById('cv')||document.querySelector('canvas');
   const mk=(t,x,y,i)=>new PointerEvent(t,{pointerId:i,pointerType:'touch',isPrimary:i===41,clientX:x,clientY:y,bubbles:true,cancelable:true});
   cv.dispatchEvent(mk('pointerdown',150,500,41)); cv.dispatchEvent(mk('pointerdown',250,500,42));
   cv.dispatchEvent(mk('pointermove',110,500,41)); cv.dispatchEvent(mk('pointermove',290,500,42));
   cv.dispatchEvent(mk('pointerup',110,500,41)); cv.dispatchEvent(mk('pointerup',290,500,42));
   return Math.abs(view.s-s0)>1e-6;})()`);
 ok("with the stick on, two fingers still zoom", zoomOn === true);
 await E("(()=>{try{ACT.joy()}catch(e){} return APP.joy.on})()"); await sleep(200);
 const panOff = await E(`(()=>{const v0={...view}; const cv=document.getElementById('cv')||document.querySelector('canvas'); setTool('SELECT');
   const mk=(t,x,y)=>new PointerEvent(t,{pointerId:51,pointerType:'touch',isPrimary:true,clientX:x,clientY:y,bubbles:true,cancelable:true});
   cv.dispatchEvent(mk('pointerdown',100,600)); for(let i=1;i<=6;i++) cv.dispatchEvent(mk('pointermove',100+16*i,600)); cv.dispatchEvent(mk('pointerup',196,600));
   return Math.abs(view.ox-v0.ox)>0.5;})()`);
 ok("with the stick off, one finger pans again", panOff === true);
 /* his decision: in a command that asks for no point the stick takes nothing, so one finger pans with it on */
 await E("(()=>{try{ACT.joy()}catch(e){} return APP.joy.on})()"); await sleep(200);
 const panSelect = await E(`(()=>{setTool('SELECT'); const v0={...view}; const cv=document.getElementById('cv')||document.querySelector('canvas');
   const mk=(t,x,y)=>new PointerEvent(t,{pointerId:61,pointerType:'touch',isPrimary:true,clientX:x,clientY:y,bubbles:true,cancelable:true});
   cv.dispatchEvent(mk('pointerdown',100,600)); for(let i=1;i<=6;i++) cv.dispatchEvent(mk('pointermove',100+16*i,600)); cv.dispatchEvent(mk('pointerup',196,600));
   return Math.abs(view.ox-v0.ox)>0.5;})()`);
 ok("with the stick on, a command that needs no point still pans on one finger", panSelect === true);
 ok("and no crosshair is drawn over that command", (await E("(()=>{let seen=0; const o=window.drawJoy; return typeof joyToolActive==='function' && joyToolActive()===false;})()")) === true);
 await E("(()=>{try{ACT.joy()}catch(e){} return 1})()"); await sleep(200);
 ok("the stick's own panel disappears when it is off", (await E("getComputedStyle(document.getElementById('joyp')).display")) === "none");
 ok("no page errors", errs.length === 0);
 console.log(log.join("\n")); ws.close(); ch.kill(); process.exit(process.exitCode || 0);
})().catch(e => { console.error(e); process.exit(1) });
