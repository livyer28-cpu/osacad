/* RC72k: the grid cut-and-fill screen must say what the typed rows are and how many cells they make.
   Osama read "2 cells" on a 2 x 3 grid as the row count; the screen now prints the cell grid as well. */
const { spawn } = require("child_process"), fs = require("fs");
const URL = "file://" + __dirname + "/cad.html";
const sleep = ms => new Promise(r => setTimeout(r, ms));
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log("PASS " + n); } else { fail++; console.log("FAIL " + n + (x ? " :: " + x : "")); } };
(async () => {
  const PROF = "/tmp/prof_vol_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=9357", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:9357/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; return r.exceptionDetails ? "EXC:" + ((r.exceptionDetails.exception || {}).description || "") : r.result.value; };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const nav = async () => { await send("Page.navigate", { url: URL }); await sleep(1100); };
  const setv = async (f, v) => E("(()=>{const i=document.getElementById(" + JSON.stringify(f) + ");i.value=" + JSON.stringify(v) + ";i.dispatchEvent(new Event('input'));return 1})()");
  const out = () => E("document.getElementById('tout')?document.getElementById('tout').textContent:''");
  const calc = async () => { await E("(()=>{const b=[...document.querySelectorAll('#wiz button')].find(x=>/احسب|Calculate/.test(x.textContent));if(b)b.click();return !!b})()"); await sleep(150); };

  await nav(); await E("localStorage.clear()"); await nav();
  await E("try{setLang('ar')}catch(e){};try{var k=document.getElementById('role_later');if(k)k.click();}catch(e){};1"); await sleep(500);
  const runCase = async (rows) => {
    await E("TRADESUI.SCREENS.vol()"); await sleep(250);
    await setv("f_vol_mark", "EX1"); await setv("f_vol_unit", "m"); await setv("f_vol_dx", "10"); await setv("f_vol_dy", "10"); await setv("f_vol_level", "100");
    await setv("f_vol_rows", rows);
    await calc();
    return await out();
  };
  let o = await runCase("101,102,103\n103,104,105");
  ok("the read-back names the typed rows as levels", /2 صفوف × 3 أعمدة من المناسيب/.test(o), o.slice(0, 220));
  ok("the read-back states the cell grid 1 x 2", /خلايا 1 × 2/.test(o), o.slice(0, 260));
  ok("cells 2, area 200, cut 600 for a 2 x 3 level grid", /عدد الخلايا\s*2/.test(o) && /200/.test(o) && /600/.test(o), o.slice(0, 400));
  ok("the input hint says every number is a level at a crossing", /كل رقم منسوب عند نقطة تقاطع/.test(await E("document.body.innerText")), "");

  o = await runCase("101,102,103,104\n103,104,105,106\n105,106,107,108");
  ok("3 x 4 level grid reads as 2 x 3 cells and 6 cells total", /خلايا 2 × 3/.test(o) && /عدد الخلايا\s*6/.test(o), o.slice(0, 300));
  ok("area 600 for six 10 x 10 cells", /600/.test(o), o.slice(0, 400));

  await E("try{setLang('en')}catch(e){};1"); await sleep(400);
  o = await runCase("101,102,103\n103,104,105");
  ok("English says levels and gives the cell grid", /columns of levels/.test(o) && /1 x 2 cells/.test(o), o.slice(0, 260));
  ok("no page errors", (await E("window.__errs?window.__errs.length:0")) === 0);

  console.log("RESULT failed=" + fail + " total=" + (pass + fail));
  try { ch.kill(); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
