// PDF import: page range, per-page progress, scanned-PDF refusal, unsupported-operator report.
// Fixtures are built here with an ASCII85+Flate filter chain (the chain our parser used to miss).
const { spawn } = require("child_process"), fs = require("fs"), zlib = require("zlib");
const PROF = "/tmp/profdbg_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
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





(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21097", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21097/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data);
    if (d.method === "Runtime.exceptionThrown") { console.log("PAGEERR " + JSON.stringify(d.params.exceptionDetails.exception && d.params.exceptionDetails.exception.description || d.params.exceptionDetails.text).slice(0,300)); return; }
    if (d.method === "Runtime.consoleAPICalled") { const a=(d.params.args||[]).map(x=>x.value).join(" "); console.log("CONSOLE "+a.slice(0,200)); return; }
    if (d.method === "Page.javascriptDialogOpening") { ws.send(JSON.stringify({ id: 99998, method: "Page.handleJavaScriptDialog", params: { accept: true } })); return }
    if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2500);
  console.log("TYPES " + await E("JSON.stringify({progCancel:typeof progCancel,pdfConvert:typeof pdfConvert,pdfHasClips:typeof pdfHasClips,PDFIMPORT:typeof PDFIMPORT})"));
  console.log("DIRECT " + await E("(async()=>{try{const r=await pdfHasClips(new Uint8Array([37,80,68,70]),1,1,(i,n)=>{});return JSON.stringify(r)}catch(e){return 'ERR '+e.message}})()"));
  const b64 = Buffer.from("%PDF-1.4\n1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n2 0 obj\n<< /Type /Pages /Kids [ 3 0 R ] /Count 1 >>\nendobj\n3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Contents 4 0 R >>\nendobj\n4 0 obj\n<< /Length 20 >>\nstream\n0 0 m 10 0 l S\nendstream\nendobj\ntrailer\n<< /Root 1 0 R >>\n%%EOF","latin1").toString("base64");
  await E("window.__B=" + JSON.stringify(b64));
  console.log("OPEN " + await E(`(async()=>{ try {
     const b=atob(window.__B); const u=new Uint8Array(b.length); for(let i=0;i<b.length;i++) u[i]=b.charCodeAt(i);
     const f=new File([u],'t.pdf',{type:'application/pdf'}); pdfImportOpen(f);
     for(let i=0;i<50;i++){ await new Promise(r=>setTimeout(r,100)); if(document.getElementById('pdfrange')) break; }
     return 'dialog=' + !!document.getElementById('pdfrange') + ' overlay=' + !!document.getElementById('progov') + ' body=' + document.body.innerText.replace(/\\s+/g,' ').slice(0,120);
  } catch(e){ return 'ERR '+e.message } })()`));
  ch.kill(); ws.close(); process.exit(0);
})();
