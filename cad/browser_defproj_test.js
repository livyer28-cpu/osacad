// Stale generated-default handling: outdated untouched generated projects are replaced by the
// current villa default on boot; edited or user projects are kept; legacy pre-RC20 autosaves are
// replaced only on an exact entity fingerprint; a one-time notice + Files > Default project tile
// cover everything else.
const { spawn } = require("child_process");
const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const PORT = 21011, PROF = "/tmp/prof_defproj__"+process.pid + Date.now(), URL = "file://" + __dirname + "/cad.html?demo=1";
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || "").slice(0, 200); return r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable");

 // Seed localStorage (last seed script wins) and simulate the phone (AndroidBridge present) so the
 // default project can load without ?demo=1, exactly like on the device.
 const seed = async (autosaveJsonStr, extra) => {
   let src = "window.__NOSIGN=1;window.AndroidBridge=window.AndroidBridge||{};window.confirm=()=>true;";
   if (autosaveJsonStr != null) src += "localStorage.setItem('bldgen_cad'," + JSON.stringify(autosaveJsonStr) + ");";
   else src += "localStorage.removeItem('bldgen_cad');";
   if (extra) src += extra;
   await send("Page.addScriptToEvaluateOnNewDocument", { source: src });
 };
 const go = async (query) => { await send("Page.navigate", { url: URL + (query || "") }); };
 // wait until entity count is stable across two samples (default generation is async)
 const settle = async () => {
   let last = -2;
   for (let i = 0; i < 30; i++) {
     const v = await E("doc.ents.length + ':' + SHEETS.length");
     if (v === last) return v;
     last = v; await sleep(400);
   }
   return last;
 };
 const waitLS = async (expr, tries) => { for (let i = 0; i < (tries || 12); i++) { const v = await E(expr); if (v) return v; await sleep(500) } return null };

 // -- baseline: generate the current villa default once, capture its stamped autosave
 await seed(null, "localStorage.removeItem('osacad_demo_done');");
 await go();
 const base = await settle();
 ok("baseline villa default loads (" + base + ")", (await E("doc.ents.length")) === 2595 && (await E("SHEETS.filter(s=>/PLACEHOLDER/.test(s.title)).length")) === 0);
 const stamped = await waitLS("(()=>{const s=localStorage.getItem('bldgen_cad');if(!s)return null;const a=JSON.parse(s);return (a.g&&a.v!=null)?s:null})()", 20);
 ok("generated project is stamped in the autosave (g/gv/v present)", !!stamped);
 const A = JSON.parse(stamped || "{}");
 ok("stamp carries the current tag", A.g === (await E("GEN_TAG")) && A.gv === A.v);
 // distinguishable marker: one fake sheet; ents stay the villa set
 A.sh = [{ title: "SEEDMARK", size: "A3", scale: 50, rows: [] }];

 // -- case 1: marked, old tag, untouched (v===gv) -> replaced by current default
 const old1 = JSON.stringify({ ...A, g: "villaOLD:0" });
 await seed(old1, "localStorage.setItem('osacad_demo_done','1');");
 await go();
 await settle();
 ok("marked old + untouched: replaced by current default (2595 ents, 13 sheets)", (await E("doc.ents.length")) === 2595 && (await E("SHEETS.length")) === 13 && (await E("SHEETS.some(s=>s.title==='SEEDMARK')")) === false);
 ok("replaced project carries the new stamp", (await E("doc.gen")) === (await E("GEN_TAG")));

 // -- case 2: marked, old tag, modified (v!==gv) -> kept
 const old2 = JSON.stringify({ ...A, g: "villaOLD:0", v: (A.v || 1) + 5 });
 await seed(old2, "localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_defnudge','x');");
 await go();
 await settle();
 ok("marked old + modified: kept (SEEDMARK sheet survives)", (await E("SHEETS.some(s=>s.title==='SEEDMARK')")) === true && (await E("doc.ents.length")) === 2595);

 // -- case 3: marked current -> kept
 const cur = JSON.stringify({ ...A });
 await seed(cur, "localStorage.setItem('osacad_demo_done','1');");
 await go();
 await settle();
 ok("marked current version: kept", (await E("SHEETS.some(s=>s.title==='SEEDMARK')")) === true);

 // -- case 4: legacy (unstamped) exact old fingerprint -> replaced
 const fix = fs.readFileSync(__dirname + "/fixtures/autosave_r22_782.json", "utf8");
 await seed(fix, "localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_defnudge','x');");
 await go();
 await settle();
 ok("legacy exact fingerprint (782/a32bbdab): replaced by villa default", (await E("doc.ents.length")) === 2595 && (await E("SHEETS.length")) === 13);

 // -- case 5: legacy with sheets but unmatched fingerprint -> kept + one-time notice
 const fixO = JSON.parse(fix); fixO.e = fixO.e.slice(0, 781);
 await seed(JSON.stringify(fixO), "localStorage.setItem('osacad_demo_done','1');localStorage.removeItem('osacad_defnudge');");
 await go();
 await settle();
 ok("legacy unmatched (781 ents): kept as-is", (await E("doc.ents.length")) === 781 && (await E("SHEETS.length")) === 8);
 const nudge = await waitLS("localStorage.getItem('osacad_defnudge')", 8);
 ok("one-time notice flag set for unmatched legacy project", nudge === (await E("GEN_TAG")));

 // -- case 6: user drawing (legacy, no sheets) -> kept, no notice
 const user = JSON.stringify({ e: [{ t: "LINE", id: 1, layer: "0", x1: 0, y1: 0, x2: 10, y2: 0 }, { t: "LINE", id: 2, layer: "0", x1: 0, y1: 0, x2: 0, y2: 10 }], l: { "0": { n: "0", c: 7, w: -3, lt: "Continuous", v: 1 } }, sh: [], n: 3, c: "0", f: "mine.dxf", raw: [], b: {} });
 await seed(user, "localStorage.setItem('osacad_demo_done','1');localStorage.removeItem('osacad_defnudge');");
 await go();
 await settle();
 ok("user drawing without sheets: kept", (await E("doc.ents.length")) === 2 && (await E("fname")) === "mine.dxf");
 await sleep(1800);
 ok("no notice for a plain user drawing", (await E("localStorage.getItem('osacad_defnudge')")) === null);

 // -- case 7: Files > Default project tile loads the villa default on demand (trial-allowed)
 await E("showMenu('file');1");
 ok("defproj menu tile present with translated label", (await E("(()=>{const b=document.querySelector('[data-b=\"defproj\"]');return !!b && b.textContent.length>0})()")) === true);
 await E("uiAct('defproj');1");
 await settle();
 ok("defproj tile loads the villa default over an open drawing", (await E("doc.ents.length")) === 2595 && (await E("SHEETS.filter(s=>/PLACEHOLDER/.test(s.title)).length")) === 0);

 // -- case 8: starting an empty project clears the stamp (no surprise replacement later)
 await E("uiAct('clearnew');1");
 const cleared = await waitLS("(()=>{const s=localStorage.getItem('bldgen_cad');if(!s)return null;const a=JSON.parse(s);return (a.e&&a.e.length===0)?a:null})()", 10);
 ok("clearNew drops the generation stamp", cleared && !cleared.g);

 // -- isStaleGen unit edges
 ok("isStaleGen: unstamped empty/no-sheet docs never match", (await E("isStaleGen({e:[],l:{},sh:[]})")) === false && (await E("isStaleGen(null)")) === false);
 ok("isStaleGen: extra fingerprint list works", (await E("isStaleGen({e:[{t:'LINE',id:1,layer:'0',x1:0,y1:0,x2:1,y2:1}],l:{},sh:[{title:'s'}]}, [[1, fnv(JSON.stringify([{t:'LINE',id:1,layer:'0',x1:0,y1:0,x2:1,y2:1}]))]])")) === true);

 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
