// MTEXT from a DWG is drawn and editable: the reader turns each MTEXT into a text entity that carries its
// original MTEXT record, and the writer writes that record back, so the export keeps MTEXT with its
// formatting codes instead of degrading to TEXT. Editing the string drops the record (documented).
const { spawn } = require("child_process"), fs = require("fs");
const SRC = "/downloads/OSACAD-test-files/dwg/plan-osama-ac1032.dwg";
if (!fs.existsSync(SRC)) { console.log("SKIP browser_mtext_test (no real DWG on this machine)"); process.exit(0); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900), HTTP = 8700 + (process.pid % 90);
(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(HTTP)], { cwd: __dirname, stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { const r = await fetch("http://127.0.0.1:" + HTTP + "/"); if (r.ok) break; } catch (e) { } await sleep(200); }
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-web-security", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profmt_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1; };
  const b64 = fs.readFileSync(SRC).toString("base64");
  await send("Page.enable"); await send("Runtime.enable");
  const pre = `window.__dwgB64="${b64}";window.AndroidBridge={edition:()=>"full",deviceId:()=>"a1b2c3d4e5f60718",dwgNative:()=>"0",licRead:()=>localStorage.getItem('__lic'),licWrite:(v)=>localStorage.setItem('__lic',v)};localStorage.setItem('__lic',JSON.stringify({token:"X",at:Date.now(),ok:1,kind:"paid"}));localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','en');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "http://127.0.0.1:" + HTTP + "/cad.html" }); await sleep(2700);
  const r = await E(`(async()=>{ try {
      const bin=atob(window.__dwgB64); const u8=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++)u8[i]=bin.charCodeAt(i);
      openPicked(new File([u8],"plan.dwg",{type:"application/acad"}));
      for(let i=0;i<200;i++){ await new Promise(x=>setTimeout(x,100)); if(!dwgBusy && doc.ents.length) break; }
      await new Promise(x=>setTimeout(x,400));
      const texts = doc.ents.filter(e=>e.t==='TEXT');
      const sample = texts.length ? String(texts[0].s) : "";
      const dxf = CAD.toDXF(APP.doc, {allowLoss:true});
      const entPart = dxf.slice(dxf.indexOf("\\nENTITIES\\n"));
      const countIn = (part, ty) => (part.match(new RegExp("\\\\n0\\\\n" + ty + "\\\\n", "g")) || []).length;
      const out = { ents: doc.ents.length, texts: texts.length, withMt: texts.filter(e=>e._mt).length,
        mtEntities: countIn(entPart, "MTEXT"), textEntities: countIn(entPart, "TEXT"),
        sampleHas: sample ? entPart.indexOf(sample.slice(0, 8)) >= 0 : false,
        sampleIsArabicOrText: texts.some(e => /[^\x00-\x7f]|[A-Za-z]/.test(String(e.s))) };
      // editing drops the record and the export becomes a plain TEXT
      if (texts.length) { const t = texts[0]; t.s = "EDITED"; delete t._mt;
        const dxf2 = CAD.toDXF(APP.doc, {allowLoss:true}); const e2 = dxf2.slice(dxf2.indexOf("\\nENTITIES\\n"));
        out.afterEditText = countIn(e2, "TEXT"); out.afterEditMt = countIn(e2, "MTEXT"); out.editedFound = e2.indexOf("EDITED") >= 0; }
      return JSON.stringify(out);
    } catch(e){ return 'ERR:'+e.message } })()`);
  if (typeof r === "string" && r.startsWith("ERR")) { console.log("FAIL import: " + r); process.exit(1); }
  const o = JSON.parse(r);
  ok("his DWG opens with the drawing intact (" + o.ents + " entities)", o.ents > 8000);
  ok("MTEXT arrives as text entities (" + o.texts + " of the 374 in the file)", o.texts >= 360);
  ok("every one of them carries its original MTEXT record (" + o.withMt + ")", o.withMt === o.texts);
  ok("the export still writes them as MTEXT, not TEXT (" + o.mtEntities + " MTEXT / " + o.textEntities + " TEXT)", o.mtEntities === o.texts && o.textEntities === 0);
  ok("the text itself survives into the export", o.sampleHas === true);
  ok("the texts carry real content, letters or Arabic, not only numbers", o.sampleIsArabicOrText === true);
  ok("an edited text exports as TEXT and is found in the file (" + o.afterEditText + " TEXT, " + o.afterEditMt + " MTEXT left)", o.afterEditText === 1 && o.afterEditMt === o.texts - 1 && o.editedFound === true);
  ok("no page errors", errs.length === 0);
  try { ch.kill("SIGKILL"); } catch (e) { }
  try { srv.kill(); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
