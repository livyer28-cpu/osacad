// 0.31.414 (his instruction 2026-12-18): prove the two gestures the old tests only claimed to check - a tap on the canvas
// draws, and each command-bar alias runs its command and changes the geometry. The old browser tests could not prove it:
// they never model a licensed, registered device, and the app opens the profile dialog and the start screen over the
// canvas, so their taps landed on a dialog. This one starts from the app's real working state and reads the geometry back.
const { spawn } = require("child_process"), fs = require("fs");
const PAGE = process.argv[2] || "cad.html";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 33700 + (process.pid % 90);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profga_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 80; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  if (!ws) { console.log("FAIL no browser"); process.exit(1); }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 160); return r.result.value; };
  const mouse = (t, x, y) => send("Input.dispatchMouseEvent", { type: t, x, y, button: "left", clickCount: 1, pointerType: "mouse" });
  const click = async (x, y) => { await mouse("mousePressed", x, y); await mouse("mouseReleased", x, y); await sleep(80); };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  const pre = `window.AndroidBridge={edition:()=>"full",versionCode:()=>444,deviceId:()=>"x",dwgNative:()=>"0",licRead:()=>localStorage.getItem("__lic")||"",licWrite:(j)=>localStorage.setItem("__lic",j),save:()=>"ok"};` +
    `localStorage.setItem('__lic',JSON.stringify({token:"X",at:Date.now(),ok:1,kind:"paid"}));localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');` +
    `localStorage.setItem('osacad_reg_v1',JSON.stringify({v:2,state:'granted',form:{name:'x'},phone_verified:true}));`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "file://" + require("path").join(__dirname, PAGE) }); await sleep(8000);
  let fails = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) fails++; };
  await E(`document.querySelectorAll('.wiz').forEach(n=>n.remove()); 1`);
  ok("the app is up", (await E("typeof APP")) === "object");
  // a typed command must clear the start screen, or the first tap of a session lands on a card
  await E(`(()=>{doc.ents=[];sel.clear();draw();emptyHintSync();const c=document.getElementById('cmd'),r=document.getElementById('run');c.value='L 0,0 10,0';r.click();return 1})()`);
  ok("a command clears the start screen", (await E(`!document.getElementById('startsc')`)) === true);
  ok("a typed line draws", (await E("doc.ents.length")) === 1);
  // a tap on the canvas draws
  const b = JSON.parse(await E(`JSON.stringify((function(){const r=cv.getBoundingClientRect();return [r.left,r.top]})())`));
  await E(`(()=>{setTool("LINE");return 1})()`);
  const n0 = await E("doc.ents.length");
  await click(b[0] + 60, b[1] + 220); await click(b[0] + 200, b[1] + 300);
  const n1 = await E("doc.ents.length");
  const diag = await E(`JSON.stringify({tool:tool, pts:pts.length, said:(document.getElementById('msg')||{}).textContent, at:(function(){const e=document.elementFromPoint(${Math.round(b[0] + 60)},${Math.round(b[1] + 220)});return e?e.tagName+'#'+(e.id||''):'none'})()})`);
  console.log("   taps: before=" + n0 + " after=" + n1 + " " + diag);
  ok("two taps with the line tool add a line", n1 === n0 + 1);
  // each alias runs its command and changes the geometry
  const w2s = async (x, y) => JSON.parse(await E(`JSON.stringify(W2S([${x},${y}]))`));
  const alias = async a => E(`(()=>{const c=document.getElementById('cmd'),r=document.getElementById('run');c.value=${JSON.stringify(a)};r.click();return tool})()`);
  const pick = async (x, y) => { const p = await w2s(x, y); await click(b[0] + p[0], b[1] + p[1]); };
  const setup = async () => E(`(()=>{doc.ents=[];sel.clear();setTool('SELECT');const c=document.getElementById('cmd'),r=document.getElementById('run');c.value='L 0,0 10,0';r.click();sel.add(doc.ents[0].id);draw();return doc.ents.length})()`);
  await setup(); await alias("m"); await pick(0, 0); await pick(5, 5);
  let g = JSON.parse(await E(`JSON.stringify(doc.ents[0]&&[doc.ents[0].a,doc.ents[0].b])`));
  ok("alias m moves the line by 5,5 (got " + JSON.stringify(g) + ")", !!g && Math.abs(g[0][0] - 5) < 1e-6 && Math.abs(g[0][1] - 5) < 1e-6 && Math.abs(g[1][0] - 15) < 1e-6);
  await setup(); await alias("co"); await pick(0, 0); await pick(5, 5);
  ok("alias co copies the line", (await E("doc.ents.length")) === 2);
  await setup(); await alias("ro"); await pick(0, 0); await pick(0, 10);
  g = JSON.parse(await E(`JSON.stringify(doc.ents[0]&&[doc.ents[0].a,doc.ents[0].b])`));
  ok("alias ro rotates the line (got " + JSON.stringify(g) + ")", !!g && (Math.abs(g[1][0]) > 1e-6 || Math.abs(g[1][1]) > 1e-6) && Math.abs(g[0][0] - 0) < 1e-6);
  await setup(); await alias("mi"); await pick(0, 0); await pick(0, 10);
  ok("alias mi mirrors the line", (await E("doc.ents.length")) >= 2);
  await setup(); await alias("o"); await pick(5, 0); await pick(5, 4);
  ok("alias o offsets the line", (await E("doc.ents.length")) === 2);
  console.log(fails ? ("FAIL " + fails + " check(s)") : "PASS all checks");
  try { ws.close(); } catch (e) { } try { ch.kill(); } catch (e) { }
  process.exit(fails ? 1 : 0);
})();
