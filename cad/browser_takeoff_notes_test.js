/* 0.31.275: the take-off notes reach the screen in the user's language, including the one that says
   elliptical arcs are not counted. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/proftkn_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21065", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21065/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Page.javascriptDialogOpening") { ws.send(JSON.stringify({ id: 99997, method: "Page.handleJavaScriptDialog", params: { accept: true } })); return; } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/pdf/" + n, Buffer.from(r.result.data, "base64")); };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable"); await send("Runtime.enable");
  const pre = "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('osacad_unit','m');";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: URL + "?v=" + Date.now() }); await sleep(2600);
  const draw = `(()=>{ doc.ents.length=0; doc.layers={}; doc.layer('MIX',1);
    doc.pline([[0,0],[4,0],[4,4],[0,4]], true); doc.ellipse([10,10],[2,0],1); return doc.ents.length; })()`;
  const run = async (lang) => {
    await E("setLang('" + lang + "')");
    await E(draw);
    await E("(()=>{const o=document.getElementById('tkp'); if(o) o.remove(); openTakeoff(); return 1})()"); await sleep(700);
    /* the panel's own controls, the way browser_takeoff_test drives them */
    console.log("DRAW " + await E("JSON.stringify({ents:doc.ents.length,lays:Object.keys(doc.layers||{}),err:(window.__err||null)})"));
    console.log("DBG " + await E("JSON.stringify({tkp:!!document.getElementById('tkp'),kinds:document.querySelectorAll('#tkp .tk_kind').length,rows:document.querySelectorAll('#tkp [id^=tk_row_]').length,cls:document.querySelectorAll('#tkp select').length,body:document.body.innerText.slice(0,80)})"));
    const idx = await E(`(()=>{const rows=[...document.querySelectorAll('#tkp [id^=tk_row_]')];
      for(const r of rows){ if(/MIX/.test(r.textContent)) return r.id.replace('tk_row_',''); } return '-1'; })()`);
    if (idx === "-1") return "NOROW";
    await E(`(()=>{const s=document.getElementById('tk_cls_${idx}'); s.value='concrete'; s.onchange(); return 1})()`); await sleep(300);
    await E(`(()=>{const r=document.getElementById('tk_row_${idx}'); const inp=r.querySelector('input'); if(inp){inp.value='100'; inp.oninput&&inp.oninput(); inp.dispatchEvent(new Event('change',{bubbles:true}));} return 1})()`); await sleep(500);
    return await E(`(document.getElementById('tk_res_${idx}')||{}).textContent||''`);
  };
  const ar = await run("ar");
  await E("(()=>{const r=[...document.querySelectorAll('#tkp [id^=tk_row_]')].find(x=>/MIX/.test(x.textContent)); if(r) r.scrollIntoView({block:'center'}); return 1})()"); await sleep(400);
  await shot("tk_notes_ar.png");
  const fr = await run("fr"), en = await run("en");
  ok("arabic screen shows the elliptical-arc note", /الأقواس الناقصة/.test(String(ar)));
  ok("french screen shows the elliptical-arc note", /arcs elliptiques/i.test(String(fr)));
  ok("english screen shows the elliptical-arc note", /elliptical arcs are not/i.test(String(en)));
  ok("the note is not a raw key and not empty", String(ar).length > 10 && !/^note$/.test(String(ar)));
  /* and the same note is in the export, in the same language */
  const csv = async (lang) => { await E("setLang('" + lang + "')"); return await E(`(()=>{ const T=CAD.takeoff(doc,{unit:'m'}); const rules=T.rows.map(r=> r.key==='MIX'?{cls:'concrete',thk:'100'}:{}); return CAD.takeoffBook(T, rules, 1, tkSay).csv; })()`); };
  ok("the arabic export carries the elliptical-arc note", /الأقواس الناقصة/.test(await csv("ar")));
  ok("the french export carries the elliptical-arc note", /arcs elliptiques/i.test(await csv("fr")));
  ok("the english export carries the elliptical-arc note", /elliptical arcs are not/i.test(await csv("en")));
  console.log("AR: " + String(ar).replace(/\s+/g, " ").slice(0, 220));
  ch.kill(); ws.close(); process.exit(process.exitCode || 0);
})();
