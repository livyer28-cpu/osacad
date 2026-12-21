// 0.31.231 (his words: «النص بعد الكتابة ويبقا على الرسم لازم أتحكم في حجمه ومكانه»). A text on the drawing can be resized,
// turned, moved by number and reworded from the properties panel, and moved with a finger by the selection grab.
const { spawn } = require("child_process"); const fs = require("fs"); const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 37700 + (process.pid % 300), PROF = "/tmp/prof_tx_" + process.pid, URL = "file://" + __dirname + "/cad.html";
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(200); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 140); return r.result ? r.result.value : undefined; };
  const ok = (n, c, d) => { console.log((c ? "PASS " : "FAIL ") + n + (d ? " :: " + d : "")); if (!c) process.exitCode = 1; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  await send("Page.navigate", { url: URL }); await sleep(2400);
  await E("setLang('ar'); APP.doc.ents = []; APP.sel.clear(); APP.draw(); 1");
  const tid = await E("(()=>{const id=APP.doc.text([1,1],0.5,'غرفة');APP.draw();APP.sel.clear();APP.sel.add(id);return id})()");
  await E("showPanel('props')"); await sleep(300);
  ok("the properties panel offers the text editor for a text selection", (await E("!!document.getElementById('pn_tx_open')")) === true);
  await E("document.getElementById('pn_tx_open').click()"); await sleep(300);
  const fields = JSON.parse(await E(`JSON.stringify(['tx_h','tx_a','tx_x','tx_y','tx_s'].map(k=>!!document.getElementById(k)))`));
  ok("a selected text gets size, angle, position and wording fields", fields.every(Boolean), JSON.stringify(fields));
  // size
  await E(`(()=>{const i=document.getElementById('tx_h');i.value='1.2';i.onchange();return 1})()`); await sleep(150);
  ok("the size change lands on the entity", Math.abs((await E(`APP.doc.get(${tid}).h`)) - 1.2) < 1e-9, String(await E(`APP.doc.get(${tid}).h`)));
  // angle
  await E(`(()=>{const i=document.getElementById('tx_a');i.value='30';i.onchange();return 1})()`); await sleep(150);
  ok("the angle change lands on the entity", Math.abs((await E(`APP.doc.get(${tid}).ang`)) - 30) < 1e-9, String(await E(`APP.doc.get(${tid}).ang`)));
  // position
  await E(`(()=>{const i=document.getElementById('tx_x');i.value='4.5';i.onchange();return 1})()`); await sleep(150);
  ok("the position change lands on the entity", Math.abs((await E(`APP.doc.get(${tid}).p[0]`)) - 4.5) < 1e-9, String(await E(`APP.doc.get(${tid}).p[0]`)));
  // wording
  await E(`(()=>{const i=document.getElementById('tx_s');i.value='صالة';i.onchange();return 1})()`); await sleep(150);
  ok("the wording change lands on the entity", (await E(`APP.doc.get(${tid}).s`)) === "صالة");
  // one undo takes the last change back, not the whole text
  await E("document.getElementById('b_undo').click()"); await sleep(150);
  ok("undo steps back one change", (await E(`APP.doc.get(${tid}).s`)) === "غرفة", String(await E(`APP.doc.get(${tid}).s`)));
  // a non-text selection does not show text fields
  await E("(()=>{APP.doc.line([0,0],[2,0]);APP.draw();const l=APP.doc.ents.find(e=>e.t==='LINE');APP.sel.clear();APP.sel.add(l.id);showPanel('props');return 1})()"); await sleep(250);
  ok("a line selection offers no text editor", (await E("!!document.getElementById('pn_tx_open')")) === false);
  await send("Browser.close").catch(() => { }); ch.kill(); process.exit(process.exitCode || 0);
})();
