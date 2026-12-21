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
  const pre = "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html?v=" + Date.now() }); await sleep(2600); await E("window.__lispPickAll=1;1");

  // drive SCAF up to its keyword prompt
  const st = JSON.parse(await E(`(async function(){ var out={};
    doc.ents.length=0; doc.layers={}; doc.insunits=6; doc.layers['SLAB']={color:7}; doc.cur='SLAB'; doc.pline([[0,0],[6,0],[6,4],[0,4]], true);
    var rid=doc.ents[doc.ents.length-1].id; var p=lispRun('SCAF'), done=false; p.then(function(){done=true;},function(){done=true;});
    for (var i=0;i<40;i++){ await new Promise(function(r){setTimeout(r,110);}); if(done) break;
      if(typeof lispPend==='undefined'||!lispPend) continue;
      var k=lispPend.req.kind;
      if(k==='kword'){ break; }
      if(k==='entsel') lispAnswer({ent:rid}); else lispAnswer({enter:true}); }
    await new Promise(function(r){setTimeout(r,150);});
    var row=document.getElementById('lispkwrow');
    out.hasRow=!!row;
    out.btns=row? [...row.querySelectorAll('.lisp_kw')].map(function(b){return b.dataset.kw;}) : [];
    out.labels=row? [...row.querySelectorAll('.lisp_kw')].map(function(b){return b.textContent;}) : [];
    out.marked=row? [...row.querySelectorAll('.lisp_kw')].filter(function(b){return /✓/.test(b.textContent);}).map(function(b){return b.dataset.kw;}) : [];
    return JSON.stringify(out); })()`));
  ok("the keyword prompt shows the routine's own keywords (" + JSON.stringify(st.btns) + ")", st.hasRow === true && JSON.stringify(st.btns) === JSON.stringify(["Cuplock","Frame","Prop","Tour"]));
  ok("each option reads as a numbered name (" + JSON.stringify(st.labels) + ")", JSON.stringify(st.labels) === JSON.stringify(["1 Cuplock ✓", "2 Frame", "3 Prop", "4 Tour"]));
  ok("the default is marked (" + JSON.stringify(st.marked) + ")", st.marked.length === 1 && st.marked[0] === "Cuplock");

  // the button sends the keyword string itself
  const after = JSON.parse(await E(`(async function(){ var out={};
    document.querySelector('#lispkwrow .lisp_kw[data-kw="Frame"]').click();
    await new Promise(function(r){setTimeout(r,300);});
    out.nextKind = (typeof lispPend!=='undefined'&&lispPend)? lispPend.req.kind : null;
    out.nextMsg = (typeof lispPend!=='undefined'&&lispPend)? String(lispPend.req.msg||'').slice(0,40) : '';
    out.typ = null; try { out.typ = lispI.eval('typ'); } catch(e){ out.typ='ERR:'+e.message; }
    return JSON.stringify(out); })()`));
  ok("clicking Frame sends the keyword and the routine moves on (" + after.nextKind + ": " + after.nextMsg + ")", after.nextKind !== null && after.nextKind !== "kword");


  const typed = JSON.parse(await E(`(async function(){ var out={};
    try { if (typeof lispPend!=='undefined' && lispPend) lispAnswer({cancel:true}); } catch(e){}
    await new Promise(function(r){setTimeout(r,400);});
    doc.ents.length=0; doc.layers={}; doc.insunits=6; doc.layers['SLAB']={color:7}; doc.cur='SLAB'; doc.pline([[0,0],[6,0],[6,4],[0,4]], true);
    var rid=doc.ents[doc.ents.length-1].id; var p=lispRun('SCAF'), done=false; p.then(function(){done=true;},function(){done=true;});
    for (var i=0;i<40;i++){ await new Promise(function(r){setTimeout(r,110);}); if(done) break;
      if(typeof lispPend==='undefined'||!lispPend) continue;
      if(lispPend.req.kind==='kword'){ break; } if(lispPend.req.kind==='entsel') lispAnswer({ent:rid}); else lispAnswer({enter:true}); }
    await new Promise(function(r){setTimeout(r,120);});
    lispTyped('2');
    await new Promise(function(r){setTimeout(r,300);});
    out.nextKind=(typeof lispPend!=='undefined'&&lispPend)? lispPend.req.kind : null;
    out.nextMsg=(typeof lispPend!=='undefined'&&lispPend)? String(lispPend.req.msg||'').slice(0,30) : '';
    return JSON.stringify(out); })()`));
  ok("typing 2 picks Frame and the routine moves on (" + typed.nextKind + ")", typed.nextKind !== null && typed.nextKind !== "kword");

  // a keyword that contains a slash must not break the picker
  const slash = JSON.parse(await E(`(async function(){ var out={};
    try { if (typeof lispPend!=='undefined' && lispPend) lispAnswer({cancel:true}); } catch(e){}
    await new Promise(function(r){setTimeout(r,400);});
    lispAdd('kw.lsp','(defun c:kwtest () (initget "A/B C-D") (setq kk (getkword "\\\\nPick [A/B/C-D] <C-D>: ")) (princ kk))');
    var p=lispRun('KWTEST'), done=false; p.then(function(){done=true;},function(){done=true;});
    for (var i=0;i<20;i++){ await new Promise(function(r){setTimeout(r,100);}); if(document.getElementById('lispkwrow')) break; }
    var row=document.getElementById('lispkwrow');
    out.btns=row? [...row.querySelectorAll('.lisp_kw')].map(function(b){return b.dataset.kw;}) : [];
    out.marked=row? [...row.querySelectorAll('.lisp_kw')].filter(function(b){return /✓/.test(b.textContent);}).map(function(b){return b.dataset.kw;}) : [];
    if (row) row.querySelector('.lisp_kw[data-kw="A/B"]').click();
    await new Promise(function(r){setTimeout(r,300);});
    out.k = (typeof lispLog!=='undefined')? lispLog.slice(-2).join('') : '';
    return JSON.stringify(out); })()`));
  ok("a keyword with a slash survives the picker (" + JSON.stringify(slash.btns) + ")", JSON.stringify(slash.btns) === JSON.stringify(["A/B","C-D"]));
  ok("and it is sent as the string A/B (routine printed " + JSON.stringify(String(slash.k).slice(0,20)) + ")", /A\/B/.test(String(slash.k)));

  ok("no page errors", errs.length === 0);
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
