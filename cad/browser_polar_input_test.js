// RETIRED in 0.31.142: the stick / touchpad / virtual cursor was removed from the app, so this suite
// tests a feature that no longer exists. Kept in the tree for the record; it does not run.
console.log("SKIP retired: the stick/touchpad was removed from the app before 0.31.142, so this suite has nothing to test");
process.exit(0);
// RC86 polar entry: a distance and an angle typed by hand, applied on the stick panel's confirm.
// Tapping the angle display turns it into a field in place; the point lands at exactly base + L at
// that angle in drawing units, even when the on-screen radius would clamp.
const { spawn } = require("child_process");
const PROF = "/tmp/prof_pol_" + process.pid + Date.now(), URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  const touch = (type, x, y, pid) => E("(()=>{const cv=document.getElementById('cv');cv.dispatchEvent(new PointerEvent('" + type + "',{pointerId:" + pid + ",pointerType:'touch',isPrimary:" + (pid === 1) + ",bubbles:true,clientX:" + x + ",clientY:" + y + ",buttons:" + (type === "pointerup" ? 0 : 1) + "}));return 1})()");
  const tapAt = async (x, y) => { await touch("pointerdown", x, y, 1); await touch("pointerup", x, y, 1); await sleep(140); };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  const pre = "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('bldgen_joy','1');";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: URL }); await sleep(2600);
  const close = async () => { try { await send("Page.close"); } catch (e) { } try { ch.kill("SIGKILL"); } catch (e) { } try { require("fs").rmSync(PROF, { recursive: true, force: true }); } catch (e) { } };

  ok("no page errors on load", errs.length === 0);
  const dom = await E("(()=>{const g=id=>document.getElementById(id);return {span:!!g('joyangv'),inp:!!g('joyangi'),inpShown:g('joyangi')?getComputedStyle(g('joyangi')).display:'',spanShown:g('joyangv')?getComputedStyle(g('joyangv')).display:''}})()");
  ok("the panel carries an angle field, hidden until it is used", dom && dom.span && dom.inp && dom.inpShown === "none" && dom.spanShown !== "none");

  // no length yet: tapping the angle display asks for the length first and opens nothing
  await E("(()=>{APP.setTool('LINE');APP.draw();return 1})()"); await sleep(100);
  await tapAt(150, 400);
  await E("(()=>{document.getElementById('joyangv').click();return 1})()"); await sleep(150);
  const noLen = await E("(()=>{return {inp:getComputedStyle(document.getElementById('joyangi')).display,msg:document.getElementById('msg').textContent}})()");
  ok("with no length typed, the angle field stays shut and says the length comes first", noLen && noLen.inp === "none" && /الطول|length|longueur/i.test(noLen.msg || ""));

  // length then angle 30
  await E("(()=>{const i=document.getElementById('joylen');i.value='3.75';i.dispatchEvent(new Event('input'));return 1})()"); await sleep(120);
  await E("(()=>{document.getElementById('joyangv').click();return 1})()"); await sleep(150);
  const opened = await E("(()=>{const a=document.getElementById('joyangi');return {shown:getComputedStyle(a).display,val:a.value,focus:document.activeElement===a}})()");
  ok("tapping the angle opens a field in its place, prefilled with the live angle (" + (opened && opened.val) + ")", opened && opened.shown !== "none" && opened.val !== "");
  await E("(()=>{const a=document.getElementById('joyangi');a.value='30';a.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return 1})()"); await sleep(150);
  const after = await E("(()=>{return {typed:APP.joy.angTyped,span:document.getElementById('joyangv').textContent,inp:getComputedStyle(document.getElementById('joyangi')).display}})()");
  ok("a typed 30 is held for the confirm and shown (" + (after && after.span) + ")", after && Math.abs(after.typed - 30) < 1e-9 && after.inp === "none" && /^30/.test(after.span));

  const base = await E("APP.joy.base.slice()");
  await E("(()=>{document.getElementById('joyok').click();return 1})()"); await sleep(250);
  const seg = await E("(()=>{const e=APP.doc.ents[APP.doc.ents.length-1];return e&&e.t==='LINE'?{a:e.a,b:e.b}:null})()");
  const ex = [base[0] + 3.75 * Math.cos(Math.PI / 6), base[1] + 3.75 * Math.sin(Math.PI / 6)];
  const err = seg ? Math.hypot(seg.b[0] - ex[0], seg.b[1] - ex[1]) : 9;
  ok("confirm places the point at exactly base + 3.75 at 30 degrees (" + (seg && seg.b.map(v => +v.toFixed(6))) + ", off by " + err.toExponential(1) + ")", err < 1e-9);
  ok("the typed angle is spent after it is applied", (await E("APP.joy.angTyped")) === null);
  ok("the typed length stays in the field for the next point", (await E("document.getElementById('joylen').value")) === "3.75");

  // a length so long the on-screen radius would clamp: the drawing still gets the exact length
  await E("(()=>{APP.setTool('LINE');APP.draw();return 1})()"); await sleep(100);
  await tapAt(180, 420);
  await E("(()=>{const i=document.getElementById('joylen');i.value='500';i.dispatchEvent(new Event('input'));return 1})()"); await sleep(120);
  const b2 = await E("APP.joy.base.slice()");
  await E("(()=>{document.getElementById('joyangv').click();const a=document.getElementById('joyangi');a.value='90';a.dispatchEvent(new KeyboardEvent('keydown',{key:'Enter',bubbles:true}));return 1})()"); await sleep(200);
  const clamped = await E("(()=>{return {rad:APP.joy.rad}})()");
  await E("(()=>{document.getElementById('joyok').click();return 1})()"); await sleep(250);
  const seg2 = await E("(()=>{const e=APP.doc.ents[APP.doc.ents.length-1];return e&&e.t==='LINE'?{a:e.a,b:e.b}:null})()");
  const ex2 = [b2[0], b2[1] + 500];
  const err2 = seg2 ? Math.hypot(seg2.b[0] - ex2[0], seg2.b[1] - ex2[1]) : 9;
  ok("a 500 length places 500 in the drawing even though the on-screen radius is clamped to " + (clamped && Math.round(clamped.rad)) + " px (off by " + err2.toExponential(1) + ")", err2 < 1e-9);

  // Escape leaves the live angle alone
  await E("(()=>{APP.setTool('LINE');APP.draw();return 1})()"); await sleep(100);
  await tapAt(200, 430);
  await E("(()=>{const i=document.getElementById('joylen');i.value='4';i.dispatchEvent(new Event('input'));return 1})()"); await sleep(120);
  const a0 = await E("APP.joy.ang");
  await E("(()=>{document.getElementById('joyangv').click();const a=document.getElementById('joyangi');a.value='77';a.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}));return 1})()"); await sleep(150);
  const esc = await E("(()=>{return {typed:APP.joy.angTyped,ang:APP.joy.ang}})()");
  ok("Escape drops the typed angle and leaves the live one untouched", esc && esc.typed === null && esc.ang === a0);

  ok("no page errors during the run", errs.length === 0);
  await close();
  process.exit(process.exitCode || 0);
})();
