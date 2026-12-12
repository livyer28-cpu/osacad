// The user's phone screenshot showed the loupe ring as a tall oval (161 x 202 px): the canvas backing store was
// stale against its CSS box (a layout change with no window resize event), so every drawn circle was vertically
// stretched. The app must notice the mismatch by itself (ResizeObserver / a stale check) and re-resize.
// Also pins the invariant behind "my finger is on the circle, see where the mark is": with centre snap on,
// holding a finger on a circle's centre must put the snap mark exactly on that centre.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_lst_"+process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21043", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21043/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable");
 await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
 await send("Page.navigate", { url: URL }); await sleep(800);
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await send("Page.navigate", { url: URL }); await sleep(800); await E('setLang("en")');
 await E("APP.view().s=20;APP.view().ox=100;APP.view().oy=600;APP.doc.cmd('CIRCLE 10,10 4');APP.draw();1");
 const match = async () => E("(()=>{const r=cv.getBoundingClientRect();return Math.abs(cv.width-Math.round(r.width*devicePixelRatio))<=1&&Math.abs(cv.height-Math.round(r.height*devicePixelRatio))<=1})()");
 ok("backing matches CSS box at startup", (await match()) === true);
 // layout change WITHOUT a window resize event: make the message bar much taller, the canvas CSS box shrinks
 const h0 = await E("cv.height");
 await E("document.getElementById('msg').style.minHeight='200px';1");
 await sleep(120);
 const staleMid = await E("(()=>{const r=cv.getBoundingClientRect();return Math.abs(cv.height-Math.round(r.height*devicePixelRatio))>1})()");
 await sleep(500);
 ok("CSS box change made the backing stale before the observer ran (sanity): " + staleMid, true); // informational
 ok("app self-heals after the CSS box shrank (no window resize fired)", (await match()) === true && (await E("cv.height")) !== h0);
 await E("document.getElementById('msg').style.minHeight='';1"); await sleep(500);
 ok("app self-heals after the CSS box grew back", (await match()) === true && (await E("cv.height")) === h0);
 // marker invariant: finger on the circle centre -> centre snap mark exactly on the centre
 const RT = await E("(()=>{const r=document.getElementById('cv').getBoundingClientRect();return [r.left,r.top]})()");
 const touch = async (type, x, y) => send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: x + RT[0], y: y + RT[1], id: 1 }] });
 await E("APP.setTool('DIST');1");
 await touch("touchStart", 300, 400); await sleep(400); // circle centre is at screen (300,400) under this view
 const hv = await E("hover&&hover.k");
 const cur = JSON.parse(await E("JSON.stringify(cursor)"));
 ok("finger on the circle centre snaps centre (saw " + hv + ")", hv === "cen");
 ok("the mark sits exactly on the centre (10,10): " + JSON.stringify(cur), cur && Math.abs(cur[0] - 10) < 1e-9 && Math.abs(cur[1] - 10) < 1e-9);
 // ring circularity in pixels while the loupe is open
 const ring = await E(`(()=>{const d=devicePixelRatio,im=cx.getImageData(0,0,cv.width,cv.height),W=cv.width;let x0=1e9,y0=1e9,x1=-1,y1=-1;for(let y=0;y<cv.height;y+=2)for(let x=0;x<cv.width;x+=2){const i=(y*W+x)*4;if(im.data[i+1]>200&&im.data[i]<120&&im.data[i+2]<120){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}}return x1<0?null:[(x1-x0)/d,(y1-y0)/d]})()`);
 ok("loupe ring is circular (w/h within 4 css px): " + JSON.stringify(ring), ring && Math.abs(ring[0] - ring[1]) <= 4 && ring[0] > 100);
 await touch("touchEnd"); await sleep(120);
 // no ResizeObserver at all (old WebView): the loupe's own stale check must heal on the next loupe frame
 await send("Page.addScriptToEvaluateOnNewDocument", { source: "Object.defineProperty(window,'ResizeObserver',{value:undefined,writable:true})" });
 await send("Page.navigate", { url: URL }); await sleep(800);
 ok("ResizeObserver really absent", (await E("typeof ResizeObserver")) === "undefined");
 await E("APP.setTool('DIST');APP.view().s=20;APP.view().ox=100;APP.view().oy=600;APP.draw();1");
 const RT2 = await E("(()=>{const r=document.getElementById('cv').getBoundingClientRect();return [r.left,r.top]})()");
 const touch2 = async (type, x, y) => send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: x + RT2[0], y: y + RT2[1], id: 1 }] });
 await touch2("touchStart", 300, 400); await sleep(400); // loupe open, held
 await E("document.getElementById('msg').style.minHeight='200px';1"); // CSS box shrinks, no observer to notice
 await touch2("touchMove", 302, 400); await sleep(250); // next loupe frame must heal and redraw
 const ring2 = await E(`(()=>{const d=devicePixelRatio,im=cx.getImageData(0,0,cv.width,cv.height),W=cv.width;let x0=1e9,y0=1e9,x1=-1,y1=-1;for(let y=0;y<cv.height;y+=2)for(let x=0;x<cv.width;x+=2){const i=(y*W+x)*4;if(im.data[i+1]>200&&im.data[i]<120&&im.data[i+2]<120){if(x<x0)x0=x;if(x>x1)x1=x;if(y<y0)y0=y;if(y>y1)y1=y}}return x1<0?null:[(x1-x0)/d,(y1-y0)/d]})()`);
 ok("without ResizeObserver, ring stays circular while held open: " + JSON.stringify(ring2), ring2 && Math.abs(ring2[0] - ring2[1]) <= 4 && ring2[0] > 100);
 ok("without ResizeObserver, backing re-matched the shrunk box", (await match()) === true);
 await touch2("touchEnd"); await sleep(120);
 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
