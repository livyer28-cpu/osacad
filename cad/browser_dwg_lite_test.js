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
  await send("Page.enable"); await send("Runtime.enable");
  const pre = `window.AndroidBridge={edition:()=>"lite",deviceId:()=>"ANDROIDID1234567890",licRead:()=>localStorage.getItem("__lic")||"",licWrite:(j)=>localStorage.setItem("__lic",j)};` +
    `localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');` +
    `localStorage.setItem('__lic',JSON.stringify({token:'PAID-CODE',at:Date.now(),ok:1,kind:'paid'}));`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: URLP }); await sleep(2600);
  if (String(await E("typeof window.AndroidBridge")) !== "object") { console.log("FAIL the page did not load its bridge (stale browser on the debug port)"); ch.kill(); process.exit(1); }

  ok("the lite edition is recognised", (await E("String(window.__LITE)")) === "true");


  // a DWG is now READ by acad-ts in this edition too (RC90): the old refusal must be gone, and a file the
  // reader cannot use must say so plainly and leave the drawing alone
  const before = await E("JSON.stringify(doc.ents ? doc.ents.length : -1)");
  const r = await E(`(async()=>{ try { openDwg(new File([new Uint8Array(2048)], "plan.dwg", {type:"application/acad"})); } catch(e){ return "threw:"+e.message; } await new Promise(r=>setTimeout(r,900)); return (document.getElementById('msg')||{}).textContent||''; })()`);
  ok("a DWG is no longer refused outright (" + String(r).slice(0, 58) + ")", !/مش بتفتح DWG/.test(String(r)));
  ok("an unreadable DWG gets the plain Arabic line (" + String(r).slice(0, 40) + ")", /مش مقروء/.test(String(r)) && !/[A-Za-z]{4,}/.test(String(r)));
  ok("the drawing did not change", (await E("JSON.stringify(doc.ents ? doc.ents.length : -1)")) === before);

  // the rest of the app is untouched: measuring works and DXF text still opens
  ok("measuring is open", (await E("String(window.__LK('DIST'))")) === "false");
  const dxf = await E(`(async()=>{ try { const t="0\\nSECTION\\n2\\nENTITIES\\n0\\nLINE\\n8\\n0\\n10\\n0\\n20\\n0\\n30\\n0\\n11\\n10\\n21\\n10\\n31\\n0\\n0\\nENDSEC\\n0\\nEOF\\n"; const f=new File([t],"t.dxf",{type:"application/dxf"}); openPicked(f); await new Promise(r=>setTimeout(r,600)); return (doc.ents?doc.ents.length:-1)+"|"+((document.getElementById('msg')||{}).textContent||''); } catch(e){ return "threw:"+e.message; } })()`);
  ok("a DXF still opens in the lite edition (" + String(dxf).slice(0, 40) + ")", /^\d+\|/.test(String(dxf)) && Number(String(dxf).split("|")[0]) >= 1);
  ok("no page errors", errs.length === 0);

  console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
