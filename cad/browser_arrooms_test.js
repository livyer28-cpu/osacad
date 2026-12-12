// RC13: rooms screen in Arabic with Osama's exact input, placeholder example, stacked layout, 3 languages.
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const PROF = "/tmp/prof_ar__"+process.pid + Date.now();
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21003", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21003/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; return r.exceptionDetails ? "EXC" : r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 360, height: 780, deviceScaleFactor: 2, mobile: true });
 await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(1000); await E("localStorage.clear()"); await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(1000);
 await E("__lz('trades');__lz('tradesui');1");
 for (const L of ["ar", "en", "fr"]) {
  await E(`setLang("${L}");TRADESUI.ST.v={};1`); await E("TRADESUI.SCREENS.pjrooms()");
  const ph = await E("document.getElementById('f_proj_rooms').placeholder");
  ok(L + ": rooms example placeholder shown", ph.split("\n").length >= 4 && /3/.test(ph));
  ok(L + ": label above the field, field full width", (await E("(()=>{const a=document.getElementById('f_proj_rooms').getBoundingClientRect(),w=document.getElementById('wiz').getBoundingClientRect();const sp=document.querySelector('#wiz label span').getBoundingClientRect();return a.width>w.width*0.85&&sp.bottom<=a.top+1})()")) === true);
  if (L === "en") {
   await E("(()=>{const u=document.getElementById('f_proj_unit');u.value='m';u.onchange();const r=document.getElementById('f_proj_rooms');r.value='Bed 3 x 4 x 5';r.oninput();document.getElementById('a_proj_pj_calc').click()})()");
   const o = await E("document.getElementById('tout').textContent");
   ok("en: ambiguous row is blocked with an English message (not the raw key)", /more than one length/i.test(o) && !/w_amb/.test(o));
  }
  if (L === "ar") {
   await E("(()=>{const u=document.getElementById('f_proj_unit');u.value='cm';u.onchange();const r=document.getElementById('f_proj_rooms');r.value='نوم٣ فى ٤\\nسفرة ٥ في ٦';r.oninput();document.getElementById('a_proj_pj_calc').click()})()");
   const o = await E("document.getElementById('tout').textContent");
   ok("ar: Osama's two rows are read (نوم and سفرة listed, 2 rooms) and a unit warning shows because 3 x 4 cm is tiny", /نوم/.test(o) && /سفرة/.test(o) && /أصغر من نص متر/.test(o));
   await E("(()=>{const r=document.getElementById('f_proj_rooms');r.value='نوم ٣ في ٤ في ٥';r.oninput();document.getElementById('a_proj_pj_calc').click()})()");
   ok("ar: ambiguous row is blocked with a message", /أكتر من طول/.test(await E("document.getElementById('tout').textContent")) && !/سفرة/.test(await E("document.getElementById('tout').textContent")));
   const b64 = (await send("Page.captureScreenshot", { format: "png" })).result.data; fs.writeFileSync("/tmp/arrooms.png", Buffer.from(b64, "base64"));
  }
  await E("TRADESUI.SCREENS.pjplot()"); ok(L + ": plot example placeholder", (await E("document.getElementById('f_proj_plotL').placeholder")).length > 3);
 }
 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
