// 0.31.257: the "no drawing open" line. It must appear only when the drawing is empty and no command is running, carry
// the two small buttons in the same line, and get out of the way the moment the user draws, opens a file or starts a
// command. Nothing about it may sit over the canvas.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 38400 + (process.pid % 300);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profes_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") { const e = d.params.exceptionDetails; errs.push(((e.exception && e.exception.description) || e.text || "").split("\n")[0]); } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").split("\n")[0]; return r.result ? r.result.value : undefined; };
  let fails = 0; const ok = (n, c, d) => { console.log((c ? "PASS " : "FAIL ") + n + (d ? " :: " + d : "")); if (!c) fails++; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(4600);

  const st = async () => JSON.parse(await E(`(function(){ const el=document.getElementById('msg'); const bs=[...el.querySelectorAll('button')];
    return JSON.stringify({ents:doc.ents.length, shown:el.style.display==='flex'&&el.textContent.trim().length>0, text:el.textContent.trim().slice(0,60), buttons:bs.map(b=>b.textContent), es:el.classList.contains('es'), tool:(typeof tool==='string'?tool:'')}) })()`));

  let s = await st();
  ok("empty app shows the line", s.shown && s.ents === 0, JSON.stringify({ text: s.text }));
  ok("it carries exactly the two small buttons", s.buttons.length === 2 && s.buttons[0] === "فتح ملف" && s.buttons[1] === "جديد", JSON.stringify(s.buttons));
  ok("the buttons live inside the existing message bar, not in a new overlay", await E(`(function(){
      const el=document.getElementById('msg'); const bs=[...el.querySelectorAll('button')];
      const inBar = bs.length===2 && bs.every(b=>b.parentElement===el) && el.parentElement && el.parentElement.id==='botwrap';
      const extra = [...document.querySelectorAll('#cvwrap > div')].filter(d=>{const c=getComputedStyle(d);return c.display!=='none'&&d.getBoundingClientRect().height>50}).map(d=>d.id||d.className);
      return inBar && extra.length===0; })()`) === true);
  ok("the buttons are small (26px, not a full-width row)", await E("(function(){const b=document.querySelector('#msg button');return b?Math.round(b.getBoundingClientRect().height):-1})()") <= 30);

  // drawing a line hides it
  await E("(function(){doc.line([0,0],[100,0]); doc._v=(doc._v||0)+1; draw(); return 1})()"); await sleep(200);
  s = await st();
  ok("drawing something hides the line", !s.shown && s.ents === 1, JSON.stringify({ shown: s.shown, ents: s.ents }));

  // clearing the drawing brings it back
  await E("(function(){doc.ents.length=0; doc._v=(doc._v||0)+1; draw(); return 1})()"); await sleep(200);
  s = await st();
  ok("clearing the drawing brings it back", s.shown && s.ents === 0, JSON.stringify({ shown: s.shown }));

  // a command in progress keeps it away
  await E("(function(){setTool('LINE'); return 1})()"); await sleep(150);
  s = await st();
  ok("a running command hides it", !s.shown, JSON.stringify({ tool: s.tool, shown: s.shown }));
  await E("(function(){pts.push([10,10]); draw(); return 1})()"); await sleep(150);
  s = await st();
  ok("a collected point hides it", !s.shown, JSON.stringify({ shown: s.shown }));
  await E("(function(){pts.length=0; setTool('SELECT'); draw(); return 1})()"); await sleep(200);
  s = await st();
  ok("back to idle it returns", s.shown, JSON.stringify({ shown: s.shown }));

  ok("no page errors", errs.length === 0, errs.slice(0, 3).join(" | "));
  console.log(fails ? "FAILED " + fails : "ALL OK");
  ch.kill(); process.exit(fails ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
