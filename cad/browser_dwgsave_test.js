// RC87 (his rule: the public build carries no GPL library). The lite edition ships without dwgwasm.js, without
// libosadwg.so and without the GPL notice, so every DWG entry has to say that plainly instead of failing on a
// missing asset, and nothing else may change: DXF still opens, measuring still works.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/proflite_" + process.pid;
const URLP = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 200); return r.result.value; };
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable"); await send("Runtime.enable"); await send("Emulation.setDeviceMetricsOverride", {width:412,height:860,deviceScaleFactor:2,mobile:true});
  const pre = `window.AndroidBridge={edition:()=>"lite",deviceId:()=>"ANDROIDID1234567890",licRead:()=>localStorage.getItem("__lic")||"",licWrite:(j)=>localStorage.setItem("__lic",j)};` +
    `localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');` +
    `localStorage.setItem('__lic',JSON.stringify({token:'PAID-CODE',at:Date.now(),ok:1,kind:'paid'}));`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: URLP }); await sleep(2600);
  if (String(await E("typeof window.AndroidBridge")) !== "object") { console.log("FAIL the page did not load its bridge (stale browser on the debug port)"); ch.kill(); process.exit(1); }

  for (const edition of ["full", "fast", "lite"]) {
    const res = await E(`(()=>{window.AndroidBridge.edition=()=>${JSON.stringify(edition)};setLang('ar');APP.ACT.savedwg();const m=document.getElementById('dwgno_msg');const label=document.getElementById('dwgno_dxf')?.textContent;return {txt:m?.textContent,label,rtl:m?.closest('[role=dialog]')?.dir};})()`);
    ok(edition + ": Save DWG explains in Arabic and offers DXF", res && /حفظ DWG مش في النسخة دي/.test(res.txt) && res.label==='احفظ DXF' && res.rtl==='rtl');
    if (edition==='full' && process.env.SHOT) fs.writeFileSync(process.env.SHOT,Buffer.from((await send("Page.captureScreenshot",{format:"png"})).result.data,"base64"));
    ok(edition + ": DXF action opens the real filename flow", (await E("document.getElementById('dwgno_dxf').click();!!document.getElementById('expname')&&!document.getElementById('dwgno')"))===true);
    await E("document.getElementById('expname')?.closest('#expnamebox,#exname,#expdlg,#expn')?.remove();1");
  }
  ok("removed browser-native bridge and writer code", (await E("typeof nativeOk==='undefined' && typeof openDwgPicked==='undefined' && typeof DWGEXPORT==='undefined'"))===true);
  ok("no page errors", errs.length === 0);
  console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
