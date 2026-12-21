/* OSACAD regression runner - every item fixed so far, checked against the built page before a build goes out.
   Usage: node regression.js [path/to/cad.html]      prints "REGRESSION pass=N fail=M" and one line per check. */
const { spawn } = require("child_process"), fs = require("fs"), path = require("path");
const PAGE = process.argv[2] || path.join(__dirname, "cad.html");
const sleep = ms => new Promise(r => setTimeout(r, ms));

async function session(fn, opts) {
  const UD = "/tmp/osa-reg-" + Date.now() + "-" + Math.floor(Math.random() * 1e6);
  const ch = spawn("google-chrome", ["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=0","--user-data-dir="+UD,"about:blank"], {stdio:"ignore"});
  let PORT = 0;
  for (let i = 0; i < 80; i++) { try { const t = fs.readFileSync(UD + "/DevToolsActivePort","utf8").split("\n"); if (t[0]) { PORT = +t[0]; break; } } catch (e) {} await sleep(200); }
  const j = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json();
  const pg = j.find(x => x.type === "page"); const ws = new WebSocket(pg.webSocketDebuggerUrl);
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({id:i, method:m, params:p})); });
  const E = async e => { const m = await send("Runtime.evaluate", {expression:e, returnByValue:true, awaitPromise:true});
    if (m.result && m.result.exceptionDetails) return "EXC " + ((m.result.exceptionDetails.exception && m.result.exceptionDetails.exception.description) || "").split("\n")[0].slice(0,160);
    return m.result && m.result.result ? m.result.result.value : null; };
  await send("Page.enable"); await send("Runtime.enable");
  if (!opts || !opts.webdriver) await send("Page.addScriptToEvaluateOnNewDocument", {source:"try{Object.defineProperty(navigator,'webdriver',{get:function(){return false}})}catch(e){}"});
  if (!opts || opts.seen !== false) await send("Page.addScriptToEvaluateOnNewDocument", {source:"try{localStorage.setItem('osacad_intro_seen_v3','1')}catch(e){}"});
  if (opts && opts.seed) await send("Page.addScriptToEvaluateOnNewDocument", {source: opts.seed});
  await send("Emulation.setDeviceMetricsOverride", {width:360, height:740, deviceScaleFactor:1, mobile:true});
  const nav = async (q) => { await send("Page.navigate", {url:"file://" + PAGE + (q || "")}); await sleep(7000); };
  const navFast = async (q) => { await send("Page.navigate", {url:"file://" + PAGE + (q || "")}); await sleep(350); };
  try { return await fn({send, E, nav, navFast, sleep}); }
  finally { try { ws.close(); } catch (e) {} try { ch.kill("SIGKILL"); } catch (e) {} }
}

const checks = [];
const check = (id, what, fn) => checks.push({id, what, fn});

/* ---- opening ---- */
check("intro_cover", "nothing paints before the intro: the head cover hides the app on the first frame", async s => {
  await s.navFast(); await s.sleep(250);
  const r = await s.E("JSON.stringify({boot:document.documentElement.classList.contains('osaBoot'), app:(function(){var a=document.getElementById('app');return a?getComputedStyle(a).visibility:'-'})(), sc:!!document.getElementById('startsc')})");
  const o = JSON.parse(r || "{}");
  return {ok: o.boot === true && o.app === "hidden", detail: r};
});
check("intro_skip", "the intro has a visible skip button that ends it and marks it seen", async s => {
  await s.nav(); await s.sleep(500);
  let before = "NOBTN";
  for (let i = 0; i < 30; i++) {                                  /* the module takes a moment to put the button up */
    before = await s.E("(function(){var b=document.getElementById('introskip'); if(!b) return 'NOBTN'; var r=b.getBoundingClientRect(); return JSON.stringify({t:b.textContent.trim(), rect:[Math.round(r.left),Math.round(r.top),Math.round(r.width),Math.round(r.height)]});})()");
    if (before !== "NOBTN") break;
    await s.sleep(400);
  }
  if (before === "NOBTN") return {ok:false, detail:"no skip button within 12 s"};
  await s.E("(function(){var b=document.getElementById('introskip'); if(b) b.click(); return 1})()");
  await s.sleep(1200);
  const after = await s.E("JSON.stringify({host:!!document.getElementById('introhost'), seen:(function(){try{return localStorage.getItem('osacad_intro_seen_v3')}catch(e){return null}})(), boot:document.documentElement.classList.contains('osaBoot')})");
  const o = JSON.parse(after || "{}");
  return {ok: o.host === false && o.seen === "1" && o.boot === false, detail: before + " -> " + after};
});

/* ---- tabs ---- */
check("tabs_one", "the tab strip is on screen with one tab carrying the open file's name", async s => {
  await s.nav(); await s.sleep(6000);
  const r = await s.E("(function(){var el=document.getElementById('tabstrip'); if(!el) return JSON.stringify({strip:false}); var bs=[...el.querySelectorAll('[data-tab]')]; var r2=el.getBoundingClientRect(); return JSON.stringify({strip:true, top:Math.round(r2.top), h:Math.round(r2.height), n:bs.length, name:bs.length?bs[0].textContent.replace(/[×•]/g,'').trim():null, plus:!!document.getElementById('tabnew')});})()");
  const o = JSON.parse(r || "{}");
  return {ok: o.strip === true && o.n === 1 && o.plus === true && o.top >= 60 && o.top < 200, detail: r};
});
check("tabs_two", "a second file opens in its own tab and the active one is marked", async s => {
  await s.nav(); await s.sleep(6000);
  await s.E("(function(){fname='second.osa'; TABSET.beforeOpen('second.osa'); TABSET.capture(); TABSET.render(); return 1})()");
  await s.sleep(400);
  const r = await s.E("(function(){var el=document.getElementById('tabstrip'); var bs=[...el.querySelectorAll('[data-tab]')]; return JSON.stringify({n:TABSET.list().length, cur:TABSET.cur(), on:bs.map(function(b){return getComputedStyle(b).borderColor})});})()");
  const o = JSON.parse(r || "{}");
  return {ok: o.n === 2 && o.cur === 1 && o.on && o.on[1] !== o.on[0], detail: r};
});
check("tabs_persist", "the tabs come back after a restart on the tab that was active", async s => {
  await s.nav(); await s.sleep(6000);
  await s.E("(function(){fname='second.osa'; TABSET.beforeOpen('second.osa'); TABSET.capture(); TABSET.render(); TABSET.persist(); return 1})()");
  await s.sleep(3000);                            /* the write is debounced by 700 ms and then goes to IndexedDB */
  await s.nav(); await s.sleep(8000);
  const r = await s.E("JSON.stringify({n:TABSET.list().length, cur:TABSET.cur(), strip:!!document.getElementById('tabstrip')})");
  const o = JSON.parse(r || "{}");
  return {ok: o.n === 2 && o.cur === 1 && o.strip === true, detail: r};
});

/* ---- files ---- */
check("open_button", "«فتح ملف» and «جديد» are in the top bar and a real hit test reaches them", async s => {
  await s.nav("?demo=1"); await s.sleep(7000);   /* with a drawing open: the start screen has its own open card */
  for (let i = 0; i < 20; i++) {                   /* the boot overlay goes away on its own; wait for it, do not assume */
    const b = await s.E("(function(){var o=document.getElementById('bootov'); return o?getComputedStyle(o).display:'gone';})()");
    if (b === "gone" || b === "none") break;
    await s.sleep(400);
  }
  const r = await s.E("(function(){function at(id){var b=document.getElementById(id); if(!b) return null; var q=b.getBoundingClientRect(); var h=document.elementFromPoint(Math.round(q.left+q.width/2),Math.round(q.top+q.height/2)); return {rect:[Math.round(q.left),Math.round(q.top),Math.round(q.width),Math.round(q.height)], hit:h?(h.id||h.tagName):null, lab:b.getAttribute('aria-label')};} return JSON.stringify({open:at('bar_open'), neu:at('bar_new')});})()");
  const o = JSON.parse(r || "{}");
  return {ok: !!(o.open && o.open.hit === "bar_open" && o.neu && o.neu.hit === "bar_new"), detail: r};
});
check("boot_recent", "the drawing he had open comes back at boot from the records", async s => {
  await s.nav("?demo=1"); await s.sleep(7000);
  const seed = await s.E("(function(){try{var snap=recentSnapNow(); if(!snap) return 'NOSNAP'; recentTouch('reg-boot.osa','/Download',snap); return JSON.stringify({n:recentList().length, id:recentList()[0]&&recentList()[0].id, bytes:snap.length});}catch(e){return 'ERR '+e.message}})()");
  await s.sleep(1500);
  const afterSeed = await s.E("JSON.stringify({n:recentList().length, ls:(function(){try{return (localStorage.getItem('osacad_recent_v1')||'').slice(0,80)}catch(e){return 'E'}})()})");
  await s.nav(); await s.sleep(7500);
  const listed = await s.E("JSON.stringify({n:recentList().length, first:recentList()[0]&&recentList()[0].name})");
  const r = await s.E("JSON.stringify({ents:(typeof doc!=='undefined'&&doc.ents)?doc.ents.length:null, startsc:!!document.getElementById('startsc')})");
  const o = JSON.parse(r || "{}");
  return {ok: (o.ents || 0) > 100 && o.startsc === false, detail: r + " | seed=" + seed + " | afterSeed=" + afterSeed + " | onReload=" + listed};
});
check("boot_gone", "a record whose bytes are gone says so and opens the default sheet", async s => {
  /* the record is planted on the new document, not the old one: leaving the page fires the app's own record-keeping and
     would replace it before the boot could read it */
  await s.send("Page.addScriptToEvaluateOnNewDocument", {source:"try{localStorage.setItem('osacad_recent_v1',JSON.stringify([{id:'gone.osa|',name:'gone.osa',folder:'',at:Date.now()}]))}catch(e){}"});
  await s.nav(); await s.sleep(8000);
  const r = await s.E("JSON.stringify({ents:(typeof doc!=='undefined'&&doc.ents)?doc.ents.length:null, msg:((document.getElementById('msg')||{}).textContent||'').slice(0,60)})");
  const o = JSON.parse(r || "{}");
  return {ok: o.ents === 0 && /مش موجودة/.test(o.msg || ""), detail: r};
});

/* ---- project form ---- */
check("form_rooms", "the room-count field is on screen when the panel opens and a hit test reaches it", async s => {
  await s.nav(); await s.sleep(6000);
  await s.E("(function(){try{document.getElementById('startsc')&&document.getElementById('startsc').remove()}catch(e){};1})()");
  await s.E("(async function(){try{await __lz('engine')}catch(e){}; try{openWizard()}catch(e){}; return 1})()");
  await s.sleep(2500);
  const r = await s.E("(function(){var b=document.getElementById('w_roomstop'); var i=document.getElementById('w_rooms'); if(!b||!i) return JSON.stringify({bar:!!b, inp:!!i}); var rb=b.getBoundingClientRect(), ri=i.getBoundingClientRect(); var h=document.elementFromPoint(Math.round(ri.left+ri.width/2),Math.round(ri.top+ri.height/2)); return JSON.stringify({top:Math.round(rb.top), h:Math.round(rb.height), val:i.value, hit:h?(h.id||h.tagName):null, vh:innerHeight});})()");
  const o = JSON.parse(r || "{}");
  return {ok: o.top >= 0 && o.top < 400 && o.val === "5" && o.hit === "w_rooms", detail: r};
});
check("form_rooms_range", "60 rooms is refused with the range in the message", async s => {
  await s.nav(); await s.sleep(6000);
  await s.E("(function(){try{document.getElementById('startsc')&&document.getElementById('startsc').remove()}catch(e){};1})()");
  await s.E("(async function(){try{await __lz('engine')}catch(e){}; try{openWizard()}catch(e){}; return 1})()");
  await s.sleep(2200);
  await s.E("(function(){try{var i=document.getElementById('w_rooms'); i.value='60'; i.dispatchEvent(new Event('change',{bubbles:true})); return 1}catch(e){return 0}})()");
  await s.sleep(700);
  /* this one checks the message and the range in it; that the box is also scrolled into view when he presses generate is
     the next thing to wire here, it needs the real press path and the panel closing behind it. */
  const r = await s.E("(function(){try{var e=document.getElementById('w_err'); return JSON.stringify({err:(e?e.textContent:'').slice(0,90)});}catch(e){return 'ERR '+e.message}})()");
  const o = JSON.parse(r || "{}");
  return {ok: /\(1 - 12\)/.test(o.err || ""), detail: r};
});

check("tabs_dirty", "the unsaved mark appears only after a real edit, never on a freshly opened tab", async s => {
  await s.nav("?demo=1"); await s.sleep(8000);
  const strip = "JSON.stringify([...document.querySelectorAll('#tabstrip [data-tab]')].map(function(b){return b.textContent.replace(/\\s+/g,' ').trim();}))";
  const one = await s.E("(function(){try{return " + strip + ";}catch(e){return 'ERR'}})()");
  await s.E("(function(){try{fname='second.osa'; TABSET.beforeOpen('second.osa'); TABSET.capture(); TABSET.render(); return 1}catch(e){return 0}})()");
  await s.sleep(500);
  const two = await s.E("(function(){try{return " + strip + ";}catch(e){return 'ERR'}})()");
  await s.E("(function(){try{act(function(){doc.pline([[0,0],[5,0],[5,3],[0,3]],true)}); autosave(); TABSET.capture(); TABSET.render(); return 1}catch(e){return 0}})()");
  await s.sleep(600);
  const after = await s.E("(function(){try{return " + strip + ";}catch(e){return 'ERR'}})()");
  const o1 = JSON.parse(one||"[]"), o2 = JSON.parse(two||"[]"), o3 = JSON.parse(after||"[]");
  const cleanAfterOpen = o2.length === 2 && o2.every(t => t.indexOf("\u2022") < 0);
  const markedAfterEdit = o3.some(t => t.indexOf("\u2022") >= 0);
  return {ok: o1.length === 1 && o1[0].indexOf("\u2022") < 0 && cleanAfterOpen && markedAfterEdit, detail: one + " -> " + two + " -> " + after};
});
/* 0.31.584: the tool section is named «الأكثر استخدامًا», and «رجوع خطوة» puts the order back one move at a time.
   The rail sits behind its idle fade in a headless page, so the check drives the same pointer handlers a finger does. */
check("rail_named_undo", "the tool bar carries the section name and a step back that restores the previous order", async s => {
  await s.nav("?demo=1"); await s.sleep(8000);
  const bar = await s.E("(function(){try{railBegin(); var b=document.getElementById('railbar'); if(!b) return 'NOBAR'; return JSON.stringify({txt:(b.textContent||'').replace(/\\s+/g,' ').trim(), ids:[...b.children].map(function(x){return x.id||x.tagName;})});}catch(e){return 'ERR '+e.message}})()");
  const o0 = await s.E("(function(){try{return JSON.stringify(railOrderNow())}catch(e){return '[]'}})()");
  const geo = await s.E("(function(){var b=document.querySelectorAll('#dklist .dk')[0];var r=b.getBoundingClientRect();return JSON.stringify([Math.round(r.left+r.width/2),Math.round(r.top+r.height/2),Math.round(r.height)]);})()");
  let o1 = o0, o2 = o0;
  try {
    const [fx, fy, fh] = JSON.parse(geo);
    const ev = (type, x, y, btns) => `(function(){var b=document.querySelectorAll('#dklist .dk')[0];b.dispatchEvent(new PointerEvent('${type}',{bubbles:true,cancelable:true,pointerId:7,pointerType:'touch',clientX:${x},clientY:${y},isPrimary:true,buttons:${btns}}));})()`;
    await s.E(ev("pointerdown", fx, fy, 1)); await s.sleep(150);
    for (let i = 1; i <= 10; i++) { await s.E(ev("pointermove", fx, Math.round(fy + i * fh * 1.3), 1)); await s.sleep(40); }
    await s.E(ev("pointerup", fx, Math.round(fy + 10 * fh * 1.3), 0)); await s.sleep(700);
    o1 = await s.E("(function(){try{return JSON.stringify(railOrderNow())}catch(e){return '[]'}})()");
    await s.E("(function(){var b=document.getElementById('railundo'); if(b) b.click();})()"); await s.sleep(700);
    o2 = await s.E("(function(){try{return JSON.stringify(railOrderNow())}catch(e){return '[]'}})()");
  } catch (e) { }
  const named = /الأكثر استخدام/.test(bar || "") && /railundo/.test(bar || "");
  const moved = o1 !== o0, restored = o2 === o0;
  return {ok: named && moved && restored, detail: "bar=" + bar + " | " + o0 + " -> " + o1 + " -> " + o2};
});
/* ---- a real DXF, end to end (main, 21/12): the drawing must be painted after opening, and the save gate must read
   its own output back and match it, refusing a file that lost or gained an element. The DXF is the one that showed
   the thumbnail fault, so it is the file these two checks keep. ---- */
const RDXF = "/downloads/test-plan-2aee081e.dxf";
async function openReal(s, name) {
  await s.nav();
  const b64 = fs.readFileSync(RDXF).toString("base64");
  const r = await s.E(`(function(){try{var bin=atob(${JSON.stringify("")} + ${JSON.stringify(b64)}),u=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);openPicked(new File([u],${JSON.stringify(name)}));return 'ok';}catch(e){return 'ERR '+e.message}})()`);
  await s.sleep(6000);
  return r;
}
check("dxf_open_ink", "opening a real DXF (430 entities) paints the drawing: canvas ink above zero, entities present", async s => {
  const open = await openReal(s, "test-plan.dxf");
  const r = await s.E("JSON.stringify({n:doc.ents.length,ink:(function(){try{var c=document.getElementById('cv'),d=c.getContext('2d').getImageData(0,0,c.width,c.height).data,n=0;for(var i=0;i<d.length;i+=64){if(d[i]+d[i+1]+d[i+2]>120){n++;if(n>20)return n;}}return n;}catch(e){return -1;}})()})");
  const o = JSON.parse(r || "{}");
  return {ok: open === "ok" && o.n === 430 && o.ink > 0, detail: open + " " + r};
});
check("save_gate", "the save gate reads its own DXF back: the 430 entities match, a missing one is refused", async s => {
  const open = await openReal(s, "test-plan.dxf");
  const r = await s.E("(function(){try{var t=CAD.saveVerified(SD()),a=doc.ents.slice(),b=a.map(function(e){return JSON.parse(JSON.stringify(e))});b.pop();var g=CAD.compareDocs(a,b),n=CAD.compareDocs(a,a.map(function(e){return JSON.parse(JSON.stringify(e))}));return JSON.stringify({len:t.length,pass:n.ok,refused:!g.ok,miss:g.missing.length});}catch(e){return 'BLOCKED '+String(e.message).slice(0,120);}})()");
  const o = JSON.parse(r || "{}");
  return {ok: open === "ok" && o.len > 1000 && o.pass === true && o.refused === true && o.miss === 1, detail: r};
});
check("app_save_gate", "a drawing made inside the app saves through the gate: the handle the reader adds is not a loss", async s => {
  await s.nav();
  const r = await s.E("(function(){try{var a=doc.add({t:'LINE',layer:'0',a:[0,0],b:[100,50]});var b2=doc.add({t:'CIRCLE',layer:'0',c:[50,50],r:20});var t=CAD.saveVerified(SD());return JSON.stringify({ok:true,len:t.length,n:doc.ents.length});}catch(e){return JSON.stringify({ok:false,err:String(e.message).slice(0,140)});}})()");
  const o = JSON.parse(r || "{}");
  return {ok: o.ok === true && o.len > 500 && o.n >= 2, detail: r};
});
/* save -> open -> save -> open, on the two real files and on the villa project. A handle is renumbered on every write,
   so a comparison that leans on it fails on the second cycle even when nothing was lost. */
check("save_cycles", "save, open, save, open on the villa project and test-plan.dxf: same count, same types, zero delta", async s => {
  if (!global.window) global.window = {};
  const CC = require(path.join(__dirname, "cadcore.js")), fs2 = require("fs");
  const leaves = (v, out) => { if (Array.isArray(v)) { v.forEach(x => leaves(x, out)); return out; }
    if (v && typeof v === "object") { Object.keys(v).forEach(k => { if (k === "id" || k === "handle") return; leaves(v[k], out); }); return out; }
    if (typeof v === "number") out.push(v); return out; };
  const maxd = (A, B) => { let m = 0; for (let i = 0; i < Math.min(A.length, B.length); i++) { const a = leaves(A[i], []), b = leaves(B[i], []); for (let j = 0; j < Math.min(a.length, b.length); j++) { const d = Math.abs(a[j] - b[j]); if (isFinite(d) && d > m) m = d; } } return m; };
  const out = [];
  const files = [["test-plan", "/downloads/test-plan-2aee081e.dxf", {}], ["villa1879", "/downloads/osacad-default-project/osacad-default-project.dxf", { allowLoss: true }], ["villa2739", "/downloads/villa-2739-osacad587-3380a925.dxf", { allowLoss: true }]];
  let ok = true;
  for (const [nm, p, opt] of files) {
    let d; try { d = CC.loadDXF(fs2.readFileSync(p, "utf8")); } catch (e) { out.push(nm + ": read failed"); ok = false; continue; }
    const n0 = d.ents.length, t0 = JSON.stringify(d.ents.reduce((m, e) => (m[e.t] = (m[e.t] || 0) + 1, m), {}));
    for (let c = 1; c <= 2; c++) {
      let t, b, rep; try { t = CC.toDXF(d, opt); b = CC.loadDXF(t); rep = CC.compareDocs(d.ents, b.ents); } catch (e) { out.push(nm + " cycle " + c + ": " + String(e.message).slice(0, 80)); ok = false; break; }
      const tc = JSON.stringify(b.ents.reduce((m, e) => (m[e.t] = (m[e.t] || 0) + 1, m), {}));
      if (!rep.ok || b.ents.length !== n0 || tc !== t0) { out.push(nm + " cycle " + c + ": miss " + rep.missing.length + " extra " + rep.extra.length + " n " + b.ents.length + "/" + n0); ok = false; break; }
      const md = maxd(d.ents, b.ents);
      if (!(md <= 1e-8)) { out.push(nm + " cycle " + c + ": delta " + md.toExponential(3)); ok = false; break; }
      out.push(nm + " c" + c + " n" + b.ents.length + " delta " + md.toExponential(3));
      d = b;
    }
  }
  return {ok: ok, detail: out.join(" | ")};
});
check("text_xy", "a TEXT carrying its point as x/y instead of p opens and saves at that point", async s => {
  if (!global.window) global.window = {};
  const CC = require(path.join(__dirname, "cadcore.js"));
  const doc = { ents: [{ t: "TEXT", layer: "0", id: 1, x: 120, y: 340, h: 2.5, s: "X" }], layers: { "0": {} }, cur: "0", nid: 2, raw: [], blocks: {} };
  let t, b;
  try { t = CC.toDXF(doc); b = CC.loadDXF(t); } catch (e) { return {ok: false, detail: "threw: " + String(e.message).slice(0, 120)}; }
  const e = b.ents[0] || {};
  const ok = b.ents.length === 1 && Array.isArray(e.p) && e.p[0] === 120 && e.p[1] === 340;
  return {ok: ok, detail: JSON.stringify(e)};
});
check("gate_synonyms", "the gate folds l/layer, x/y/p and a renumbered handle to one shape and still refuses a real change", async s => {
  if (!global.window) global.window = {};
  const CC = require(path.join(__dirname, "cadcore.js"));
  const A = [{t:"TEXT",l:"A-ANNO-NOTE",p:[0,0],h:2.5,s:"X"}, {t:"LINE",l:"S-GRID",a:[0,0],b:[1,1],handle:"1000"}];
  const B = [{t:"TEXT",layer:"A-ANNO-NOTE",p:[0,0],h:2.5,s:"X"}, {t:"LINE",layer:"S-GRID",a:[0,0],b:[1,1],handle:"1157"}];
  const same = CC.compareDocs(A, B);
  const moved = CC.compareDocs([{t:"LINE",layer:"0",a:[0,0],b:[1,1]}], [{t:"LINE",layer:"0",a:[0,0],b:[1,2]}]);
  const retext = CC.compareDocs([{t:"TEXT",layer:"0",p:[0,0],h:2.5,s:"X"}], [{t:"TEXT",layer:"0",p:[0,0],h:2.5,s:"Y"}]);
  const ok = same.ok === true && moved.ok === false && retext.ok === false;
  return {ok: ok, detail: "same=" + same.ok + " moved=" + moved.ok + " retext=" + retext.ok};
});
check("unit_convert", "a file declaring metres opens in millimetres: coordinates x1000, $INSUNITS 4, and the note says so", async s => {
  const src = fs.readFileSync("/downloads/test-plan-2aee081e.dxf", "utf8");
  const met = src.replace("$INSUNITS\n70\n4", "$INSUNITS\n70\n6");
  const mp = "/tmp/osa-reg-meters.dxf"; fs.writeFileSync(mp, met, "latin1");
  await s.nav();
  const b64 = fs.readFileSync(mp).toString("base64");
  const r = await s.E(`(function(){try{var bin=atob(${JSON.stringify("")} + ${JSON.stringify(b64)}),u=new Uint8Array(bin.length);for(var i=0;i<bin.length;i++)u[i]=bin.charCodeAt(i);openPicked(new File([u],"meters.dxf"));return "ok";}catch(e){return "ERR "+e.message}})()`);
  await s.sleep(6000);
  const o = JSON.parse(await s.E("JSON.stringify({ins:doc.insunits,x:(doc.ents[0]&&doc.ents[0].a)?doc.ents[0].a[0]:null,note:(document.getElementById('unitnote')||{}).textContent||''})") || "{}");
  const ok = r === "ok" && o.ins === 4 && Math.abs(o.x - 10679.748) < 0.01 && /1000/.test(o.note || "");
  return {ok: ok, detail: JSON.stringify(o)};
});
const ONLY = (process.argv[3] && process.argv[3] !== "-") ? process.argv[3].split(",") : null;
(async () => {
  let pass = 0, fail = 0; const fails = [];
  for (const c of (ONLY ? checks.filter(x => ONLY.indexOf(x.id) >= 0) : checks)) {
    let res;
    try { res = await session(sess => c.fn(sess), /^intro_/.test(c.id) ? {seen:false} : {}); } catch (e) { res = {ok:false, detail:"EXC " + (e && e.message)}; }
    if (res.ok) pass++; else { fail++; fails.push(c.id + ": " + res.detail); }
    console.log((res.ok ? "PASS " : "FAIL ") + c.id + " - " + c.what + (res.ok ? "" : "\n      " + res.detail));
  }
  console.log("REGRESSION pass=" + pass + " fail=" + fail);
  process.exit(fail ? 1 : 0);
})();

