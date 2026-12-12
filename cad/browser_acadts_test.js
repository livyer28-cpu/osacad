// RC76: the DWG read path is acad-ts (cad/acadts.js -> DWGIMPORT.toDoc). This proves it on his two real
// files: the entity and layer counts measured before the swap must come back exactly, and anything the
// importer does not carry must be reported under its own entity type name.
const { spawn } = require("child_process"), fs = require("fs"), http = require("http"), path = require("path");
const PROF = "/tmp/profacad_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const DIR = __dirname, PORT = 21610;
const FILES = {
  "/f1.dwg": "/downloads/OSACAD-test-files/dwg/plan-osama-ac1032.dwg",
  "/f2.dwg": "/downloads/file-08c0e008-891c4c95.bin"
};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const srv = http.createServer((q, s) => {
  const u = q.url.split("?")[0];
  if (FILES[u]) { const st = fs.statSync(FILES[u]); s.writeHead(200, { "content-type": "application/octet-stream", "content-length": st.size }); fs.createReadStream(FILES[u]).pipe(s); return; }
  const f = path.join(DIR, path.basename(u));
  if (fs.existsSync(f) && fs.statSync(f).isFile()) { s.writeHead(200, { "content-type": /\.html$/.test(f) ? "text/html; charset=utf-8" : "application/javascript" }); fs.createReadStream(f).pipe(s); return; }
  s.writeHead(404); s.end("no");
});
(async () => {
  await new Promise(r => srv.listen(PORT, "127.0.0.1", r));
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21611", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21611/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const n = ++id; pend[n] = r; ws.send(JSON.stringify({ id: n, method: m, params: p })) });
  const ev = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true, timeout: 120000 })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value; };
  await send("Page.enable");
  /* the page's own CSP allows connect only to its licence hosts, so the test fetches the sample files
     with CSP bypass on; the app code under test does not fetch anything. */
  await send("Page.setBypassCSP", { enabled: true });
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1; };
  await send("Page.navigate", { url: "http://127.0.0.1:" + PORT + "/cad.html" }); await sleep(1500);
  await ev("localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_lang','en')");
  await send("Page.navigate", { url: "http://127.0.0.1:" + PORT + "/cad.html" }); await sleep(1200);
  ok("page loaded with the acad-ts adapter in it", (await ev("typeof OSAACADTS")) === "object" && (await ev("typeof OSAACADTS.toDb")) === "function");
  const open = async (url, name) => ev(`(async () => { try {
      const ab = await (await fetch(${JSON.stringify(url)})).arrayBuffer();
      APP.doc.ents.length = 0; APP.doc._v = (APP.doc._v || 0) + 1;
      const t0 = performance.now();
      openDwg(new File([ab], ${JSON.stringify(name)}));
      for (let i = 0; i < 300; i++) { await new Promise(x => setTimeout(x, 200)); if (APP.doc.ents.length > 0) break; }
      await new Promise(x => setTimeout(x, 600));
      const c = {}; APP.doc.ents.forEach(e => { c[e.t] = (c[e.t] || 0) + 1; });
      return { ents: APP.doc.ents.length, byType: c, layers: Object.keys(APP.doc.layers).length,
               blocks: Object.keys(APP.doc.blocks || {}).length, nc: APP.doc.dwgNotCarried || {},
               total: (window.__lastRep && window.__lastRep.total) || 0,
               raw: (APP.doc.raw || []).length,
               rawTypes: (APP.doc.raw || []).reduce((a, x) => { a[x.type] = (a[x.type] || 0) + 1; return a; }, {}),
               dimLoss: (APP.doc.loss || []).filter(l => /DIMENSION|dimension/.test(l)).slice(0, 2),
               nc: (window.__lastDb && window.__lastDb.unmapped) || {},
               stats: (window.__lastDb && window.__lastDb.stats) || null,
               repDim: Object.keys((window.__lastRep && window.__lastRep.notCarried) || {}).filter(k => /DIMENSION/.test(k)).reduce((a, k) => { a[k] = window.__lastRep.notCarried[k]; return a; }, {}),
               ncTotal: Object.keys((window.__lastDb && window.__lastDb.unmapped) || {}).reduce((a, k) => a + window.__lastDb.unmapped[k], 0),
               loss: (APP.doc.loss || []).slice(0, 4), units: APP.doc.insunits, ms: Math.round(performance.now() - t0),
               msg: (document.getElementById("msg").textContent || "").slice(0, 160) };
    } catch (e) { return { err: String(e && e.message || e) }; } })()`);

  const diag = async (url) => ev(`(async () => {
      const ab = await (await fetch(${JSON.stringify(url)})).arrayBuffer();
      const cad = await OSAACADTS.read(ab);
      const db = OSAACADTS.toDb(cad);
      const ms = db.tables.BLOCK_RECORD.entries.filter(b => String(b.name).toLowerCase() === "*model_space")[0];
      const msH = ms ? ms.handle : null;
      let ownOk = 0, ownNo = 0;
      db.entities.forEach(e => { if (e.ownerBlockRecordSoftId === msH) ownOk++; else ownNo++; });
      let blocksWithEnts = 0, blockEnts = 0;
      db.tables.BLOCK_RECORD.entries.forEach(b => { if (b.entities && b.entities.length) { blocksWithEnts++; blockEnts += b.entities.length; } });
      let res = null, err = null;
      try { res = DWGIMPORT.toDoc(db, 0); } catch (e) { err = String(e && e.message || e); }
      return { stats: db.stats, unmapped: db.unmapped, msName: ms && ms.name, msH: msH,
               modelEnts: db.entities.length, ownOk: ownOk, ownNo: ownNo,
               blocksWithEnts: blocksWithEnts, blockEnts: blockEnts, blockRecords: db.tables.BLOCK_RECORD.entries.length,
               rep: res ? { total: res.report.total, mapped: res.report.mapped, notCarried: res.report.notCarried, notCarriedInBlocks: res.report.notCarriedInBlocks, notCarriedTotal: res.report.notCarriedTotal, drawn: res.doc.ents.length, blocks: Object.keys(res.doc.blocks || {}).length, raw: (res.doc.raw || []).length } : null, err: err };
    })()`);
  console.log("DIAG f1:", JSON.stringify(await diag("/f1.dwg")).slice(0, 1400));
  const msNc = o => { const a = {}; Object.keys(o.nc || {}).forEach(k => { if (k.indexOf(":") < 0) a[k] = o.nc[k]; }); return a; };
  const f1 = await open("/f1.dwg", "plan-osama-ac1032.dwg");
  console.log("FILE 1 dims:", JSON.stringify(f1.repDim));
  ok("his file 1: entities handed to the importer (" + f1.total + " of 8,823)", f1.total === 8819);
  ok("his file 1: 89 layers (" + f1.layers + ")", f1.layers === 89);
  ok("his file 1: units read as 4 (mm) (" + f1.units + ")", f1.units === 4);
  /* RC78: 15 of the 25 dimensions are kept now; the 10 that are not have a drawing block with MTEXT that
   * carries its own background fill or columns, which the block mapper does not write. */
  ok("his file 1: dimensions kept as view-only raw DXF (" + (f1.rawTypes.DIMENSION || 0) + " of 25, the other 10 have MTEXT with a background fill or columns)", (f1.rawTypes.DIMENSION || 0) === 15);
  const f2 = await open("/f2.dwg", "file-08c0e008.bin");
  console.log("FILE 2 dims:", JSON.stringify(f2.repDim), "viewOnly", f2.raw, JSON.stringify(f2.rawTypes));
  ok("his file 2: entities handed to the importer (" + f2.total + " of 20,507)", f2.total === 20044);
  ok("his file 2: 353 layers (" + f2.layers + ")", f2.layers === 353);
  /* RC78 changed this number, with the reason: the drawing blocks of 517 of these dimensions hold an INSERT
   * (his arrowheads _Oblique and _ArchTick), and the importer refused every one of them for that. INSERT is
   * carried now, so all 1,975 dimensions in model space are kept; the 2 that are not are DIMENSION records
   * inside other blocks, a separate limitation. */
  ok("his file 2: dimensions kept as view-only raw DXF (" + (f2.rawTypes.DIMENSION || 0) + " of 1,977, the other 2 are inside other blocks)", (f2.rawTypes.DIMENSION || 0) === 1975);
  ok("his file 2: units read as 5 (cm) (" + f2.units + ")", f2.units === 5);
  console.log("MODEL-SPACE NOT CARRIED f1:", JSON.stringify(msNc(f1)));
  console.log("MODEL-SPACE NOT CARRIED f2:", JSON.stringify(msNc(f2)));

  ws.close(); ch.kill("SIGKILL"); srv.close();
})().catch(e => { console.error("HARNESS", e); process.exitCode = 1; try { srv.close(); } catch (x) { } });
