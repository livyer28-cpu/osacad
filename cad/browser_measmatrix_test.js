/* RC36 measure/dimension audit: DIST, DIM (aligned), DIMLIN (H/V), DIMRAD, DIMDIA placed with REAL touch events (CDP) at many angles, small/large lengths and large coordinates.
   Checks value, readable text angle, text next to its dimension line, text size on screen, survives reload (autosave) and DXF round trip. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_mm_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
const MINPX = 10; // committed dimension text must be at least this tall on screen when the dimension is >= 100 px long
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21120", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21120/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (m2, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m2, params: p })) });
 const ev = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const log = []; const fails = []; const ok = (n, c) => { if (c) log.push("PASS " + n); else { log.push("FAIL " + n); fails.push(n); process.exitCode = 1 } };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
 const boot = async () => { await send("Page.navigate", { url: URL }); await sleep(900); };
 await boot(); await ev("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await boot(); await ev('setLang("en")'); await boot();
 const touch = async (x, y) => { await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] }); await sleep(40); await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(110) };
 const rect = JSON.parse(await ev("JSON.stringify(document.getElementById('cv').getBoundingClientRect())"));
 const run = async c => { await ev("(()=>{const i=document.getElementById('cmd');i.value=" + JSON.stringify(c) + ";document.getElementById('run').click()})()"); await sleep(120); };
 const msg = () => ev("document.getElementById('msg').textContent");
 const reset = async () => { await ev("APP.doc.ents.length=0;APP.doc.layers={'0':{color:7}};APP.doc.cur='0';APP.setTool('SELECT');1"); };
 // world->page coords for a given view
 const setView = async (s, cxw, cyw) => { await ev(`(()=>{const v=APP.view();v.s=${s};v.ox=${rect.width / 2}-${s}*(${cxw});v.oy=${rect.height / 2}+${s}*(${cyw});APP.draw();return 1})()`); };
 const P = (s, cxw, cyw, x, y) => [rect.left + rect.width / 2 + s * (x - cxw), rect.top + rect.height / 2 - s * (y - cyw)];
 const dimEnts = () => ev("JSON.stringify(APP.doc.ents.filter(e=>e.layer==='DIM'))").then(JSON.parse);
 const txt = es => es.find(e => e.t === "TEXT");
 const readable = r => r >= 0 && r <= 90 || r >= 270 && r < 360;
 const check = (name, es, wantStr, wantRot, s, lineMid, lenPx) => {
   wantRot = wantRot != null && ((wantRot > 60 && wantRot <= 90) || (wantRot >= 270 && wantRot < 300)) ? 0 : wantRot; const tx = txt(es || []); if (!tx) { ok(name + ": a TEXT was written", false); return null; }
   ok(name + ": value " + tx.s + " == " + wantStr, tx.s === wantStr);
   ok(name + ": text angle readable (" + tx.rot + ")", readable(tx.rot));
   if (wantRot != null) { const d = Math.abs(((tx.rot - wantRot + 540) % 360) - 180); ok(name + ": text angle " + tx.rot + " matches line direction " + wantRot, d < 0.5 || Math.abs(d - 180) < 0.5 ? true : false); }
   const px = tx.h * s; if (lenPx >= 100) ok(name + ": text height on screen " + px.toFixed(1) + " px >= " + MINPX, px >= MINPX);
   if (lineMid) { const rr = tx.rot * Math.PI / 180, w = 0.6 * tx.h * tx.s.length, cxp = tx.p[0] + w / 2 * Math.cos(rr), cyp = tx.p[1] + w / 2 * Math.sin(rr); const dpx = Math.hypot(cxp - lineMid[0], cyp - lineMid[1]) * s; ok(name + ": text sits on its dimension line (" + dpx.toFixed(0) + " px from mid)", dpx < Math.max(60, lenPx * 0.35)); }
   return tx; };
 const ANG = [0, 30, 45, 60, 90, 135, 180, 270], fmt = v => { let t = v.toFixed(v >= 1 ? 2 : 6); if (t.indexOf(".") >= 0) t = t.replace(/0+$/, "").replace(/\.$/, ""); return t; };
 // ---- DIM (aligned) and DIMLIN by touch ----
 for (const [X0, Y0] of [[0, 0], [1e6, 2e6]]) for (const ang of ANG) {
   const s = 14, L = 14, r = ang * Math.PI / 180, cxw = X0 + 13, cyw = Y0 + 18, a = [cxw - L / 2 * Math.cos(r), cyw - L / 2 * Math.sin(r)], b = [cxw + L / 2 * Math.cos(r), cyw + L / 2 * Math.sin(r)];
   const nx = -Math.sin(r), ny = Math.cos(r), tag = "@" + ang + "deg" + (X0 ? " far" : "");
   await reset(); await run("LINE " + a.join(",") + " " + b.join(",")); await setView(s, cxw, cyw);
   await ev("APP.setTool('DIM');1"); const pa = P(s, cxw, cyw, ...a), pb = P(s, cxw, cyw, ...b), pc = P(s, cxw, cyw, cxw + nx * 3, cyw + ny * 3);
   await touch(...pa); await touch(...pb); await touch(...pc); let es = await dimEnts();
   const tx = check("DIM " + tag, es, fmt(L), ang, s, [cxw + nx * 3, cyw + ny * 3], L * s);
   // DIMLIN: pick H or V by the line direction
   await reset(); await run("LINE " + a.join(",") + " " + b.join(",")); await setView(s, cxw, cyw); await ev("APP.setTool('DIMLIN');1");
   const horiz = Math.abs(Math.cos(r)) >= Math.abs(Math.sin(r)), want = horiz ? Math.abs(L * Math.cos(r)) : Math.abs(L * Math.sin(r));
   const c3 = horiz ? [cxw, cyw + 4] : [cxw + 4, cyw]; await touch(...pa); await touch(...pb); await touch(...P(s, cxw, cyw, ...c3)); es = await dimEnts();
   check("DIMLIN " + tag, es, fmt(want), horiz ? 0 : 90, s, null, want * s);
 }
 // ---- small and large lengths on a phone-sized view (screen length about 120 px, the usual case) ----
 for (const [L, s] of [[0.05, 2400], [3.7, 32], [120, 1], [5e4, 0.0024]]) {
   const ang = 30, r = ang * Math.PI / 180, cxw = 7, cyw = 9, a = [cxw - L / 2 * Math.cos(r), cyw - L / 2 * Math.sin(r)], b = [cxw + L / 2 * Math.cos(r), cyw + L / 2 * Math.sin(r)], nx = -Math.sin(r), ny = Math.cos(r);
   await reset(); await run("LINE " + a.join(",") + " " + b.join(",")); await setView(s, cxw, cyw); await ev("APP.setTool('DIM');1");
   await touch(...P(s, cxw, cyw, ...a)); await touch(...P(s, cxw, cyw, ...b)); await touch(...P(s, cxw, cyw, cxw + nx * 30 / s, cyw + ny * 30 / s));
   check("DIM L=" + L + " (" + (L * s).toFixed(0) + " px long)", await dimEnts(), fmt(L), ang, s, null, L * s);
 }
 // ---- DIMRAD / DIMDIA by touch at many angles ----
 for (const ang of ANG) {
   const s = 14, R = 6, cxw = 13, cyw = 18, r = ang * Math.PI / 180;
   for (const tool of ["DIMRAD", "DIMDIA"]) {
     await reset(); await run("CIRCLE " + cxw + "," + cyw + " " + R); await setView(s, cxw, cyw); await ev("APP.setTool('" + tool + "');1");
     await touch(...P(s, cxw, cyw, cxw + R * Math.cos(r + 0.5), cyw + R * Math.sin(r + 0.5))); await touch(...P(s, cxw, cyw, cxw + 9 * Math.cos(r), cyw + 9 * Math.sin(r)));
     check(tool + " @" + ang + "deg", await dimEnts(), tool === "DIMRAD" ? "R6" : "DIA 12", null, s, null, R * s);
   }
 }
 // ---- DIST: value in the message, any angle ----
 for (const ang of ANG) { const s = 14, L = 14, r = ang * Math.PI / 180, cxw = 13, cyw = 18, a = [cxw - L / 2 * Math.cos(r), cyw - L / 2 * Math.sin(r)], b = [cxw + L / 2 * Math.cos(r), cyw + L / 2 * Math.sin(r)];
   await reset(); await run("LINE " + a.join(",") + " " + b.join(",")); await setView(s, cxw, cyw); await ev("APP.setTool('DIST');1"); await touch(...P(s, cxw, cyw, ...a)); await touch(...P(s, cxw, cyw, ...b));
   const m = await msg(); ok("DIST @" + ang + "deg message has 14 (" + String(m).slice(0, 60) + ")", /(^|[^0-9.])14(\.0+)?([^0-9]|$)/.test(String(m))); }
 // ---- persistence: autosave -> reload; DXF round trip ----
 await reset(); await run("LINE 0,0 20,10"); await setView(10, 10, 5); await ev("APP.setTool('DIM');1"); await touch(...P(10, 10, 5, 0, 0)); await touch(...P(10, 10, 5, 20, 10)); await touch(...P(10, 10, 5, 8, 12));
 const before = await dimEnts(); await sleep(1800); const dxfRt = JSON.parse(await ev("(()=>{const d=CAD.loadDXF(CAD.toDXF(APP.doc));return JSON.stringify(d.ents.filter(e=>e.t==='TEXT').map(e=>({s:e.s,rot:e.rot,h:e.h})))})()"));
 const tb = txt(before); ok("DXF round trip keeps the dimension text value and angle", dxfRt.some(e => tb && e.s === tb.s && Math.abs(e.rot - tb.rot) < 0.01 && Math.abs(e.h - tb.h) < 1e-6));
 await boot(); const after = await dimEnts(); ok("dimension entities survive reload (" + before.length + " before, " + after.length + " after)", before.length > 0 && after.length === before.length && JSON.stringify(txt(after)) === JSON.stringify(tb));
 console.log(log.join("\n")); console.log("TOTAL pass " + log.filter(l => l.startsWith("PASS")).length + " fail " + fails.length); ch.kill(); process.exit(process.exitCode || 0);
})();
