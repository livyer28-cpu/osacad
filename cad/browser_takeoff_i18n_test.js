/* 0.31.275: the export speaks the language of the screen - headings, statuses, class names, labels, notes -
   in Arabic, French and English, and the export carries every result line instead of the first two. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/proftk_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21066", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21066/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Page.javascriptDialogOpening") { ws.send(JSON.stringify({ id: 99997, method: "Page.handleJavaScriptDialog", params: { accept: true } })); return; } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Page.navigate", { url: URL }); await sleep(2200);
  await E("localStorage.setItem('osacad_coach_v1','1')");
  await send("Page.navigate", { url: URL }); await sleep(2200);
  /* a slab 5x4 with a 1x1 opening, so the book has a deduction line to carry */
  const build = `(()=>{ doc.ents.length=0; doc.layers={}; const L=doc.layer('SLAB',1);
    doc.pline([[0,0],[5,0],[5,4],[0,4]], true); doc.pline([[1,1],[2,1],[2,2],[1,2]], true);
    const T=CAD.takeoff(doc,{unit:'m'}); const rules=T.rows.map(r=> r.key==='SLAB'?{cls:'concrete',thk:'200'}:{});
    window.__bk = CAD.takeoffBook(T, rules, 1, tkSay); return window.__bk.csv; })()`;
  const csv = async (lang) => { await E("setLang('" + lang + "')"); return await E(build); };
  const en = await csv("en"), ar = await csv("ar"), fr = await csv("fr");
  const head = c => c.split("\n")[0].replace(/^\ufeff/, "");
  ok("english export keeps its headings", /^Kind,Name,Class/.test(head(en)));
  ok("arabic export headings are arabic", /النوع/.test(head(ar)) && /ملاحظات/.test(head(ar)) && !/Kind,Name/.test(head(ar)));
  ok("french export headings are french", /^Type,Nom,Poste/.test(head(fr)) && /Notes/.test(head(fr)));
  ok("arabic export says the hole was deducted", /فتحات مخصومة: 1/.test(ar));
  ok("french export says the hole was deducted", /Trémies déduites : 1/.test(fr));
  ok("arabic export has no english status", !/NEEDS REVIEW/.test(ar) && /محتاج مراجعة|تمام/.test(ar));
  ok("french export has no english status", !/NEEDS REVIEW/.test(fr) && /À VÉRIFIER|ok/.test(fr));
  ok("the deduction line survives in the export (all results column)", /Holes deducted: 1/.test(en) && /= 3.8 m3/.test(en));
  ok("arabic rows carry the arabic class name", /خرسانة/.test(ar));
  ok("french rows carry the french class name", /béton/.test(fr));
  ch.kill(); ws.close(); process.exit(process.exitCode || 0);
})();
