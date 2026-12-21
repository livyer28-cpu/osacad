/* 0.31.280: the three dictionaries must hold the same keys. A key that exists in one language only shows up as raw
   text to the user of the other two (that is how the nine guide_* keys hid: an English guide read "guide_dim").
   This is the guard the raw-key sweep hangs on: a tenth one cannot appear silently. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/profpar_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21060", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21060/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Page.javascriptDialogOpening") { ws.send(JSON.stringify({ id: 99997, method: "Page.handleJavaScriptDialog", params: { accept: true } })); return; } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Page.navigate", { url: URL + "?v=" + Date.now() }); await sleep(3000);
  const counts = JSON.parse(await E("JSON.stringify({ar:Object.keys(I18N.ar).length,en:Object.keys(I18N.en).length,fr:Object.keys(I18N.fr).length})"));
  console.log("COUNTS " + JSON.stringify(counts));
  const diff = JSON.parse(await E(`(()=>{ const L=["ar","en","fr"]; const all=new Set(); L.forEach(l=>Object.keys(I18N[l]).forEach(k=>all.add(k)));
    const miss={ar:[],en:[],fr:[]}; all.forEach(k=>L.forEach(l=>{ if(I18N[l][k]===undefined) miss[l].push(k); }));
    L.forEach(l=>miss[l].sort()); return JSON.stringify(miss); })()`));
  ok("arabic is missing nothing: " + JSON.stringify(diff.ar), diff.ar.length === 0);
  ok("english is missing nothing: " + JSON.stringify(diff.en), diff.en.length === 0);
  ok("french is missing nothing: " + JSON.stringify(diff.fr), diff.fr.length === 0);
  ok("all three hold the same number of keys (" + JSON.stringify(counts) + ")", counts.ar === counts.en && counts.en === counts.fr);
  /* a value that is only the key itself is the other way a raw key reaches the screen */
  const same = JSON.parse(await E(`(()=>{ const out={ar:[],en:[],fr:[]}; ["ar","en","fr"].forEach(l=>{ Object.keys(I18N[l]).forEach(k=>{ const v=I18N[l][k]; if(typeof v==="string" && v.trim()===k) out[l].push(k); }); }); return JSON.stringify(out); })()`));
  ok("no value is just its own key: " + JSON.stringify(same), same.ar.length === 0 && same.en.length === 0 && same.fr.length === 0);
  /* and the guide paragraphs are real text in all three, not the key */
  const g = JSON.parse(await E(`(()=>{ const out={}; ["ar","en","fr"].forEach(l=>{ out[l]=Object.keys(I18N[l]).filter(k=>/^guide_/.test(k)).map(k=>String(I18N[l][k]).length).reduce((a,b)=>a+b,0); }); return JSON.stringify(out); })()`));
  ok("the guide paragraphs are written in all three languages (total characters " + JSON.stringify(g) + ")", g.ar > 1000 && g.en > 800 && g.fr > 800);
  ch.kill(); ws.close(); process.exit(process.exitCode || 0);
})();
