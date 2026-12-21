// The quantity table PDF must carry real Arabic: the parent's report was that Arabic layer names printed as «؟».
// This test reads the Arabic out of the PDF file itself (pdftotext over the generated file), not just "the file opens".
const { spawn, execSync } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_pdfar_" + process.pid, PDF = "/tmp/qty-ar.pdf", TXT = "/tmp/qty-ar.txt";
fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21055", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21055/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const log = [], ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.navigate", { url: URL }); await sleep(1000);
  await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await send("Page.navigate", { url: URL }); await sleep(900);

  ok("the Arabic font and the PDF writer are in the page", (await E("!!(window.OSAFONT&&window.PDFAR)")) === true);
  ok("the font carries the Arabic letters (glyph map non-empty)", (await E("Object.keys(window.OSAFONT.gid).length")) > 100);
  ok("the shaper has the joining table and the lam-alef ligature", (await E("Object.keys(window.OSAFONT.cls).length")) > 20 && (await E("Object.keys(window.OSAFONT.lig).length")) === 4);

  const NAMES = ["الحوائط", "الأعمدة", "أرضية الدور الأول"];
  const TITLE = "جدول كميات الدور الأول";
  await E("APP.doc.ents.length=0;APP.doc.layers={0:{color:7}};APP.doc.cur='0';APP.doc.push();1");
  await E(`(()=>{const D=APP.doc;${JSON.stringify(NAMES)}.forEach((n,i)=>{D.layer(n,3+i);const id=D.line([0,i*2],[10,i*2]);D.get(id).layer=n;});D.layer('WALLS-EXT',9);const q=D.line([0,9],[4,9]);D.get(q).layer='WALLS-EXT';1})()`);
  const built = await E(`(()=>{try{const r=CAD.qtyTable(APP.doc,{unit:'m',title:${JSON.stringify(TITLE)}});window.__pdf=r.pdf;return JSON.stringify({ok:1,len:r.pdf.length,rows:r.rows.length,notes:r.notes.length});}catch(e){return JSON.stringify({err:String(e&&e.message||e)})}})()`);
  const b = JSON.parse(built);
  ok("the table builds (" + built.slice(0, 90) + ")", b.ok === 1 && b.rows >= 4);
  const pdf = await E("window.__pdf");
  fs.writeFileSync(PDF, pdf, "latin1");
  ok("the PDF is written and starts with %PDF", typeof pdf === "string" && pdf.startsWith("%PDF-1.4"));
  ok("the PDF embeds a Type0/Identity-H font with a ToUnicode map", /\/Subtype \/Type0/.test(pdf) && /\/Encoding \/Identity-H/.test(pdf) && /\/ToUnicode/.test(pdf));
  ok("the font file itself is embedded (FontFile2)", /\/FontFile2 \d+ 0 R/.test(pdf));
  ok("no Helvetica/WinAnsi font is left in the file", !/WinAnsiEncoding/.test(pdf) && !/BaseFont \/Helvetica/.test(pdf));
  ok("no «؟» substitution note was added", !/print as \? in the PDF/.test(pdf));

  // now read the Arabic back out of the file itself
  let txt = "";
  try { execSync("pdftotext -enc UTF-8 " + PDF + " " + TXT, { stdio: "pipe" }); txt = fs.readFileSync(TXT, "utf8"); }
  catch (e) { txt = "PDFTOTEXT-FAILED:" + e.message; }
  const rev = s => [...s].reverse().join("");
  const norm = t => t.normalize("NFKC");            /* the PDF carries presentation forms; NFKC gives the letters */
  const txtN = norm(txt);
  const found = NAMES.filter(n => txtN.includes(n) || txtN.includes(rev(n)));
  ok("every Arabic layer name is readable in the PDF text: " + found.length + "/" + NAMES.length + " (" + NAMES.filter(n => !found.includes(n)).join(", ") + ")", found.length === NAMES.length);
  ok("the Arabic table title is readable in the PDF text", txtN.includes(TITLE) || txtN.includes(rev(TITLE)));
  ok("the Latin side of the table still reads (Layer / TOTAL / WALLS-EXT)", /Layer/.test(txt) && /TOTAL/.test(txt) && /WALLS-EXT/.test(txt));
  ok("no question mark took the place of an Arabic letter", !/\u061F/.test(txt) && !/\?\?\?/.test(txt));
  ok("the extracted text really is Arabic letters, not a picture of them", /[\u0600-\u06FF]{3,}/.test(txt));

  // the shaped glyph ids must differ from the isolated ones: a word in the middle of a word is medial
  const shapes = await E("(()=>{const a=PDFAR.enc('ب');const b=PDFAR.enc('بب');const c=PDFAR.enc('ببب');return JSON.stringify([a.hex,b.hex,c.hex])})()");
  const sh = JSON.parse(shapes);
  ok("shaping changes the glyphs with the position in the word (" + sh.join(" ") + ")", sh[0] !== sh[1].slice(0, 4) && sh[1] !== sh[2].slice(0, 8));
  // «اب»: the beh takes its final form (FE90) and the alef stays isolated (FE8D), and the alef is written first
  // «با» = beh then alef: the beh takes its initial form (FE91), the alef its final form (FE8E), and the alef
  // is written first because the line reads right to left
  ok("a right-to-left word is written in visual order", (await E("PDFAR.enc('با').hex")) === (await E("(()=>{const g=window.OSAFONT.gid;const h=n=>('000'+g[n].toString(16)).slice(-4).toUpperCase();return h(0xFE8E)+h(0xFE91)})()")));

  console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
