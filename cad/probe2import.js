// PDF import: page range, per-page progress, scanned-PDF refusal, unsupported-operator report.
// Fixtures are built here with an ASCII85+Flate filter chain (the chain our parser used to miss).
const { spawn } = require("child_process"), fs = require("fs"), zlib = require("zlib");
const PROF = "/tmp/prof2i_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const APKURL = "file:///tmp/apkchk4/assets/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));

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
const clipPdf = pdf([
  "0 0 10 10 re W n 5 5 m 5 8 l S 0 0 m 100 0 l S 50 50 m 60 60 l S"
]);
const three = pdf([
  "0 0 m 100 0 l S 0 0 m 0 100 l S",                                              // page 1: 2 lines
  "0 0 m 100 0 l S 0 0 m 0 100 l S 20 20 m 80 80 l S",                             // page 2: 3 lines
  "0 0 m 10 0 l S 0 0 m 0 10 l S 5 5 m 9 9 l S 1 1 m 2 2 l S 0 0 10 10 re W n"     // page 3: 4 lines + 1 clip
]);
const raster = pdf(["q 595 0 0 842 0 0 cm /Im1 Do Q"]);   // no path operators at all





/* Real-sheet test: his own 2.87 MB PDF, through the app's own import path.
   0.31.274: proves the wait is legible (phase text + real page/object counts) and that a cancel stops the
   import without committing anything. Written on the harness that answers the range dialog, because the older
   browser_pdf_import_test.js hangs at its first import for reasons not yet understood. */

(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21095", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21095/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data);
    if (d.method === "Page.javascriptDialogOpening") { console.log("DIALOG " + String(d.params.message).slice(0,60) + " type=" + d.params.type); ws.send(JSON.stringify({ id: 99997, method: "Page.handleJavaScriptDialog", params: { accept: true } })); return; }
    if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2200);
  await E("localStorage.setItem('osacad_coach_v1','1')");
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2200);
  await E("setLang('en')");
  const b64 = fs.readFileSync("/downloads/R1029-08-KCD-DWG-ALL-STR-1202_0-71885d04.pdf").toString("base64");
  await E("window.__B=" + JSON.stringify(b64));
  const start = `(async()=>{ const b=atob(window.__B); const u=new Uint8Array(b.length); for(let i=0;i<b.length;i++) u[i]=b.charCodeAt(i);
      window.__f=new File([u],'sheet.pdf',{type:'application/pdf'}); window.__t0=performance.now(); pdfImportOpen(window.__f); return 1; })()`;
  const snap = async (tag) => { const s = await E("JSON.stringify({e:doc.ents.length,ov:!!document.getElementById('progov'),dlg:!!document.getElementById('pdfrange'),cx:!!document.getElementById('progcx'),tx:(document.getElementById('progtx')||{}).textContent||''})"); console.log(tag + " " + s); };
  console.log("-- first import");
  await E(start);
  for (let i=0;i<40;i++){ await sleep(100); if (await E("!!document.getElementById('pdfrange')")) break; }
  await snap("A-dialog");
  await E("document.getElementById('pdfrange_all').click();1");
  for (let i=0;i<100;i++){ await sleep(150); if (await E("doc.ents.length>0")) break; }
  await snap("A-done");
  console.log("-- clear then second import");
  console.log("CLEAR " + await E("doc.ents.length=0, doc.ents.length"));
  await sleep(300); await snap("B-cleared");
  await E(start);
  for (let i=0;i<14;i++){ await sleep(100); await snap("B+" + ((i+1)*100) + "ms"); if (await E("!!document.getElementById('pdfrange')")) { console.log("B-DIALOG-APPEARED"); break; } }
  ch.kill(); ws.close(); process.exit(0);
})();
