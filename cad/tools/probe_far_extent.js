/* 0.31.360: one far entity must not blank the sheet.
   On 0.31.359 the owner's Revit plan carried 6,722 entities but one of them sat 684,033 units away, so the view
   fitted everything and the drawing collapsed to a dot: a blank canvas that reads as a failed import. Here the
   view must fit the bulk, the far entity must be named in one line, the button must show it, and nothing may be
   deleted. This probe fails on 0.31.359 (no bulkExtents, no chip, blank canvas). */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_far_" + process.pid, sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = "file://" + __dirname + "/../cad.html";
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21131", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21131/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value; };
  const J = async e => { const v = await E("JSON.stringify(" + e + ")"); try { return JSON.parse(v); } catch (e2) { return null; } };
  let fail = 0, pass = 0; const ok = (c, n) => { console.log((c ? "PASS " : "FAIL ") + n); if (c) pass++; else fail++; };
  setTimeout(() => { console.log("FAIL timeout"); process.exit(1); }, 100000);
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: URL + "?v=" + Date.now() }); await sleep(3400);
  for (let i = 0; i < 40 && (await E("!!document.getElementById('bootov')")); i++) await sleep(250);
  /* a sheet-like cluster plus one entity far away, the shape of his file */
  const built = await E("(function(){ try{ APP.doc.ents.length=0; }catch(e){} var d=APP.doc; d.layers['PILES']=d.layers['PILES']||{color:3}; for(var i=0;i<200;i++){ d.add({t:'CIRCLE',c:[80000+i%20*40, -683500-Math.floor(i/20)*40],r:8,layer:'PILES'}); } d.add({t:'CIRCLE',c:[80455.28+684033,-683542.55],r:8,layer:'PILES'}); APP.draw(); return d.ents.length; })()");
  ok(built === 201, "201 entities built (200 in the sheet, 1 at 684,033 away): got " + built);
  await E("fit()"); await sleep(400);
  const state = await J("(function(){ var r=cv.getBoundingClientRect(); var inside=0,farIn=0,n=0; doc.ents.forEach(function(e){ n++; var x=(e.c?e.c[0]:0), y=(e.c?e.c[1]:0); var px=view.ox+x*view.s, py=view.oy-y*view.s; if(px>=0&&px<=r.width&&py>=0&&py<=r.height) inside++; }); var chip=document.getElementById('farchip'); return { n:n, inside:inside, chip: chip?String(chip.textContent):null, msg: String((document.getElementById('msg')||{}).textContent||''), s:view.s }; })()");
  ok(state && state.n === 201, "nothing was deleted by the fit (" + (state && state.n) + " of 201 still in the drawing)");
  ok(state && state.inside >= 190, "the bulk is on screen after the fit (" + (state && state.inside) + " of 201 entities inside the viewport)");
  { /* the point is not that the centres are inside the viewport - on the old build they all were, at 0.009 px per
       circle, which is a blank canvas. The bulk has to be READABLE: a pile circle must be at least 2 px across. */
    const dia = await J("(function(){ var e=doc.ents[0]; return e&&e.c?{d:2*e.r*view.s}:null; })()");
    ok(dia && dia.d >= 2, "the bulk is readable, not a dot: a pile circle draws " + (dia ? dia.d.toFixed(2) : "?") + " px across"); }
  ok(state && state.chip === "اعرضه", "the far entity is named with a tappable «اعرضه» (got " + JSON.stringify(state && state.chip) + ")");
  ok(state && /\d{3},\d{3}/.test(state.msg), "the status line gives the distance (got " + JSON.stringify(state && state.msg) + ")");
  { const fit1 = await J("(function(){ var m=document.getElementById('msg'); return { sw:m.scrollWidth, cw:m.clientWidth, txt:String(m.textContent) }; })()");
    ok(fit1 && fit1.sw <= fit1.cw + 1, "the one-line status card is not clipped (text " + Math.round(fit1 && fit1.sw) + "px in " + Math.round(fit1 && fit1.cw) + "px): " + JSON.stringify(fit1 && fit1.txt)); }
  const shot1 = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync("/tmp/far_bulk.png", Buffer.from(shot1.result.data, "base64"));
  await E("(function(){ var b=document.getElementById('farchip'); if(b) b.onclick(); return 1; })()"); await sleep(400);
  const after = await J("(function(){ var r=cv.getBoundingClientRect(); var x=80455.28+684033, y=-683542.55; var px=view.ox+x*view.s, py=view.oy-y*view.s; return { inView: px>=0&&px<=r.width&&py>=0&&py<=r.height, s:view.s, n:doc.ents.length, msg:String((document.getElementById('msg')||{}).textContent||'') }; })()");
  ok(after && after.inView, "tapping it zooms out to include the far entity, so nothing is hidden from him");
  ok(after && after.n === 201, "still nothing deleted after showing it (" + (after && after.n) + ")");
  const shot2 = await send("Page.captureScreenshot", { format: "png" });
  /* the import report carries the far entities as their own row, separate from the not-carried rows */
  await E("(function(){ try{ openImportDetails({units:{stated:true,name:'millimetres'},mappedTotal:201,notCarriedTotal:0,mapped:{CIRCLE:200},notCarried:{},notCarriedInBlocks:{},loss:[],read:{}}); }catch(e){ window.__impErr=String(e&&e.message); } return 1; })()");
  await sleep(400);
  const imp = await J("(function(){ var r=document.getElementById('imp_far'); var b=document.getElementById('imp_far_show'); var e=window.__impErr||null; return { row: r?String(r.textContent):null, btn: b?String(b.textContent):null, err: e }; })()");
  ok(imp && imp.row && /1/.test(imp.row) && /683/.test(imp.row.replace(/[^0-9]/g, "").replace(/^/, "")) || (imp && /683,712|683712/.test(String(imp.row).replace(/,/g, ""))), "the import report has its own row for the far entities: " + JSON.stringify(imp && imp.row) + (imp && imp.err ? " ERR " + imp.err : ""));
  ok(imp && imp.btn, "that row carries the «" + (imp && imp.btn) + "» button, so the report itself can show them");
  { /* the summary line under the report title must fit its own box, and its last word must be a whole word:
       it used to end with an abbreviated unit that read as a clipped line at the card edge. */
    const h = await J("(function(){ var x=document.getElementById('imp_head'); if(!x) return null; var r=x.getBoundingClientRect(); var p=x.parentElement.getBoundingClientRect(); return { sw:x.scrollWidth, cw:x.clientWidth, txt:String(x.textContent), inside: r.right <= p.right + 1 }; })()");
    ok(h && h.sw <= h.cw + 1 && h.inside, "the report summary line fits its box (" + Math.round(h && h.sw) + "px in " + Math.round(h && h.cw) + "px)");
    ok(h && /\u0645\u0644\u0644\u064a\u0645\u062a\u0631/.test(h.txt), "the units are a whole word, not an abbreviation that reads as a cut: " + JSON.stringify(h && h.txt)); }
  { const shot3 = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/far_report.png", Buffer.from(shot3.result.data, "base64")); }
  fs.writeFileSync("/tmp/far_all.png", Buffer.from(shot2.result.data, "base64"));
  console.log("---- " + pass + " pass, " + fail + " fail");
  try { ws.close(); } catch (e) { } try { ch.kill(); } catch (e) { }
  try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
