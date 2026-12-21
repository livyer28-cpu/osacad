// RC80 first-run tour: five Arabic cards, dismissible, once only, never over an open drawing.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_tour_" + process.pid + Date.now(), URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21051", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21051/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
 ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; return r.exceptionDetails ? "EXC" : r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 const menuOpen = "(()=>[...document.querySelectorAll('button')].some(x=>x.offsetParent!==null&&(x.textContent||'').trim()==='صمم المشروع'))()";
 await send("Page.enable"); await send("Runtime.enable");
 await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
 const pre = "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');";
 const inj = await send("Page.addScriptToEvaluateOnNewDocument", { source: pre + "localStorage.removeItem('osacad_tour_v1');" });
 await send("Page.navigate", { url: URL }); await sleep(2600);

 ok("tour card shows on a first run", (await E("!!document.getElementById('tourcard')")) === true);
 ok("tour has five stops", (await E("window.__tour && window.__tour.count")) === 5);
 ok("card title is Arabic and not empty", /[\u0600-\u06FF]/.test(String(await E("document.getElementById('tourtitle').textContent"))));
 ok("card sits above the command row, not over the drawing", (await E("(()=>{const c=document.getElementById('tourcard').getBoundingClientRect(),d=document.getElementById('cmdrow').getBoundingClientRect();return c.bottom<=d.top+2})()")) === true);
 ok("command-box stop rings the command row", (await E("(()=>{const g=document.getElementById('tourring');if(!g)return false;const r=g.getBoundingClientRect(),d=document.getElementById('cmdrow').getBoundingClientRect();return Math.abs(r.top-d.top)<10})()")) === true);

 // walk the five stops with the real buttons
 const walk = [];
 for (let i = 0; i < 5; i++) {
  walk.push(await E("document.getElementById('tourdots').textContent + '|' + document.getElementById('tournext').textContent"));
  const menuStop = i >= 2;
  if (menuStop) ok("stop " + (i + 1) + " opens the menu and rings its item", (await E(menuOpen)) === true && (await E("!!document.getElementById('tourring')")) === true);
  await E("document.getElementById('tournext').click();1"); await sleep(420);
 }
 ok("stops advance 1..5 and the last button says تم", JSON.stringify(walk) === JSON.stringify(["1 / 5|التالي", "2 / 5|التالي", "3 / 5|التالي", "4 / 5|التالي", "5 / 5|تم"]));
 ok("finishing closes the card", (await E("!!document.getElementById('tourcard')")) === false);
 ok("finishing closes the menu the tour opened", (await E(menuOpen)) === false);
 ok("finishing records the once-only flag", (await E("localStorage.getItem('osacad_tour_v1')")) === "1");

 // guard: never over an open drawing
 await E("localStorage.removeItem('osacad_tour_v1'); designProject(true); 1"); await sleep(1500);
 ok("no card while a project is open", (await E("(__tour.start(), !!document.getElementById('tourcard'))")) === false);
 ok("no ring while a project is open", (await E("!!document.getElementById('tourring')")) === false);

 // skip path
 await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: inj.result.identifier });
 const inj2 = await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.clear();try{indexedDB.deleteDatabase('osacad')}catch(e){}" + pre + "localStorage.removeItem('osacad_tour_v1');" });
 await send("Page.navigate", { url: URL }); await sleep(2600);
 ok("skip button is there on a first run", (await E("!!document.getElementById('tourskip')")) === true);
 await E("document.getElementById('tourskip').click();1"); await sleep(400);
 ok("skipping closes the card and records the flag", (await E("!!document.getElementById('tourcard')")) === false && (await E("localStorage.getItem('osacad_tour_v1')")) === "1");

 // second load after the flag is set
 await send("Page.removeScriptToEvaluateOnNewDocument", { identifier: inj2.result.identifier });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.clear();try{indexedDB.deleteDatabase('osacad')}catch(e){}" + pre + "localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
 await send("Page.navigate", { url: URL }); await sleep(2800);
 ok("tour never shows again once finished", (await E("!!document.getElementById('tourcard')")) === false);
 ok("no page errors during the tour", errs.length === 0);
 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
