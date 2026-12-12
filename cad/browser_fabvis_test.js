/* RC36: the orange cancel/end-tool button is visible, inside the screen, not covered by the toolbar/dock/status line, and a real touch on it ends the tool.
   411x836 viewport, every measure and dimension tool. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_fv_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21130", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21130/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (m2, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m2, params: p })) });
 const ev = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2.625, mobile: true });
 const boot = async () => { await send("Page.navigate", { url: URL }); await sleep(900) };
 await boot(); await ev("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await boot(); await ev('setLang("en")'); await boot();
 const tools = (process.env.TOOLS || "DIST,DIM,DIMLIN,DIMRAD,DIMDIA,AREA,AREAPTS,MEASRAD,MEASDIA,VOL").split(",");
 await ev("APP.doc.ents.length=0;1"); await ev("(()=>{const i=document.getElementById('cmd');i.value='CIRCLE 10,10 5';document.getElementById('run').click()})()");
 for (const tool of tools) {
   await ev("APP.setTool('" + tool + "');1"); await sleep(250);
   const r = JSON.parse(await ev(`(()=>{const b=document.getElementById('fab_enter');if(!b)return JSON.stringify({none:1});const q=b.getBoundingClientRect(),cx=q.left+q.width/2,cy=q.top+q.height/2,top=document.elementFromPoint(cx,cy);const cs=getComputedStyle(b);return JSON.stringify({l:q.left,t:q.top,r:q.right,b:q.bottom,w:q.width,h:q.height,vw:innerWidth,vh:innerHeight,txt:b.textContent,bg:cs.backgroundColor,hit:top===b||b.contains(top),topTag:top&&(top.id||top.tagName)})})()`));
   ok(tool + ": cancel button exists", !r.none);
   if (r.none) continue;
   ok(tool + ": inside the screen (" + Math.round(r.l) + "," + Math.round(r.t) + " " + Math.round(r.w) + "x" + Math.round(r.h) + ")", r.l >= 0 && r.t >= 0 && r.r <= r.vw && r.b <= r.vh);
   ok(tool + ": not covered by another element (top element " + r.topTag + ")", r.hit);
   ok(tool + ": at least 44 px tall and has a label '" + r.txt + "'", r.h >= 44 && r.txt.trim().length > 0);
   ok(tool + ": orange background " + r.bg, r.bg === "rgb(224, 138, 0)");
   const cx = r.l + r.w / 2, cy = r.t + r.h / 2; await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: cx, y: cy, id: 1 }] }); await sleep(40); await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(250);
   ok(tool + ": a real touch on it ends the tool (tool now " + (await ev("APP.tool")) + ")", (await ev("APP.tool")) === "SELECT");
 }
 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
