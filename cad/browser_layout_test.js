// RC83 full-screen layout: the canvas fills the viewport, the top bar and the bottom
// bars float over it, taps still land under the finger, the tour ring still lands on
// the real control, and the status line stays legible under the bar.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_layout_" + process.pid + Date.now(), URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21061;
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
 ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + (r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(n, Buffer.from(r.result.data, "base64")); };
 const mouse = (t, x, y) => send("Input.dispatchMouseEvent", { type: t, x, y, button: "left", clickCount: 1, pointerType: "mouse" });
 const click = async (x, y) => { await mouse("mousePressed", x, y); await mouse("mouseReleased", x, y); };
 await send("Page.enable"); await send("Runtime.enable");
 await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
 const pre = "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');";
 await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
 await send("Page.navigate", { url: URL }); await sleep(2600);

 const R = await E("(()=>{const g=id=>document.getElementById(id).getBoundingClientRect();const c=g('cv'),b=g('bar'),m=g('cmdrow'),s=g('stat'),d=g('dock'),w=document.getElementById('cvwrap');return {iw:innerWidth,ih:innerHeight,cv:[c.left,c.top,c.width,c.height],bar:[b.top,b.height],cmd:[m.top,m.height],stat:[s.top,s.bottom,s.left,s.width],dock:[d.top,d.bottom,d.left,d.width],wrap:w?[w.getBoundingClientRect().left,w.getBoundingClientRect().top,w.getBoundingClientRect().width,w.getBoundingClientRect().height]:null,barz:getComputedStyle(document.getElementById('bar')).position,cmdz:getComputedStyle(document.getElementById('botwrap')).position,bw:(()=>{const q=document.getElementById('botwrap').getBoundingClientRect();return [q.top,q.bottom,q.height]})()}})()");
 ok("canvas fills the viewport (412x915 from 0,0)", R && R.cv[0] === 0 && R.cv[1] === 0 && Math.abs(R.cv[2] - R.iw) < 1.5 && Math.abs(R.cv[3] - R.ih) < 1.5);
 ok("canvas runs behind the top bar", R && R.bar[0] === 0 && R.cv[1] === 0 && R.cv[3] > R.bar[1]);
 ok("canvas runs behind the command row", R && R.cmd[0] > R.ih * 0.6 && R.cv[3] > R.cmd[0]);
 ok("top bar floats, not in flow", R && R.barz === "fixed");
 ok("command row floats at the bottom", R && R.cmdz === "fixed" && Math.abs(R.bw[1] - R.ih) < 1 && Math.abs(R.cmd[0] + R.cmd[1] - R.bw[1]) < 8);
 ok("status line sits below the bar, not under it", R && R.stat[0] >= R.bar[1] - 1 && R.stat[0] < R.ih * 0.35);
 ok("status line has room to read", R && R.stat[3] > 60 && R.stat[1] - R.stat[0] > 8);
 ok("right rail stops above the bottom bars", R && R.dock[1] <= R.cmd[0] + 2);
 ok("rail is on the right edge of the viewport", R && R.dock[2] + R.dock[3] > R.iw - 12);

 // tour ring still lands on the real control with the floating bars
 await E("localStorage.removeItem('osacad_tour_v1');APP.doc.ents.length=0;draw();__tour.start();1"); await sleep(500);
 const ring = await E("(()=>{const g=document.getElementById('tourring'),d=document.getElementById('cmdrow');if(!g)return {ring:false};const r=g.getBoundingClientRect(),q=d.getBoundingClientRect();return {ring:true,dt:Math.abs(r.top-q.top),db:Math.abs(r.bottom-q.bottom),inside:r.top>=0&&r.bottom<=innerHeight+1}})()");
 console.log("RINGDBG",JSON.stringify(ring),JSON.stringify(await E("({card:!!document.getElementById('tourcard'),ring:!!document.getElementById('tourring'),at:window.__tour&&__tour.at(),st:document.readyState,gp:!!document.getElementById('guidep'),wiz:!!document.getElementById('wizwrap'),ents:(window.APP&&APP.doc&&APP.doc.ents.length),ls:localStorage.getItem('osacad_tour_v1')})")));ok("tour ring lands on the command row", ring && ring.ring === true && ring.dt < 10 && ring.db < 10);
 ok("tour ring stays inside the viewport", ring && ring.ring === true && ring.inside === true);
 ok("tour card does not cover the command row", (await E("(()=>{const c=document.getElementById('tourcard');if(!c)return true;const a=c.getBoundingClientRect(),d=document.getElementById('cmdrow').getBoundingClientRect();return a.bottom<=d.top+2})()")) === true);
 await shot("/tmp/layout_after_tour.png");
 await E("__tour.stop();1");

 // tap accuracy: real mouse input at a screen point must land at that same screen point
 await E('APP.setTool("LINE")');
 const before = await E("APP.doc.ents.length");
 await click(140, 300); await sleep(60); await click(300, 620); await sleep(120);
 const tap = await E("(()=>{const n=APP.doc.ents.length;const e=APP.doc.ents[n-1];if(!e)return {n:n};const sc=q=>W2S(q);const a=sc(e.a),b=sc(e.b);const r=document.getElementById('cv').getBoundingClientRect();return {n:n,a:a,b:b,t:e.t,rect:[r.left,r.top]}})()");
 ok("line tool draws from two taps", tap && tap.n === before + 1 && tap.t === "LINE");
 ok("first tap lands under the finger (140,300)", tap && Math.abs(tap.a[0] - 140) < 2 && Math.abs(tap.a[1] - 300) < 2);
 ok("second tap lands under the finger (300,620)", tap && Math.abs(tap.b[0] - 300) < 2 && Math.abs(tap.b[1] - 620) < 2);
 ok("canvas origin is the viewport origin", tap && tap.rect[0] === 0 && tap.rect[1] === 0);
 await shot("/tmp/layout_after_tap.png");

 // a drag in the drawing area still pans, and a drag that starts on the command row does not
 const pan = await E("(()=>{const v0=APP.view();return v0})()");
 await mouse("mousePressed", 200, 450);
 for (let i = 1; i <= 6; i++) await mouse("mouseMoved", 200 + i * 8, 450 + i * 6);
 await mouse("mouseReleased", 248, 486); await sleep(80);
 const pan2 = await E("APP.view()");
 ok("a drag in the middle of the screen still reaches the drawing", pan && pan2 && (Math.abs(pan2.ox - pan.ox) > 0.5 || Math.abs(pan2.oy - pan.oy) > 0.5));

 // the stick keeps clear of the floating command row
 const joy = await E("(()=>{try{localStorage.removeItem('bldgen_joypos');joyPos=null;const p=joyLoadPos();return p}catch(e){return 'EXC:'+e.message}})()");
 ok("the stick sits inside the drawing, clear of the bars", joy && joy[0] > 0 && joy[1] > 0 && joy[1] < 915 - 60);

 ok("no page errors", errs.length === 0);
 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
