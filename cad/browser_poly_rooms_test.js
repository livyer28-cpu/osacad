// Rooms are polygons: the area on the room is the outline's area (shoelace), not its bounding box.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900), HTTP = 8500 + (process.pid % 90);
(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(HTTP)], { cwd: __dirname, stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { const r = await fetch("http://127.0.0.1:" + HTTP + "/"); if (r.ok) break; } catch (e) { } await sleep(200); }
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-web-security", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profpoly_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") { const x = d.params.exceptionDetails; errs.push(((x.exception && x.exception.description) || x.text || "").slice(0, 200)); } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 250); return r.result.value; };
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "http://127.0.0.1:" + HTTP + "/cad.html?test=1&v=" + Date.now() }); await sleep(2600);
  await E("(()=>{openWizard();document.getElementById('w_bd_open').click();return 1})()"); await sleep(500);
  // one room per shape. Hand areas: rectangle 6x4 = 24; L 6x6 minus 3x3 = 27; U 9x6 minus 3x4 = 42;
  // five-sided 4x3 box (12) plus a 4-wide 2-high triangle (4) = 16.
  const res = await E(`(()=>{ const F=window.__boardState();
    const mk=(n,pts)=>({name:n,x:0,y:0,w:1,h:1,pts,kind:"room",win:true,lock:false,adj:""});
    F.floors[0].rooms=[
      Object.assign(mk("rect",[[0,0],[6,0],[6,4],[0,4]]),{x:0,y:0,w:6,h:4}),
      mk("L",[[7,0],[13,0],[13,3],[10,3],[10,6],[7,6]]),
      mk("U",[[0,7],[9,7],[9,13],[6,13],[6,9],[3,9],[3,13],[0,13]]),
      mk("P5",[[10,7],[14,7],[14,10],[12,12],[10,10]])];
    F.sel=-1; window.__boardRender();
    const out=[];
    F.floors[0].rooms.forEach((r,i)=>{ const g=document.getElementById('w_bd_r'+i); const ts=g?g.querySelectorAll('text'):[]; out.push({name:r.name, txt:ts.length>1?ts[1].textContent:'', poly:g&&g.firstChild?g.firstChild.getAttribute('points'):null}); });
    return JSON.stringify(out); })()`);
  let got = []; try { got = JSON.parse(res); } catch (e) { ok("the four shapes render (" + String(res).slice(0, 120) + ")", false); }
  const want = { rect: 24, L: 27, U: 42, P5: 16 };
  got.forEach(g => { const m = /=\s*([0-9.]+)\s*m/.exec(g.txt || ""); const a = m ? +m[1] : NaN;
    ok(g.name + ": the room shows the outline area " + a + " m² (hand calc " + want[g.name] + ")", Math.abs(a - want[g.name]) < 0.02 && !!g.poly); });
  ok("all four shapes drew a polygon, not a box", got.length === 4 && got.every(g => g.poly && g.poly.split(" ").length === (g.name === "rect" ? 4 : g.name === "L" ? 6 : g.name === "U" ? 8 : 5)));
  const gate = await E("(()=>{const b=document.getElementById('w_bd_finish');const m=document.getElementById('w_bd_msg');return {disabled:!!b.disabled,txt:m?m.textContent.slice(-90):''}})()");
  ok("finish is blocked while a room is not rectangular, with the reason shown (" + (gate && gate.disabled) + ")", gate && gate.disabled === true && /مستطيل/.test(gate.txt));
  const cells = await E("(()=>{const m=document.getElementById('w_bd_msg');return m?m.textContent:''})()");
  ok("the uncovered measure reports cells (" + (/مربعات غير مغطاة/.test(cells)) + ")", /مربعات غير مغطاة/.test(cells));
  const real = errs.filter(x => !/localStorage|Access is denied/.test(x));
  ok("no page errors (" + real.slice(0, 2).join(" | ").slice(0, 200) + ")", real.length === 0);
  console.log(log.join("\n"));
  ch.kill(); srv.kill(); process.exit(process.exitCode || 0);
})();
