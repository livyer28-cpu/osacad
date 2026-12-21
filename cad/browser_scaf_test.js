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
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600); await E("window.__lispPickAll=1;1");

  const bi = JSON.parse(await E("JSON.stringify({files:(typeof lispFiles!=='undefined'? lispFiles.map(function(f){return f.name;}) : []), cmds:(typeof lispI!=='undefined'&&lispI)? lispI.commands() : []})"));
  ok("SCAF ships inside the app as a built-in program, no import (" + JSON.stringify(bi.files) + ")", bi.files.indexOf("SCAF.lsp") >= 0);
  ok("its command is available (" + bi.cmds.join(",") + ")", bi.cmds.indexOf("SCAF") >= 0);

  const driveSrc = lang => `(async function(){ var out={asks:[]}; try{ setLang('${lang}'); }catch(e){}
    doc.ents.length=0; doc.layers['SLAB']={color:7}; doc.cur='SLAB'; doc.insunits=6; doc.pline([[0,0],[6,0],[6,4],[0,4]], true);
    var rid=doc.ents[doc.ents.length-1].id;
    var p=lispRun('SCAF'), done=false; p.then(function(){done=true;},function(){done=true;});
    for(var i=0;i<70;i++){ await new Promise(function(r){setTimeout(r,110);}); if(done) break;
      if(typeof lispPend==='undefined'||!lispPend) continue;
      var req=lispPend.req||{}, k=req.kind, m=String(req.msg||''); out.asks.push(m);
      if(k==='entsel') lispAnswer({ent:rid}); else if(k==='point'||k==='corner') lispAnswer({pt:[0,0,0]});
      else lispAnswer({enter:true}); }
    out.done=done; out.ents=doc.ents.length; out.layers=Object.keys(doc.layers).filter(function(x){return /^SC-/.test(x);});
    out.msg=((document.getElementById('msg')||{}).textContent||'').slice(0,120);
    out.boq=(typeof lispLog!=='undefined')? lispLog.join('').slice(0,900) : ''; out.tail=(typeof lispLog!=='undefined')? lispLog.join('').slice(-400) : '';
    return JSON.stringify(out); })()`;

  const ar = JSON.parse(await E(driveSrc("ar")));
  ok("Arabic app: SCAF asks in Arabic (" + (ar.asks[0] || '').slice(0, 40) + ")", /[\u0600-\u06FF]/.test(ar.asks[0] || ''));
  ok("a full run on a 6x4 m slab draws the scaffold (" + ar.ents + " objects on " + ar.layers.length + " SC layers)", ar.done === true && ar.ents > 50 && ar.layers.length >= 6);
  ok("its BOQ comes out in Arabic (" + ar.boq.replace(/\n/g, ' ').slice(0, 70) + ")", /حصر كميات|قطعة/.test(ar.boq));
  ok("the BOQ carries the numbers it computed (" + ar.tail.replace(/\n/g, ' ').slice(-60) + ")", /29/.test(ar.boq) && /2\.802/.test(ar.tail));

  const en = JSON.parse(await E(driveSrc("en")));
  ok("English app: the same run asks in English (" + (en.asks[0] || '').slice(0, 40) + ")", /Select slab outline/.test(en.asks[0] || ''));
  ok("English run draws the same job (" + en.ents + " objects)", en.done === true && en.ents > 50);

  const fr = JSON.parse(await E(driveSrc("fr")));
  ok("French app: asks in French (" + (fr.asks[0] || '').slice(0, 40) + ")", /contour de la dalle/.test(fr.asks[0] || ''));

  ok("no page errors", errs.length === 0);
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
