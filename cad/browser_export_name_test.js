// RC92: the exports section is called التصديرات, and an exported drawing is named after the drawing plus the date,
// never overwriting an existing file. Label and naming only: storage and opening are untouched.
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profexp_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 250); return r.result.value; };
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable"); await send("Runtime.enable");
  const pre = `window.__saved=[];window.__existing=[];window.AndroidBridge={edition:()=>"full",deviceId:()=>"a1b2c3d4e5f60718",dwgNative:()=>"0",
      licRead:()=>localStorage.getItem("__lic")||"",licWrite:(j)=>localStorage.setItem("__lic",j),
      save:(n,t)=>{window.__saved.push(n);return "saved "+n},
      listSaved:()=>"OK\\n"+window.__existing.map(n=>n+"\\t100\\t1700000000\\t/app").join("\\n")};` +
    `localStorage.setItem('__lic',JSON.stringify({token:"X",at:Date.now(),ok:1,kind:"paid"}));localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);

  ok("the section is called التصديرات", (await E("I18N.ar.savedfiles")) === "التصديرات" && (await E("I18N.ar.svlist")) === "التصديرات");
  ok("no المحفوظات label is left anywhere in the page text", !(await E("document.documentElement.innerHTML")).includes("المحفوظات"));
  // the name field: prefilled with the current layer, editable, and what is typed is the name
  const dlg = await E("(doc.cur='A-WALL', askExportName('dxf', (nm)=>{ window.__picked=nm; }), (function(){ const i=document.getElementById('expname'); return i ? i.value : 'NO FIELD'; })())");
  ok("the field is prefilled with the layer name (" + dlg + ")", dlg === "A-WALL");
  await E("(document.getElementById('expname').value='مخطط فيلا', 1)");
  await E("(function(){ const el=document.getElementById('wiz'); const b=[...el.querySelectorAll('button')][0]; b.click(); return 1; })()");
  const picked = await E("window.__picked");
  ok("what he types is the file name (" + picked + ")", picked === "مخطط فيلا.dxf");
  ok("the dialog closes after saving", (await E("String(!!document.getElementById('wiz'))")) === "false");
  // untouched field -> the layer name, and with no layer the drawing name
  const n1 = await E("(doc.cur='A-DIMS', exportName('dxf'))");
  ok("an untouched field uses the layer name (" + n1 + ")", n1 === "A-DIMS.dxf");
  const n2 = await E("(doc.cur='0', fname='plan-osama.dxf', exportName('dxf'))");
  ok("with no layer it falls back to the drawing name (" + n2 + ")", n2 === "plan-osama.dxf");
  const n3 = await E("(window.__existing=[], exportName('dxf', '', 'مخطط/فيلا:٢'))");
  ok("Arabic stays Arabic, only filesystem characters are replaced (" + n3 + ")", !/[\\/:*?"<>|]/.test(n3) && n3.indexOf("مخطط") === 0);
  const n4 = await E("(window.__existing=['plan-osama.dxf','plan-osama-2.dxf'], exportName('dxf', '', 'plan-osama'))");
  ok("an existing name gets -3, never an overwrite (" + n4 + ")", n4 === "plan-osama-3.dxf");
  const n5 = await E("(window.__existing=[], exportName('dwg', '', 'plan-osama'))");
  ok("the DWG export takes the same name (" + n5 + ")", n5 === "plan-osama.dwg");
  ok("no page errors", errs.length === 0);
  console.log(log.join("\n"));
  ch.kill(); process.exit(process.exitCode || 0);
})();
