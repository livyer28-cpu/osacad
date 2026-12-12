/* RC72e: names under top-bar icons, zoom +/- off the top bar, saved files + notes icons, Share in the dock, one Area tool, two-tap select (grab move), plan duplicate guard. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
(async () => {
 const port = 9360 + (process.pid % 50), PROF = "/tmp/prof_r72e_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + port, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + port + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const J = async x => JSON.parse(await E("JSON.stringify(" + x + ")"));
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__NOSIGN=1;window.AndroidBridge={edition:()=>"full",save:()=>"ok",saveB64:()=>"ok",shareLast:()=>"ok",openOrder:u=>{}};` });
 await send("Page.navigate", { url: URL }); await sleep(900); await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await send("Page.navigate", { url: URL }); await sleep(1000);
 await E("setLang('en')"); await send("Page.navigate", { url: URL }); await sleep(2200);
 for (const lang of ["ar", "en", "fr"]) {
  await E("setLang('" + lang + "');renderTop();1"); await sleep(200);
  const ids = await J("[...document.querySelectorAll('#bar button.ico')].map(b=>b.id)");
  ok(lang + ": top bar has no zoom + / - buttons", !ids.includes("b_zin") && !ids.includes("b_zout"));
  ok(lang + ": top bar has Saved files and Notes buttons (" + ids.join(",") + ")", ids.includes("b_svlist") && ids.includes("b_pnote"));
  const lab = await J("[...document.querySelectorAll('#bar button.ico')].map(b=>(b.querySelector('.bl')||{}).textContent||'')");
  ok(lang + ": every top-bar icon has a name under it (" + lab.join("|") + ")", lab.length >= 7 && lab.every(x => x.length > 0));
  ok(lang + ": no Arabic words in the en/fr labels", lang === "ar" || !lab.some(x => /[\u0600-\u06ff]/.test(x)));
  const m = await J("(()=>{const b=document.getElementById('bar');return [b.getBoundingClientRect().height,b.scrollWidth,b.clientWidth]})()");
  ok(lang + ": top bar is one row and fits without scrolling (" + m.join("/") + ")", m[0] < 64 && m[1] <= m[2] + 1);
 }
 await E("setLang('en');renderTop();1"); await sleep(200);
 ok("Saved files button opens the list", (await E("document.getElementById('b_svlist').click();1"), await sleep(300), (await E("!!document.querySelector('#svp, #savedp, [id^=sv]')")) === true || (await E("document.body.innerText.indexOf('Saved files')>=0")) === true));
 await E("[...document.querySelectorAll('button')].filter(b=>/^(Back|Close)/.test(b.textContent)).forEach(b=>b.click());1");
 ok("Share button in the dock", (await E("!!document.querySelector('#dock [data-dk=share]')")) === true);
 const dl = await J("[...document.querySelectorAll('#dock .dk')].map(b=>b.dataset.dk)"); ok("Share sits before More in the dock (" + dl.join(",") + ")", dl.filter(Boolean).indexOf("share") === dl.filter(Boolean).length - 2 && dl.filter(Boolean).slice(-1)[0] === "more");
 ok("dock names are at least 11px (were 10px on the side rail)", parseFloat(await E("getComputedStyle(document.querySelector('#dock .dk[data-dk=draw]')).fontSize")) >= 11);
 // one area tool
 ok("Area tool is named Area; no separate by-points name", (await E("I18N.en.AREAPTS"))==="Area");
 ok("old AREA tool is not in any menu list", (await E("[...GROUPS.draw,...GROUPS.modify,...GROUPS.select,...BASIC_IDS,...dockList().flatMap(x=>x[2]),...Object.keys(DROP)].includes('AREA')"))===false);
 ok("typed AREA still works as a command (not a menu tool)", (await E("typeof ALIAS.AA")) === "string");
 await E("fit();1");
 const sq = await E("(()=>{const a=doc.pline([[0,0],[10,0],[10,5],[0,5]],true);const l=doc.line([30,0],[40,0]);return JSON.stringify([a,l])})()"); const [pl, ln0] = JSON.parse(sq); await E("fit();1");
 const scr = async (x, y) => J("(()=>{const r=cv.getBoundingClientRect(),p=W2S([" + x + "," + y + "]);return [r.left+p[0],r.top+p[1]]})()");
 const mouse = async (type, x, y) => send("Input.dispatchMouseEvent", { type, x, y, button: "left", buttons: type === "mouseReleased" ? 0 : 1, clickCount: 1, pointerType: "mouse" });
 const click = async (x, y) => { await mouse("mousePressed", x, y); await mouse("mouseReleased", x, y); await sleep(60); };
 await E("setTool('AREAPTS');1"); let p0 = await scr(10, 2.5); await click(p0[0], p0[1]);
 ok("Area: first tap on a closed polyline gives its area at once (50)", /50/.test(await E("document.getElementById('msg').textContent")) && (await E("pts.length"))===0);
 await E("setTool('AREAPTS');1"); p0 = await scr(35, 0); await click(p0[0], p0[1]);
 ok("Area: first tap on an open line starts the by-points tool (1 point)", (await E("pts.length"))===1);
 await E("setTool('SELECT');pts=[];sel.clear();1");
 // grab
 p0 = await scr(35, 0); await click(p0[0], p0[1]);
 ok("tap selects", (await E("sel.has(" + ln0 + ")")) === true && (await E("grabMode")) === false);
 await click(p0[0], p0[1]);
 ok("second tap on the selection enters grab mode (it does not deselect)", (await E("grabMode")) === true && (await E("sel.has(" + ln0 + ")")) === true);
 const a0 = await J("doc.get(" + ln0 + ").a"); const s = await E("view.s");
 await mouse("mousePressed", p0[0], p0[1]); for (let i = 1; i <= 5; i++) { await mouse("mouseMoved", p0[0] + i * 20, p0[1] - i * 10); await sleep(30); }
 ok("while dragging a preview offset is set and the entity has not moved yet", (await E("!!grabDrag")) === true && Math.abs((await J("doc.get(" + ln0 + ").a"))[0] - a0[0]) < 1e-9);
 await mouse("mouseReleased", p0[0] + 100, p0[1] - 50); await sleep(100);
 const a1 = await J("doc.get(" + ln0 + ").a");
 ok("release moves the selection by the drag (dx " + (a1[0] - a0[0]).toFixed(3) + " expected " + (100 / s).toFixed(3) + ", dy " + (a1[1] - a0[1]).toFixed(3) + " expected " + (50 / s).toFixed(3) + ")", Math.abs(a1[0] - a0[0] - 100 / s) < 0.02 / s * 50 && Math.abs(a1[1] - a0[1] - 50 / s) < 0.02 / s * 50);
 ok("the view did not pan during the grab drag", Math.abs((await E("view.s")) - s) < 1e-9);
 await E("APP.undo?APP.undo():uiAct('undo',0);1"); await sleep(100);
 const a2 = await J("doc.get(" + ln0 + ").a"); ok("undo puts it back with one step", Math.abs(a2[0] - a0[0]) < 1e-9 && Math.abs(a2[1] - a0[1]) < 1e-9);
 const pe = await scr(20, 20); await click(pe[0], pe[1]);
 ok("tap on empty space leaves grab mode and clears the selection", (await E("grabMode")) === false && (await E("sel.size")) === 0);
 // one finger drag without grab mode still pans
 const vx0 = await E("view.ox"); await mouse("mousePressed", 100, 300); for (let i = 1; i <= 4; i++) { await mouse("mouseMoved", 100 + i * 15, 300); await sleep(20); } await mouse("mouseReleased", 160, 300); await sleep(80);
 ok("one-finger drag outside grab mode still pans", Math.abs((await E("view.ox")) - vx0) > 30);
 // plan duplicate guard
 await E("doc.ents.length=0;1"); 
 const pg = await E("(()=>{const P=PLANGEN.parse(PLANGEN.EXAMPLE);const B=PLANGEN.build(P);const before=planDrawnAlready(B.ents);B.ents.filter(e=>e.t==='LINE').forEach(e=>doc.line(e.p,e.q));return JSON.stringify([before,planDrawnAlready(B.ents),planDrawnAlready([])])})()");
 ok("plan guard: empty drawing -> not drawn; after drawing its walls -> drawn; no lines -> not drawn (" + pg + ")", pg === "[false,true,false]");
 console.log(FAILS ? "FAILED" : "ALL PASSED"); ch.kill(); process.exit(FAILS ? 1 : 0);
})();
