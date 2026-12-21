// Survey points import: the module parses, the app confirms, then the points enter the drawing as POINT
// entities. The axes-swapped warning must appear BEFORE anything is committed, and rejected rows are shown.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profsv_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  const pre = "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);

  ok("the check module is in the page", (await E("typeof DxfCheck === 'object' && typeof DxfCheck.checkAsync === 'function'")) === true);

  // the sheet itself: a deliberately broken DXF must list its errors, offer save-anyway and cancel
  const sheet = await E("(function(){ var N=String.fromCharCode(10); var t=['0','SECTION','2','ENTITIES','0','LINE','8','0','10','0','20','0','11','10','21','0','0','ENDSEC','0','EOF',''].join(N); var rep=DxfCheck.check(t); dxfCheckSheet('t.dxf', t, rep, false); var w=document.getElementById('wiz'); var rows=w.querySelectorAll('div[dir=auto]').length; return JSON.stringify({has:!!w, rows:rows, save:!!document.getElementById('chk_save'), cancel:!!document.getElementById('chk_cancel'), txt:w?w.textContent.slice(0,160):''}); })()");
  const sh = JSON.parse(sheet);
  ok("the check sheet opens with findings and the two buttons (" + sh.rows + " rows)", sh.has === true && sh.rows > 0 && sh.save === true && sh.cancel === true);
  ok("the sheet shows the counts in Arabic", /خطأ|تحذير/.test(sh.txt));

  const cancelled = await E("(function(){ document.getElementById('chk_cancel').click(); return JSON.stringify({gone:!document.getElementById('wiz'), msg:(document.getElementById('msg')||{}).textContent||''}); })()");
  const cc = JSON.parse(cancelled);
  ok("cancel closes the sheet and says the previous version is untouched", cc.gone === true && /اتلغى/.test(cc.msg));

  // the whole flow: name -> check with progress -> save writes only after the choice
  const flow = await E("(async function(){ window.__saved=null; dl=function(nm,text){ window.__saved=nm; return true; }; askExportName=function(ext,cb){ cb('flow.dxf'); }; DxfCheck.checkAsync=function(text,o){ window.__called=(o&&o.sliceMs)||0; if(o&&o.onProgress){o.onProgress(0.5);o.onProgress(1);} return Promise.resolve({counts:{pass:17,warning:1,error:0},findings:[{id:'test.warn',severity:'warning',autoFixable:false,title_ar:'تحذير تجريبي',fix_ar:''}]}); }; saveDXF(false); await new Promise(function(r){setTimeout(r,700);}); var w=document.getElementById('wiz'); var before={sheet:!!w, saved:window.__saved, slice:window.__called}; if(w&&document.getElementById('chk_save')){ document.getElementById('chk_save').click(); } await new Promise(function(r){setTimeout(r,400);}); var after={sheet:!!document.getElementById('wiz'), saved:window.__saved}; return JSON.stringify({before:before, after:after}); })()");
  const fl = JSON.parse(flow);
  ok("the save runs the check first with slicing and writes nothing until he chooses (" + JSON.stringify(fl.before) + ")", fl.before.sheet === true && fl.before.saved === null && fl.before.slice === 12);
  ok("save anyway then writes the file with the chosen name (" + JSON.stringify(fl.after) + ")", fl.after.sheet === false && fl.after.saved === "flow.dxf");

  // RC143: nothing to report means no sheet at all, and the file is written straight through
  const clean = await E("(async function(){ window.__saved=null; dl=function(nm,text){ window.__saved=nm; return true; }; askExportName=function(ext,cb){ cb('clean.dxf'); }; var real=DxfCheck.checkAsync; DxfCheck.checkAsync=function(t,o){ if(o&&o.onProgress)o.onProgress(1); return Promise.resolve({counts:{pass:19,warning:0,error:0},findings:[]}); }; saveDXF(false); await new Promise(function(r){setTimeout(r,500);}); var w=document.getElementById('wiz'); var o={sheet:!!w, saved:window.__saved}; DxfCheck.checkAsync=real; return JSON.stringify(o); })()");
  const cl = JSON.parse(clean);
  ok("a file where every check passed saves with no sheet (" + JSON.stringify(cl) + ")", cl.sheet === false && cl.saved === "clean.dxf");

  const aborted = await E("(async function(){ window.__saved=null; DxfCheck.checkAsync=function(){ return Promise.reject(new Error('boom')); }; saveDXF(false); await new Promise(function(r){setTimeout(r,600);}); var w=document.getElementById('wiz'); return JSON.stringify({sheet:!!w, saved:window.__saved, msg:(document.getElementById('msg')||{}).textContent||''}); })()");
  const ab = JSON.parse(aborted);
  ok("a failing check still lets him save, and says the check stopped (" + JSON.stringify(ab).slice(0, 120) + ")", ab.sheet === true && ab.saved === null && /اتوقف/.test(ab.msg));

  ok("no page errors", errs.length === 0);
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
