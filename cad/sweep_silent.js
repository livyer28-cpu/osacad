#!/usr/bin/env node
/* sweep_silent.js - no command may do nothing in silence.
 *
 * Walks the union of every command list the app exposes and calls each command through the door a person uses:
 *   typed  - the command bar (runCmd): every name in ALLT, every ALIAS short form, every KEYS name, ERASE
 *   menu   - the menu/ribbon lists (GROUPS, DROP, RIBBON_EXTRA, the dock leaves): tapTool / uiAct, as dockRun does
 *   bar    - every button of the daily bar (#qbar), clicked
 * and calls each one twice:
 *   (a) with nothing selected          -> must answer with a sentence (or visibly open something);
 *                                         a command that works on a selection must say «select first», stay out of its
 *                                         tool, and leave the drawing and the undo stack untouched
 *   (b) with the nonsense word xyzzy   -> one entity selected, command started, "xyzzy" typed and run;
 *                                         must answer with a sentence and change nothing
 * It prints a table, the number of commands covered, and exits 1 if any command is silent, throws with nothing on screen,
 * or breaks the rules above. Exit 0 only when every cell is filled.
 *
 * Usage (from cad/, after `bash build.sh` has produced cad.html):
 *   node sweep_silent.js                       full sweep
 *   node sweep_silent.js --only MOVE,COPY      a few commands (names or ids, case-insensitive)
 *   node sweep_silent.js --json out.json       also write every row, with the full sentences
 *   node sweep_silent.js --html other.html     sweep another build
 *   node sweep_silent.js --selftest            prove the sweep can fail: mutates a COPY of the page so the guard
 *                                              refuses in silence, runs the sweep on it, and passes only if that fails
 * Chrome: CHROME=/path/to/chrome (default: google-chrome). Needs Node 22+ (global WebSocket and fetch).
 * The page is opened as a file; the sweep never writes to it. */
"use strict";
const { spawn } = require("child_process"), fs = require("fs"), path = require("path"), os = require("os");
const argv = process.argv.slice(2);
const flag = n => argv.indexOf(n) >= 0, val = n => { const i = argv.indexOf(n); return i >= 0 ? argv[i + 1] : null; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const CHROME = process.env.CHROME || "google-chrome";

/* the rules come from the app's own command table (CMDS in index.src.html): sel = entities needed, key = its own shortfall
   sentence, num = the typed value is a number. A command that is in the table is held to its row; the rest must only answer. */

const PAGE_HOOKS = `(()=>{window.__resp=[];window.__errs=[];
 const oc=HTMLElement.prototype.click;HTMLElement.prototype.click=function(){try{if(this.tagName==='INPUT'&&this.type==='file')__resp.push('FILE');else if(this.tagName==='A'&&this.hasAttribute('download'))__resp.push('DOWNLOAD');}catch(e){}return oc.apply(this,arguments)};
 window.open=function(){__resp.push('WINDOW');return null};
 addEventListener('error',e=>__errs.push(String(e.message)));addEventListener('unhandledrejection',e=>__errs.push(String(e.reason&&e.reason.message||e.reason)));})()`;

const OVERLAYS = `(()=>{const o=[];const seen=e=>{const cs=getComputedStyle(e);return cs.display!=='none'&&cs.visibility!=='hidden'&&e.offsetWidth>120&&e.offsetHeight>80&&(cs.position==='fixed'||cs.position==='absolute')};
 for(const a of document.body.children){if(seen(a))o.push(a.id||a.tagName+'.'+a.className);for(const b of a.children){if(seen(b))o.push(b.id||b.tagName+'.'+b.className)}}return o})()`;
const SHOWN = `(()=>{const q=id=>document.getElementById(id);const m=q('msg'),st=q('cmdstrip'),tt=q('cmdstrip_t');
 const mv=m&&!m.classList.contains('gone')?m.textContent.trim():'';const sv=st&&st.classList.contains('on')&&tt?tt.textContent.trim():'';
 return {sentence:mv||sv,where:mv?'msg':sv?'strip':'',view:JSON.stringify(view),tool:tool,ents:doc.ents.length,undo:doc.undoS.length,sel:sel.size,resp:__resp.slice(),errs:__errs.slice(),ov:${OVERLAYS}}})()`;
const RESET = `(()=>{['wiz','bootov','trialnote','trialov','ksov','progov'].forEach(i=>{const e=document.getElementById(i);if(e)e.remove()});try{closePop()}catch(e){}sel.clear();pts=[];try{setTool('SELECT')}catch(e){}document.getElementById('cmd').value='';
 const m=document.getElementById('msg');m.textContent='';m.classList.remove('gone');_lastSay='';_cmdStep='';__resp.length=0;__errs.length=0;try{cmdStripSync()}catch(e){}})()`;
const SEED = `(()=>{if(doc.ents.length<3){doc.line([0,0],[10,0]);doc.line([0,5],[10,5]);doc.line([0,10],[10,10]);}sel.clear();return doc.ents.map(e=>e.id)})()`;

async function launch(html) {
  const port = 9400 + Math.floor(Math.random() * 400), prof = fs.mkdtempSync(path.join(os.tmpdir(), "sweep_"));
  const ch = spawn(CHROME, ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + port, "--user-data-dir=" + prof, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 120 && !ws; i++) { try { const t = await (await fetch("http://127.0.0.1:" + port + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); } catch (e) { await sleep(250); } }
  if (!ws) throw new Error("could not start " + CHROME + " (set CHROME=/path/to/chrome)");
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {}, S = { dialog: null };
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } else if (d.method === "Page.javascriptDialogOpening") { S.dialog = d.params.message || "dialog"; send("Page.handleJavaScriptDialog", { accept: false }); } };
  const send = (m, p) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p || {} })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) throw new Error(((r.exceptionDetails.exception || {}).description || r.exceptionDetails.text || "exception").split("\n")[0]); return r.result.value; };
  await send("Page.enable"); await send("Page.addScriptToEvaluateOnNewDocument", { source: PAGE_HOOKS });
  const load = async () => { await send("Page.navigate", { url: "file://" + path.resolve(html) }); for (let i = 0; i < 100; i++) { try { if (await E("typeof runCmd2==='function'&&typeof doc==='object'&&!!document.getElementById('cmd')")) break; } catch (e) { } await sleep(150); } await sleep(500); };
  return { E, load, S, close: () => { try { ws.close(); } catch (e) { } ch.kill(); try { fs.rmSync(prof, { recursive: true, force: true }); } catch (e) { } } };
}

/* the union of every list the app exposes, read from the running page */
async function universe(E) {
  return JSON.parse(await E(`JSON.stringify((()=>{const u=[],seen=new Set();const add=(route,id,of)=>{const k=route+':'+id;if(seen.has(k))return;seen.add(k);u.push({route,id,of:of||id})};
    ALLT.forEach(n=>add('typed',n)); Object.keys(ALIAS).forEach(a=>add('typed',a,ALIAS[a])); Object.keys(KEYS).forEach(k=>add('typed',k.toUpperCase())); add('typed','ERASE');
    const leaves=new Set();Object.values(GROUPS).forEach(a=>a.forEach(x=>leaves.add(x)));DOCK_BASE.forEach(d=>d[2].forEach(x=>leaves.add(x)));
    Object.values(DROP).forEach(a=>a.forEach(x=>leaves.add(x)));Object.values(RIBBON_EXTRA).forEach(a=>a.forEach(x=>leaves.add(x)));
    leaves.forEach(x=>add('menu',x));
    document.querySelectorAll('#qbar button[data-tool]').forEach(b=>add('bar',b.dataset.tool));
    return {u,allt:ALLT.length,selFirst:t('selFirst'),num:t('valNum','xyzzy'),cmds:Object.fromEntries(Object.entries(CMDS).map(([k,c])=>[k,{sel:c.sel||0,key:c.key||'',num:!!c.num}]))}})())`));
}

const callFor = (c) => c.route === "typed" ? `(()=>{const i=document.getElementById('cmd');i.value=${JSON.stringify(c.id)};runCmd()})()`
  : c.route === "bar" ? `(()=>{const b=document.querySelector('#qbar button[data-tool=${JSON.stringify(c.id)}]');b.click()})()`
  : `(()=>{const id=${JSON.stringify(c.id)};if(id==='zin'||id==='zout'){dockRun(id);return}if(isCanvasTool(id))tapTool(id);else uiAct(id,0)})()`;

let CHUNK = null; /* set by --chunk i/n in the entry point; sweep() reads it */
const tr = s => String(s || "").replace(/\s+/g, " ").trim();
function cell(x) { if (x.sentence) return x.sentence; if (x.kind) return x.kind; return ""; }

async function sweep(html, only, say) {
  const P = await launch(html); const E = P.E; const rows = [];
  try {
    await P.load(); const U = await universe(E); let list = U.u;
    if (only) list = list.filter(c => only.has(c.id.toUpperCase()) || only.has(c.of.toUpperCase()));
    if (CHUNK) list = list.filter((c, i) => i % CHUNK[1] === CHUNK[0] - 1);
    let dirty = false;
    const fresh = async () => { if (dirty) { await P.load(); dirty = false; } await E(RESET); await E(SEED); };
    const run = async (c, mode) => {
      await fresh();
      const sel1 = mode === "b";
      if (sel1) await E("(()=>{sel.clear();sel.add(doc.ents[0].id)})()");
      let base = await E(SHOWN); const t0 = { ents: base.ents, undo: base.undo, tool: base.tool };
      P.S.dialog = null; let thrown = "";
      try { await E(callFor(c)); } catch (e) { thrown = e.message; }
      await sleep(180);
      if (mode === "b") {
        /* the command is started (or its panel is open); now give it the nonsense word and look at what that alone did */
        await E("(()=>{const m=document.getElementById('msg');m.textContent='';m.classList.remove('gone');_lastSay='';__resp.length=0;__errs.length=0;})()");
        P.S.dialog = null; base = await E(SHOWN); t0.ents = base.ents; t0.undo = base.undo; t0.tool = base.tool; base.ov = base.ov;
        try { await E("(()=>{const i=document.getElementById('cmd');i.value='xyzzy';runCmd()})()"); } catch (e) { thrown = thrown || e.message; }
        await sleep(180);
      }
      const a = await E(SHOWN);
      const newOv = a.ov.filter(x => !base.ov.includes(x));
      const out = { sentence: tr(a.sentence), where: a.where, dEnts: a.ents - t0.ents, dUndo: a.undo - t0.undo, toolBefore: t0.tool, toolAfter: a.tool, errs: a.errs.concat(thrown ? [thrown] : []), kind: "" };
      if (!out.sentence) { if (P.S.dialog) out.sentence = tr(P.S.dialog); else if (a.resp.length) out.kind = a.resp[0]; else if (a.view !== base.view) out.kind = "VIEW"; else if (newOv.length) out.kind = "PANEL(" + newOv[0].slice(0, 14) + ")"; }
      if (out.dEnts || out.dUndo || a.ov.length !== base.ov.length || a.errs.length || thrown || a.sel !== base.sel) dirty = true;
      return out;
    };
    let n = 0;
    for (const c of list) {
      const a = await run(c, "a"), b = await run(c, "b"), name = c.of.toUpperCase(), why = [], note = [];
      if (!cell(a)) why.push("(a) silent"); if (!cell(b)) why.push("(b) silent");
      if (a.errs.length && !a.sentence) why.push("(a) threw: " + tr(a.errs[0]).slice(0, 50));
      if (b.errs.length && !b.sentence) why.push("(b) threw: " + tr(b.errs[0]).slice(0, 50));
      if (b.dEnts || b.dUndo) why.push("(b) changed the drawing");
      const row = U.cmds[name] || {};
      if (row.sel) {
        if (a.dEnts || a.dUndo) why.push("(a) changed the drawing or undo");
        if (a.toolAfter !== a.toolBefore) why.push("(a) started the tool");
        /* 0.31.525 (main, 20/12: "the instrument is lying"). This compared the app's sentence with one hardcoded string and
           called every other wording a failure - MOVE and COPY answer «تحريك — حدد عناصر أولاً (تحديد)», which is the right
           answer in the app's own words, and the sweep reported six failures that were all correct behaviour. A sentence
           that differs is now printed as a note for a person to read; a command fails here only when it enters its tool,
           touches the drawing or says nothing at all. */
        if (!row.key && a.sentence && a.sentence !== U.selFirst) note.push("(a) said: " + a.sentence);
        if (row.key && !a.sentence) why.push("(a) no sentence");
        if (a.where && a.where !== "msg") why.push("(a) sentence not in the message line");
      }
      if (row.num && b.sentence && b.sentence.indexOf(U.num) < 0) note.push("(b) said: " + b.sentence); /* the same rule: report what it said, do not judge the wording */
      rows.push({ route: c.route, id: c.id, name, a, b, ok: !why.length, why, note });
      if (say && !(++n % 20)) process.stderr.write("  ..." + n + "/" + list.length + "\n");
    }
    return { rows, allt: U.allt };
  } finally { P.close(); }
}

function report(res, only) {
  const W = (s, n) => { s = String(s); return s.length > n ? s.slice(0, n - 1) + "…" : s + " ".repeat(n - s.length); };
  const line = "-".repeat(118);
  console.log(W("route", 6) + W("command", 13) + W("(a) nothing selected", 40) + W("(b) xyzzy", 40) + "verdict"); console.log(line);
  let noted = 0;
  for (const r of res.rows) { if (r.note && r.note.length) noted++; console.log(W(r.route, 6) + W(r.id, 13) + W(cell(r.a) || "<<SILENT>>", 40) + W(cell(r.b) || "<<SILENT>>", 40) + (r.ok ? "ok" : "FAIL " + r.why.join("; ")) + (r.note && r.note.length ? "   [note] " + r.note.join(" | ") : "")); }
  console.log(line);
  if (typeof noted === "number") console.log("rows with a note (sentence read, not judged): " + noted);
  const names = new Set(res.rows.map(r => r.name)), bad = res.rows.filter(r => !r.ok);
  const empty = res.rows.filter(r => !cell(r.a) || !cell(r.b)).length;
  console.log("commands covered: " + names.size + " distinct (" + res.rows.length + " door/command pairs); entries in ALLT: " + res.allt);
  if (!only && names.size < res.allt) { console.log("FAIL: fewer commands covered than ALLT has"); return 1; }
  console.log("empty cells: " + empty + "   failures: " + bad.length);
  return bad.length || empty ? 1 : 0;
}

(async () => {
  const html = val("--html") || path.join(__dirname, "cad.html");
  if (!fs.existsSync(html)) { console.error("no " + html + ": run `bash build.sh` in cad/ first, or pass --html"); process.exit(2); }
  const only = val("--only") ? new Set(val("--only").split(",").map(s => s.trim().toUpperCase())) : null;
  /* --chunk i/n : run every nth entry of the universe (the full sweep outlasts one command window; n chunks cover it exactly) */
  const chunk = val("--chunk") ? val("--chunk").split("/").map(Number) : null; CHUNK = chunk;
  if (flag("--selftest")) {
    /* mutate a COPY so that the guard refuses in silence; the sweep must then exit non-zero */
    const src = fs.readFileSync(html, "utf8"), key = "function sayRefuse(m) {";
    if (src.indexOf(key) < 0) { console.error("selftest: marker not found in " + html); process.exit(2); }
    const tmp = path.join(os.tmpdir(), "sweep_mutant_" + process.pid + ".html"); fs.writeFileSync(tmp, src.replace(key, key + " return; "));
    const good = await sweep(html, new Set(["MOVE"]), false), goodCode = report(good, true);
    console.log("\n=== same sweep on a page whose select-first sentence is silenced on purpose ===");
    const bad = await sweep(tmp, new Set(["MOVE"]), false), badCode = report(bad, true); fs.rmSync(tmp, { force: true });
    console.log("\nselftest: real page exit " + goodCode + " (want 0), silenced page exit " + badCode + " (want non-zero)");
    process.exit(goodCode === 0 && badCode !== 0 ? 0 : 1);
  }
  const res = await sweep(html, only, true);
  if (val("--json")) fs.writeFileSync(val("--json"), JSON.stringify(res.rows, null, 1));
  process.exit(report(res, !!only || !!chunk));
})().catch(e => { console.error("sweep error: " + (e && e.stack || e)); process.exit(2); });
