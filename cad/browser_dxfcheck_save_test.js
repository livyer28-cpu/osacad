// Save path with the DXF check in front of it: a clean file saves without a sheet, a report with something to look
// at shows the three buttons, and the fix button always shows what it will do before it does anything.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 23000 + (process.pid % 700);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profdxs_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  const pre = "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" +
    "window.__saves=[];window.AndroidBridge={edition:()=>'full',deviceId:()=>'ANDROIDID1234567890',licRead:()=>'',licWrite:()=>{},save:(n,t)=>{window.__saves.push(n);return 'saved'},saveB64:(n,b)=>{window.__saves.push(n);return 'saved'},listSaved:()=>'[]'};";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html?dxfsave=1" }); await sleep(2600);

  ok("the page loaded", (await E("typeof saveDXF")) === "function");

  // a clean report: no sheet, the file goes straight through
  await E("window.__origAsk=askExportName; askExportName=(k,cb)=>cb('t.dxf'); window.__origCheck=DxfCheck.checkAsync; DxfCheck.checkAsync=()=>Promise.resolve({counts:{pass:19,warning:0,error:0},findings:[]}); window.__origTo=CAD.toDXF; CAD.toDXF=()=>'0\\nEOF\\n'; window.__saves.length=0; 1");
  await E("saveDXF(false); 1"); await sleep(600);
  ok("a clean file saves with no report sheet", (await E("document.getElementById('wiz')?1:0")) === 0);
  ok("and the save did happen", (await E("window.__saves.length")) >= 1);

  // a report with an error and a fixable item: three buttons, and the fix shows its list first
  await E("DxfCheck.checkAsync=()=>Promise.resolve({counts:{pass:17,warning:1,error:1},findings:[{id:'handles.unique',severity:'error',autoFixable:true,title_ar:'هاندل مكرر',fix_ar:'هيتعاد ترقيم الهاندلات',examples:[]},{id:'coords.finite',severity:'warning',autoFixable:false,title_ar:'إحداثيات غير محدودة',fix_ar:'راجع الرسمة'}]}); window.__saves.length=0; 1");
  await E("saveDXF(false); 1"); await sleep(700);
  ok("a report with something in it shows the sheet", (await E("!!document.getElementById('wiz')")) === true);
  ok("the sheet carries the three buttons", (await E("!!document.getElementById('chk_save') && !!document.getElementById('chk_cancel') && !!document.getElementById('chk_fix')")) === true);
  ok("nothing was saved while the sheet is open", (await E("window.__saves.length")) === 0);
  ok("the save button names the error count", (await E("(document.getElementById('chk_save').textContent||'').indexOf('1')>=0")) === true);

  await E("document.getElementById('chk_fix').click(); 1"); await sleep(300);
  ok("the fix opens a sheet that says what will be fixed", (await E("!!document.getElementById('chk_fix_apply') && !!document.getElementById('chk_fix_back')")) === true);
  ok("it lists the fixable item and not the one that needs a person", (await E("(()=>{const t=document.getElementById('wiz').textContent||'';return /هاندل مكرر/.test(t) && !/إحداثيات غير محدودة/.test(t);})()")) === true);
  ok("still nothing saved before the fix is applied", (await E("window.__saves.length")) === 0);

  // back returns to the report, and cancel closes without saving
  await E("document.getElementById('chk_fix_back').click(); 1"); await sleep(250);
  ok("back returns to the report sheet", (await E("!!document.getElementById('chk_save')")) === true);
  await E("document.getElementById('chk_cancel').click(); 1"); await sleep(250);
  ok("cancel closes the sheet and saves nothing", (await E("(document.getElementById('wiz')?1:0)") ) === 0 && (await E("window.__saves.length")) === 0);

  // apply: the file is re-emitted, checked again, and only then saved
  await E("saveDXF(false); 1"); await sleep(600);
  await E("document.getElementById('chk_fix').click(); 1"); await sleep(250);
  await E("DxfCheck.checkAsync=()=>Promise.resolve({counts:{pass:19,warning:0,error:0},findings:[]}); document.getElementById('chk_fix_apply').click(); 1"); await sleep(800);
  ok("applying the fix re-checks and then saves", (await E("window.__saves.length")) >= 1);
  ok("no sheet is left behind after a clean re-check", (await E("document.getElementById('wiz')?1:0")) === 0);

  ok("no page errors", errs.length === 0);
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
