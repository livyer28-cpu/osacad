// RC93: PDF vector import, through the same DXF path the app already uses. Runs his real sheet when it is present.
const { spawn } = require("child_process"), fs = require("fs");
const SRC = "/downloads/R1029-08-KCD-DWG-ALL-STR-1202_0-71885d04.pdf";
if (!fs.existsSync(SRC)) { console.log("SKIP browser_pdf_import_test (no real PDF on this machine)"); process.exit(0); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profpdf_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Page.javascriptDialogOpening") { ws.send(JSON.stringify({ id: 99997, method: "Page.handleJavaScriptDialog", params: { accept: true } })); return; } if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 250); return r.result.value; };
  const log = []; const ok = (n, c) => { const line = (c ? "PASS " : "FAIL ") + n; log.push(line); console.log(line); if (!c) process.exitCode = 1 };
  await send("Page.enable"); await send("Runtime.enable");
  const b64 = fs.readFileSync(SRC).toString("base64");
  const pre = `window.__pdf="${b64}";window.AndroidBridge={edition:()=>"full",deviceId:()=>"a1b2c3d4e5f60718",dwgNative:()=>"0",licRead:()=>localStorage.getItem("__lic")||"",licWrite:(j)=>localStorage.setItem("__lic",j),save:()=>"saved",listSaved:()=>"OK"};` +
    `localStorage.setItem('__lic',JSON.stringify({token:"X",at:Date.now(),ok:1,kind:"paid"}));localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);
  ok("the PDF importer is in the page", (await E("typeof PDFIMPORT")) === "object");
  ok("the menu entry exists", (await E("typeof ACT.pdfimport")) === "function");
  ok("the picker accepts PDF", (await E("document.getElementById('file').getAttribute('accept')")).indexOf(".pdf") > 0);
  const res = await E(`(async()=>{ const b=atob(window.__pdf); const u=new Uint8Array(b.length); for(let i=0;i<b.length;i++) u[i]=b.charCodeAt(i);
      const f=new File([u],"R1029-08-KCD-DWG-ALL-STR-1202_0.pdf",{type:"application/pdf"});
      const t0=performance.now(); pdfImportOpen(f);
      /* 2026-12-16: a multi-page PDF opens the range dialog first. This test never answered it, so it sat out its
         whole 60 s wait and reported "0 entities" - a stale harness, not an import failure. Answer it, then wait. */
      for(let i=0;i<80;i++){ await new Promise(r=>setTimeout(r,100)); if(document.getElementById('pdfrange')) break; }
      const _rg=document.getElementById('pdfrange'); if(_rg){ const _a=document.getElementById('pdfrange_all'); if(_a) _a.click(); }
      for(let i=0;i<900;i++){ await new Promise(r=>setTimeout(r,100)); if(doc.ents.length) break; }
      await new Promise(r=>setTimeout(r,600));
      const lines=doc.ents.filter(e=>e.t==='LINE').length, texts=doc.ents.filter(e=>e.t==='TEXT'||e.t==='MTEXT').length;
      return JSON.stringify({ents:doc.ents.length, lines:lines, texts:texts, layers:Object.keys(doc.layers).length, ms:Math.round(performance.now()-t0), msg:(document.getElementById('msg')||{}).textContent||''}); })()`);
  const r = JSON.parse(String(res).startsWith("{") ? res : "{}");
  ok("his real PDF imports into the drawing (" + (r.ents||0) + " entities, " + r.ms + " ms)", (r.ents || 0) > 100000);
  ok("the geometry arrives as lines (" + r.lines + ")", (r.lines || 0) > 100000);
  ok("text arrives too (" + r.texts + ")", (r.texts || 0) > 100);
  ok("the message states the limits", /متقطع|رموز|١:١/.test(String(r.msg)));
  /* 0.31.274: the wait has to be legible and stoppable. Sample the progress line during a second import,
     then cancel a third one and prove nothing was committed. */
  { await E("doc.ents.length=0;1");
    await E(`(async()=>{ const b=atob(window.__pdf); const u=new Uint8Array(b.length); for(let i=0;i<b.length;i++) u[i]=b.charCodeAt(i);
      const f=new File([u],"sheet2.pdf",{type:"application/pdf"}); window.__seen=[]; pdfImportOpen(f); return 1; })()`);
    for (let i=0;i<20;i++){ await sleep(150); const tx = await E("(()=>{const e=document.getElementById('progtx');return e?e.textContent:''})()"); if (tx && !/^(جارٍ|Loading|Chargement)/.test(tx)) (await E("window.__seen.push(" + JSON.stringify(tx) + "),1")); const dlg = await E("!!document.getElementById('pdfrange')"); if (dlg) { await E("document.getElementById('pdfrange_all').click();1"); break; } }
    for (let i=0;i<40;i++){ await sleep(150); const tx = await E("(()=>{const e=document.getElementById('progtx');return e?e.textContent:''})()"); if (tx) await E("window.__seen.push(" + JSON.stringify(tx) + "),1"); if (await E("doc.ents.length>0")) break; }
    const seen = await E("JSON.stringify([...new Set(window.__seen)])");
    ok("the wait names the phase it is in", /checking|clipped regions|Reading the drawing|page \d+ of \d+/i.test(seen));
    ok("the wait reports real page and object counts", /page \d+ of \d+: \d+ objects|objects so far/i.test(seen) || /\d+ objects/.test(seen));
  }
  { await E("doc.ents.length=0;1");
    const before = await E("doc.ents.length");
    await E(`(async()=>{ const b=atob(window.__pdf); const u=new Uint8Array(b.length); for(let i=0;i<b.length;i++) u[i]=b.charCodeAt(i);
      const f=new File([u],"sheet3.pdf",{type:"application/pdf"}); pdfImportOpen(f); return 1; })()`);
    for (let i=0;i<40;i++){ await sleep(100); if (await E("!!document.getElementById('pdfrange')")) break; }
    await E("document.getElementById('pdfrange_all').click();1");
    await sleep(900);
    const hadBtn = await E("!!document.getElementById('progcx')");
    await E("(()=>{const b=document.getElementById('progcx'); if(b) b.click(); return 1})()");
    for (let i=0;i<30;i++){ await sleep(200); if (!(await E("!!document.getElementById('progov')"))) break; }
    ok("a long import offers a cancel button", hadBtn === true);
    ok("cancel stops the import and closes the overlay", (await E("!!document.getElementById('progov')")) === false);
    ok("cancel commits nothing", (await E("doc.ents.length")) === before);
    ok("cancel says plainly that nothing changed", /cancel|unchanged|annul/i.test(await E("document.body.innerText")));
  }
  ok("no page errors", errs.length === 0);
  console.log(log.join("\n"));
  ch.kill(); process.exit(process.exitCode || 0);
})();
