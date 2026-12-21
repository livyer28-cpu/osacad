const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/profi18n_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21061", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21061/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Page.javascriptDialogOpening") { ws.send(JSON.stringify({ id: 99997, method: "Page.handleJavaScriptDialog", params: { accept: true } })); return; } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Page.navigate", { url: URL + "?v=" + Date.now() }); await sleep(3000);
  /* the object as the runtime holds it, after every Object.assign has run. Function values are written as their
     source text so nothing disappears from the export; everything else keeps its type, and nested objects stay nested. */
  const dump = async (lang) => E(`(()=>{ const o = I18N[${JSON.stringify(lang)}]; if(!o) return null;
    const out = {}; Object.keys(o).forEach(k => { const v = o[k];
      if (typeof v === "function") out[k] = "[function] " + String(v).replace(/\\s+/g," ").trim();
      else if (v && typeof v === "object") out[k] = v;
      else out[k] = v; });
    return JSON.stringify(out); })()`);
  const res = {};
  for (const lang of ["ar", "en", "fr"]) {
    const raw = await dump(lang);
    if (!raw || raw.startsWith("EXC")) { console.log("FAIL " + lang + " " + raw); process.exitCode = 1; continue; }
    const obj = JSON.parse(raw);
    fs.writeFileSync("/tmp/i18n-" + lang + ".json", JSON.stringify(obj, null, 2) + "\n", "utf8");
    res[lang] = obj;
    console.log("KEYS " + lang + " " + Object.keys(obj).length + " bytes " + fs.statSync("/tmp/i18n-" + lang + ".json").size);
  }
  const all = new Set([...Object.keys(res.ar || {}), ...Object.keys(res.en || {}), ...Object.keys(res.fr || {})]);
  const missing = { ar: [], en: [], fr: [] };
  for (const k of [...all].sort()) for (const l of ["ar", "en", "fr"]) if (!res[l] || res[l][k] === undefined) missing[l].push(k);
  console.log("DIFF ar-only-missing " + JSON.stringify(missing.ar));
  console.log("DIFF en-only-missing " + JSON.stringify(missing.en));
  console.log("DIFF fr-only-missing " + JSON.stringify(missing.fr));
  const fn = { ar: 0, en: 0, fr: 0 };
  for (const l of ["ar", "en", "fr"]) for (const k of Object.keys(res[l] || {})) if (typeof res[l][k] === "string" && String(res[l][k]).startsWith("[function] ")) fn[l]++;
  console.log("FUNCTIONS " + JSON.stringify(fn));
  ch.kill(); ws.close(); process.exit(process.exitCode || 0);
})();
