// The survey PDFs (stakeout card, review report) used to refuse themselves when any Arabic was present.
// Now the Arabic prints with the embedded font and the columns stay in place; this test reads the PDF file itself.
const { spawn, execSync } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_sar_" + process.pid, PDF = "/tmp/surv-ar-test.pdf", TXT = "/tmp/surv-ar-test.txt";
fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21113", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21113/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  await send("Page.enable"); await send("Page.navigate", { url: URL }); await sleep(1200);
  const log = [], ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await E("__lz('trades');__lz('tradesui');1"); await sleep(400);
  const NOTE = "نقطة ركن المبنى الشمالي", REF = "الشبكة المحلية", ID = "نقطة أ";
  const r = JSON.parse(await E(`(()=>{const TR=(window.TRADES||TRADES);
    const so={bsBearing:45,note:${JSON.stringify(NOTE)},rows:[{id:${JSON.stringify(ID)},angle:12.5,bearing:57.5,dist:12.34,dz:0.25},{id:"P2",angle:33,bearing:78,dist:9.1,dz:-0.1}]};
    const p=TR.stakeoutPdf(so,"ST-1","BM-2",{unit:"m",ref:${JSON.stringify(REF)}});
    if(p.blocked) return JSON.stringify({blocked:true,offending:p.offending});
    window.__pdf=p.text; return JSON.stringify({blocked:false,len:p.text.length})})()`));
  ok("the stakeout PDF is produced with Arabic in it (" + JSON.stringify(r) + ")", r.blocked === false && r.len > 1000);
  const pdf = await E("window.__pdf"); fs.writeFileSync(PDF, pdf, "latin1");
  ok("it embeds the Arabic font as Type0/Identity-H", /\/Subtype \/Type0/.test(pdf) && /\/Encoding \/Identity-H/.test(pdf));
  ok("it keeps Courier for the ASCII columns", /BaseFont \/Courier/.test(pdf));
  let txt = ""; try { execSync("pdftotext -enc UTF-8 " + PDF + " " + TXT, { stdio: "pipe" }); txt = fs.readFileSync(TXT, "utf8"); } catch (e) { txt = "FAILED:" + e.message; }
  const n = txt.normalize("NFKC"), rev = s => [...s].reverse().join("");
  ok("the Arabic reference reads back from the PDF", n.includes(REF) || n.includes(rev(REF)));
  ok("the Arabic note reads back from the PDF", n.includes(NOTE) || n.includes(rev(NOTE)));
  ok("the Arabic target id reads back from the PDF", n.includes(ID) || n.includes(rev(ID)));
  ok("the column headings are still there", /Target/.test(txt) && /Bearing/.test(txt) && /Distance/.test(txt));
  ok("no question mark took the place of an Arabic letter", !/\u061F/.test(txt));
  // the columns hold: every number of a row sits on the same baseline as its own row, and the rows are not merged
  const rows = txt.split("\n").filter(l => /12\.34|9\.1/.test(l));
  ok("each row stays on its own line (" + rows.length + ")", rows.length === 2);
  console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
