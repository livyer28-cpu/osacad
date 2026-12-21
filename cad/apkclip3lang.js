// PDF import: page range, per-page progress, scanned-PDF refusal, unsupported-operator report.
// Fixtures are built here with an ASCII85+Flate filter chain (the chain our parser used to miss).
const { spawn } = require("child_process"), fs = require("fs"), zlib = require("zlib");
const PROF = "/tmp/profcs_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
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
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21077", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21077/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Page.javascriptDialogOpening") { ws.send(JSON.stringify({ id: 99998, method: "Page.handleJavaScriptDialog", params: { accept: true } })); return } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/pdf/" + n, Buffer.from(r.result.data, "base64")); };
  await send("Page.navigate", { url: APKURL }); await sleep(1200);
  await E("localStorage.clear();localStorage.setItem('osacad_coach_v1','1')"); await send("Page.navigate", { url: APKURL }); await sleep(1200);
  await E('setLang("en")');
  /* first run shows the profession sheet: dismiss it so the screen under test is the drawing view */
  console.log("DISMISS " + await E("(()=>{const b=[...document.querySelectorAll('button,div')].filter(x=>/ليس الآن|Not now/.test(x.textContent||'')&&(x.tagName==='BUTTON'||x.onclick));if(b.length){b[0].click();return b[0].textContent.trim()}return 'none'})()"));
  await sleep(500);
  const body = () => E("document.body.innerText");
  const waitDialog = async (ms) => { const t0 = Date.now(); while (Date.now() - t0 < (ms || 8000)) { if (await E("!!document.getElementById('pdfrange')")) return 1; await sleep(120); } return -1; };
  await E("window.convAfter=function(){};window.doc.ents.length=0;window.doc.raw=[];1");
  const mk = (b64, name) => `(()=>{const s=atob(${JSON.stringify(b64)});const u=new Uint8Array(s.length);for(let i=0;i<s.length;i++)u[i]=s.charCodeAt(i);window.__pdf=new File([u],${JSON.stringify(name)},{type:'application/pdf'});pdfImportOpen(window.__pdf);return 1})()`;
  const tc = Buffer.from(clipPdf, "latin1").toString("base64");
  for (const L of ["en","ar","fr"]) {
    await E("setLang('"+L+"');window.doc.ents.length=0;window.doc.raw=[];1"); await sleep(200);
    await E(mk(tc, "clipmix.pdf")); await waitDialog();
    await E("document.getElementById('pdfrange_all').click();1"); await sleep(1600);
    console.log(L.toUpperCase()+" ENTS " + await E("doc.ents.length"));
    console.log(L.toUpperCase()+" MSG " + JSON.stringify((await body()).replace(/\s+/g," ").slice(0,340)));
    console.log(L.toUpperCase()+" GEO " + JSON.stringify(await E("doc.ents.map(e=>[e.t,[Math.round(e.a[0]*100)/100,Math.round(e.a[1]*100)/100],[Math.round(e.b[0]*100)/100,Math.round(e.b[1]*100)/100]])")));
    console.log(L.toUpperCase()+" BOX " + JSON.stringify(await E("(()=>{const m=document.getElementById('msg');const r=m.getBoundingClientRect();return {h:Math.round(r.height),sh:m.scrollHeight,ch:m.clientHeight,clip:m.scrollHeight>m.clientHeight+1,cls:m.className}})()")));
    await shot("apk_clip_"+L+".png");
  }
  ch.kill(); ws.close(); process.exit(0);
})();
