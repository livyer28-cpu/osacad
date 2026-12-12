// RC82: the stick answers a small push at once (linear curve, real minimum speed) and the angle is
// measured and shown continuously while it swings, not only on release.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_joylive_" + process.pid + Date.now(), URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21071", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21071/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
 ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 160); return r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable"); await send("Runtime.enable");
 await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('bldgen_joy','1');localStorage.removeItem('bldgen_joypos');window.__f=[];window.__fon=false;(function(){var last=performance.now();function g(t){var d=t-last;if(window.__fon&&d>0&&d<5000)__f.push(Math.round(d*10)/10);last=t;requestAnimationFrame(g)}requestAnimationFrame(g)})();" });
 await send("Page.navigate", { url: URL }); await sleep(2600);
 await E("window.__pt=function(type,x,y,pid){var cv=document.getElementById('cv');var r=cv.getBoundingClientRect();cv.dispatchEvent(new PointerEvent(type,{pointerId:pid,pointerType:'touch',isPrimary:pid===1,bubbles:true,cancelable:true,clientX:r.left+x,clientY:r.top+y,button:0,buttons:type==='pointerup'?0:1}));return 1};1");
 const pos = await E("APP.joy.pos");
 const curve = await E("[0,2,3,9,14,20,35,52].map(function(d){return +APP.joySpeed(d).toFixed(1)})");
 ok("dead zone is 2 px, too small to feel (" + JSON.stringify(curve.slice(0, 3)) + ")", curve[0] === 0 && curve[1] === 0 && curve[2] > 0 && curve[2] < 30);
 ok("the first millimetre creeps and 9 px already moves it (" + curve[2] + " px/s at 3 px, " + curve[3] + " px/s at 9 px)", curve[2] < 30 && curve[3] > 30 && curve[3] < 200);
 ok("the speed still rises evenly to 900 at the rim (" + JSON.stringify(curve) + ")", curve[3] < curve[4] && curve[4] < curve[5] && curve[5] < curve[6] && curve[6] < curve[7] && curve[7] === 900);
 const x0 = await E("APP.joy.x");
 await E("__f=[];__fon=true;__pt('pointerdown'," + pos[0] + "," + pos[1] + ",3);__pt('pointermove'," + (pos[0] + 14) + "," + pos[1] + ",3);1");
 await sleep(120);   /* RC85: a trackpad moves on the move itself, so there is nothing to wait for */
 const x1 = await E("APP.joy.x");
 await E("__pt('pointerup'," + (pos[0] + 14) + "," + pos[1] + ",3);1"); await sleep(150);
 const travel = (x0 && x1) ? Math.round(Math.hypot(x1[0] - x0[0], x1[1] - x0[1])) : -1;
 ok("a 14 px drag moves the crosshair 14 px, 1:1 (" + travel + " px)", travel >= 13 && travel <= 15);
 await E("APP.setTool('LINE');1"); await sleep(120);
 await E("__pt('pointerdown',150,300,1);__pt('pointerup',150,300,1);1"); await sleep(200);
 await E("(function(){var i=document.getElementById('cmd');i.value='5000';i.dispatchEvent(new Event('input',{bubbles:true}));return 1})()"); await sleep(200);
 ok("a base point and a typed length put the stick in angle mode", (await E("APP.joy.angleMode")) === true);
 await E("__f=[];__fon=true;1");
 await E("__pt('pointerdown'," + pos[0] + "," + pos[1] + ",2);1"); await sleep(80);
 const seen = [];
 for (let i = 1; i <= 12; i++) {
  await E("__pt('pointermove'," + (pos[0] + i * 3) + "," + pos[1] + ",2);1");
  await sleep(70);
  const txt = await E("(function(){var e=document.getElementById('joyangv');return e?e.textContent:null})()");
  if (txt) seen.push(txt);
 }
 const liveAng = await E("APP.joy.ang");
 const frames = await E("(function(){__fon=false;var r=__f.slice();if(!r.length)return {n:0};var s=r.slice().sort(function(a,b){return a-b});return {n:r.length,worst:s[s.length-1],over50:r.filter(function(x){return x>50}).length}})()");
 ok("the angle is shown while the stick swings (" + JSON.stringify(seen.slice(0, 6)) + ")", seen.length > 0);
 ok("the reading changes as it swings (" + new Set(seen).size + " different values)", new Set(seen).size >= 2);
 const shown = seen.length ? parseFloat(String(seen[seen.length - 1])) : null;
 const actual = liveAng == null ? null : ((liveAng * 180 / Math.PI) % 360 + 360) % 360;
 ok("the panel's angle matches the stick's own angle (" + shown + " vs " + (actual == null ? null : actual.toFixed(1)) + ")", shown !== null && actual !== null && (function(){const d=Math.abs(((shown-actual)%360+360)%360);return d<=0.6||d>=359.4})());
 ok("no frame over 50 ms while the angle is live (" + JSON.stringify(frames) + ")", frames.over50 === 0);
 await E("__pt('pointerup'," + (pos[0] + 36) + "," + pos[1] + ",2);1"); await sleep(300);
 ok("the live reading goes away on release", (await E("!!document.getElementById('joyang')")) === false);
 const jp = await E("APP.joy.pend");
 ok("release still leaves the length and the angle to confirm (" + JSON.stringify(jp) + ")", jp && Math.round(jp.L) === 5000 && typeof jp.a === "number");
 ok("the length is untouched by the swing (" + (jp && jp.L) + ")", jp && Math.round(jp.L) === 5000);
 ok("no page errors", errs.length === 0);
 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
