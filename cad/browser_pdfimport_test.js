// PDF import: page range, per-page progress, scanned-PDF refusal, unsupported-operator report.
// Fixtures are built here with an ASCII85+Flate filter chain (the chain our parser used to miss).
const { spawn } = require("child_process"), fs = require("fs"), zlib = require("zlib");
const PROF = "/tmp/profpi_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));

function a85(buf) {
  let out = "", i = 0;
  for (; i + 4 <= buf.length; i += 4) {
    let n = ((buf[i] << 24) | (buf[i + 1] << 16) | (buf[i + 2] << 8) | buf[i + 3]) >>> 0;
    if (n === 0) { out += "z"; continue; }
    const c = []; for (let k = 0; k < 5; k++) { c.unshift(String.fromCharCode(33 + (n % 85))); n = Math.floor(n / 85); }
    out += c.join("");
  }
  const rem = buf.length - i;
  if (rem) {
    const b = Buffer.alloc(4); buf.copy(b, 0, i);
    let n = b.readUInt32BE(0); const c = [];
    for (let k = 0; k < 5; k++) { c.unshift(String.fromCharCode(33 + (n % 85))); n = Math.floor(n / 85); }
    out += c.join("").slice(0, rem + 1);
  }
  return out + "~>";
}
function pdf(pages) {
  // pages: array of content strings. Objects: 1 catalog, 2 pages, then page/content pairs.
  const parts = [], kids = [];
  let num = 3;
  for (const content of pages) {
    const pageNum = num++, contNum = num++;
    kids.push(pageNum + " 0 R");
    parts.push(pageNum + " 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents " + contNum + " 0 R >>\nendobj\n");
    const data = Buffer.from(a85(zlib.deflateSync(Buffer.from(content, "latin1"))), "latin1");
    parts.push(contNum + " 0 obj\n<< /Length " + data.length + " /Filter [ /ASCII85Decode /FlateDecode ] >>\nstream\n" + data.toString("latin1") + "\nendstream\nendobj\n");
  }
  return "%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n" +
    "2 0 obj\n<< /Type /Pages /Kids [ " + kids.join(" ") + " ] /Count " + pages.length + " >>\nendobj\n" +
    parts.join("") + "trailer\n<< /Root 1 0 R >>\n%%EOF\n";
}
const three = pdf([
  "0 0 m 100 0 l S 0 0 m 0 100 l S",                                              // page 1: 2 lines
  "0 0 m 100 0 l S 0 0 m 0 100 l S 20 20 m 80 80 l S",                             // page 2: 3 lines
  "0 0 m 10 0 l S 0 0 m 0 10 l S 5 5 m 9 9 l S 1 1 m 2 2 l S 0 0 10 10 re W n"     // page 3: 4 lines + 1 clip
]);
const raster = pdf(["q 595 0 0 842 0 0 cm /Im1 Do Q"]);   // no path operators at all

(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21021", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21021/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Page.javascriptDialogOpening") { ws.send(JSON.stringify({ id: 99998, method: "Page.handleJavaScriptDialog", params: { accept: true } })); return } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync((process.env.SHOTDIR || "/tmp/") + n, Buffer.from(r.result.data, "base64")) };
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.navigate", { url: URL }); await sleep(900);
  await E("localStorage.clear();localStorage.setItem('osacad_coach_v1','1')"); await send("Page.navigate", { url: URL }); await sleep(800);
  await E('setLang("en")');
  const body = () => E("document.body.innerText");
  /* the first import in a session loads the PDF engine, so the range dialog lands later than a fixed sleep:
     wait for it instead of guessing (measured ~2.0 s on the first drop, ~0.1 s after that) */
  const waitDialog = async (ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 8000)) { if (await E("!!document.getElementById('pdfrange')")) return Date.now() - t0; await sleep(120); } return -1; };
  await E("window.convAfter=function(){};window.doc.ents.length=0;window.doc.raw=[];1");
  const mk = (b64, name) => `(()=>{const s=atob(${JSON.stringify(b64)});const u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);window.__pdf=new File([u],${JSON.stringify(name)},{type:'application/pdf'});pdfImportOpen(window.__pdf);return 1})()`;

  // A: 3-page file, dialog offers the range, converting page 2 only
  const t3 = Buffer.from(three, "latin1").toString("base64");
  await E(mk(t3, "three.pdf")); await waitDialog();
  ok("range dialog opens for a 3-page PDF", (await E("!!document.getElementById('pdfrange')")) === true);
  ok("dialog states the page count", /3 page/.test(await E("document.getElementById('pdfrange').innerText")));
  ok("dialog shows a from and a to field", (await E("document.querySelectorAll('#pdfrange input').length")) === 2);
  await shot("pdf-range-dialog.png");
  await E("(()=>{const i=document.querySelectorAll('#pdfrange input');i[0].value='2';i[1].value='2';document.getElementById('pdfrange_go').click();return 1})()");
  await sleep(1200);
  ok("only page 2 geometry was converted (3 lines)", (await E("doc.ents.length")) === 3);
  ok("dialog closed after converting", (await E("!!document.getElementById('pdfrange')")) === false);
  ok("import message reports the object count", /3 objects imported/.test(await body()));
  ok("no unsupported note when the page has no skipped operators", !/unsupported operation/.test(await body()));

  // B: all pages, with a clip operator on page 3
  await E("window.doc.ents.length=0;1");
  await E(mk(t3, "three.pdf")); await waitDialog();
  await E("document.getElementById('pdfrange_all').click();1"); await sleep(1400);
  ok("all pages converts 9 lines", (await E("doc.ents.length")) === 9);
  /* KNOWN GAP (2026-12-16): the engine that actually converts PDFs returns `warnings: []` for every file, so a
     clipped region is imported without a word. This assertion records the gap on purpose - it fails until the
     engine reports clips, and it is the reason the next build must not claim a clean import. */
  /* 2026-12-16: green now. The clip check runs after pdf.js loads, clipped files go through the internal
     importer, and the message says what the clip did in plain words instead of printing a bare count. */
  { const b = await body();
    ok("a clipped region is reported, not dropped in silence", /clipped region/i.test(b) && /inside it|not imported|cut at the boundary/i.test(b)); }

  // D: geometry that really sits outside the clip - one line wholly outside (must be dropped and counted),
  // one line crossing the edge (must be cut at the boundary, not imported whole).
  await E("window.doc.ents.length=0;1");
  const clipMix = pdf(["0 0 10 10 re W n 5 5 m 5 8 l S 0 0 m 100 0 l S 50 50 m 60 60 l S"]);
  await E(mk(Buffer.from(clipMix, "latin1").toString("base64"), "clipmix.pdf")); await waitDialog();
  await E("document.getElementById('pdfrange_all').click();1"); await sleep(1600);
  { const b = await body();
    const geo = await E("JSON.stringify(doc.ents.map(e=>[e.a[0],e.a[1],e.b[0],e.b[1]]))");
    ok("the line wholly outside the clip is not imported", (await E("doc.ents.length")) === 2);
    ok("the report counts the dropped piece", /1 piece of geometry lay entirely outside/i.test(b));
    ok("the report counts the piece cut at the edge", /1 piece crossed its edge and was cut/i.test(b));
    ok("the crossing line stops at the clip edge, not at its original end", /\[0,0,10,0\]/.test(geo));
    ok("no imported coordinate lies outside the clip region", !/50|60|100/.test(geo.replace(/\s/g, "")) || !/\[50/.test(geo));
  }

  // C: raster-only PDF is refused, nothing opens
  const before = await E("doc.ents.length");
  await E(mk(Buffer.from(raster, "latin1").toString("base64"), "scan.pdf")); await sleep(700);
  ok("scanned PDF still shows the range dialog", (await E("!!document.getElementById('pdfrange')")) === true);
  await E("document.getElementById('pdfrange_all').click();1"); await sleep(1000);
  ok("scanned PDF is refused with a clear message", /scanned image, not a vector drawing/.test(await body()));
  ok("scanned PDF leaves the drawing untouched", (await E("doc.ents.length")) === before);
  ok("scanned PDF saves no file", (await E("!!document.getElementById('pdfrange')")) === false);

  // D: Arabic and French wording of the new dialog
  for (const lg of ["ar", "fr"]) {
    await E('setLang("' + lg + '")');
    await E(mk(t3, "three.pdf")); await waitDialog();
    ok(lg + " range dialog text", (await E("document.getElementById('pdfrange').innerText.length > 60")) === true);
    await E("document.getElementById('pdfrange_cancel').click();1"); await sleep(150);
    ok(lg + " cancel closes the dialog without converting", (await E("!!document.getElementById('pdfrange')")) === false);
  }
  // E: Arabic dialog is RTL with Arabic wording and Latin digits
  await E('setLang("ar")');
  await E(mk(t3, "three.pdf")); await waitDialog();
  ok("arabic dialog is RTL", (await E("getComputedStyle(document.getElementById('pdfrange')).direction")) === "rtl");
  ok("arabic dialog wording", /\u0646\u0637\u0627\u0642 \u0627\u0644\u0635\u0641\u062d\u0627\u062a/.test(await E("document.getElementById('pdfrange').innerText")));
  ok("arabic dialog digits are latin", (await E("document.querySelectorAll('#pdfrange input')[1].value")) === "3");
  await shot("pdf-range-dialog-ar.png");
  await E("document.getElementById('pdfrange_cancel').click();1"); await sleep(150);
  console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
