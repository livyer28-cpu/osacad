// His instruction: the pointer stick comes back AND stays alongside the alternative, not replaced by it.
// This proves both shapes exist as a setting, that either can be chosen, that the choice survives a
// restart, and that the two shapes actually draw differently.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_jp_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const PORT = 21190 + (process.pid % 40);
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(200) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result ? r.result.value : undefined };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 1, mobile: true });
  const log = [], ok = (n, c, d) => { log.push((c ? "PASS " : "FAIL ") + n + (d ? " :: " + d : "")); if (!c) process.exitCode = 1; };

  const boot = async (clear) => {
    await send("Page.navigate", { url: URL }); await sleep(900);
    if (clear) await E("localStorage.clear();localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');1");
    await E("localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');1");
    await send("Page.navigate", { url: URL }); await sleep(900);
    await E("(()=>{const st=document.createElement('style');st.textContent='#tourcard,#tourring,#coach{display:none !important}';document.head.appendChild(st);1})()");
    await E("try{setLang('ar')}catch(e){};1");
  };
  await boot(true);

  ok("the default is the stick he had before the crosshair", (await E("joyPointer()")) === "arrow", await E("joyPointer()"));
  ok("both shapes exist in the code", (await E("JSON.stringify(JOY_POINTER_SHAPES)")) === '["arrow","crosshair","none"]', await E("JSON.stringify(JOY_POINTER_SHAPES)"));

  // the settings screen offers all three, and choosing one sticks
  await E("try{openSettings()}catch(e){};1"); await sleep(300);
  const row = async () => JSON.parse(await E("JSON.stringify([...(document.querySelectorAll('#set_joyptr button')||[])].map(b=>({v:b.dataset.v,t:b.textContent.trim()})))"));
  const buttons = await row();
  ok("the settings screen has a pointer-shape row with all three choices", buttons.length === 3, JSON.stringify(buttons));
  const click = async v => { await E("(()=>{const b=[...document.querySelectorAll('#set_joyptr button')].find(x=>x.dataset.v==='" + v + "');if(!b)return 'missing';b.click();return 'ok'})()"); await sleep(200); };
  await click("crosshair");
  ok("choosing the crosshair takes effect", (await E("joyPointer()")) === "crosshair", await E("joyPointer()"));
  ok("the choice is stored on the device", (await E("localStorage.getItem('bldgen_joypointer')")) === "crosshair");

  // restart: the choice must survive
  await boot(false);
  ok("the choice survives a restart", (await E("joyPointer()")) === "crosshair", await E("joyPointer()"));
  ok("the row shows the stored choice after a restart", (await E("(()=>{try{openSettings()}catch(e){};const b=[...document.querySelectorAll('#set_joyptr button')].find(x=>x.dataset.v==='crosshair');return b?/✓/.test(b.textContent):'no row'})()")) !== false);

  // and the stick comes back, still alongside the crosshair
  await click("arrow");
  ok("the stick can be chosen again", (await E("joyPointer()")) === "arrow");
  await boot(false);
  ok("the stick choice survives a restart", (await E("joyPointer()")) === "arrow", await E("joyPointer()"));

  // the two shapes really draw differently
  const drawn = async shape => E(`(()=>{joySetPointer("${shape}");const calls=[];const fake=new Proxy({},{get:(t,k)=>{if(k==="save"||k==="restore"||k==="beginPath"||k==="moveTo"||k==="lineTo"||k==="closePath"||k==="fill"||k==="stroke"||k==="arc"||k==="rect"||k==="strokeRect"||k==="fillRect")return(...a)=>{calls.push(k+":"+a.map(x=>Math.round(x)).join(","))};return undefined},set:()=>true});joyDrawPointer(fake,[10,10]);return calls.join("|")})()`);
  const a = await drawn("arrow"), c = await drawn("crosshair");
  ok("the arrow draws something", typeof a === "string" && a.length > 10, String(a).slice(0, 60));
  ok("the crosshair draws something", typeof c === "string" && c.length > 10 && c.indexOf("EXC") !== 0, String(c).slice(0, 60));
  ok("the two shapes are not the same drawing", a !== c);
  const n = await drawn("none");
  ok("none draws no path", !n || !/moveTo|lineTo|strokeRect|rect|arc/.test(n), String(n).slice(0, 60));
  await E("joySetPointer('arrow');1");

  console.log(log.join("\n"));
  console.log(process.exitCode ? "FAILURES" : "ALL PASSED");
  ws.close(); try { ch.kill("SIGKILL") } catch (e) { }
  process.exit(process.exitCode || 0);
})();
