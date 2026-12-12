// RC21: autosave stamp survives reload; non-edit commands do not mark a generated project as edited;
// the wizard opens pre-filled with the exact inputs of the default villa and reproduces it; changed inputs give a new project.
const { spawn } = require("child_process");
const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const PORT = 21066, PROF = "/tmp/prof_rc21__"+process.pid + Date.now(), URL = "file://" + __dirname + "/cad.html?demo=1";
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || "").slice(0, 200); return r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable");

 const seed = async (autosaveJsonStr, extra) => {
   let src = "window.__NOSIGN=1;window.AndroidBridge=window.AndroidBridge||{};window.confirm=()=>true;";
   if (autosaveJsonStr != null) src += "localStorage.setItem('bldgen_cad'," + JSON.stringify(autosaveJsonStr) + ");"; else src += "localStorage.removeItem('bldgen_cad');";
   if (extra) src += extra;
   await send("Page.addScriptToEvaluateOnNewDocument", { source: src });
 };
 const go = async q => { await send("Page.navigate", { url: URL + (q || "") }); };
 const settle = async () => { let last = -2; for (let i = 0; i < 30; i++) { const v = await E("doc.ents.length + ':' + SHEETS.length"); if (v === last) return v; last = v; await sleep(400); } return last; };
 const waitLS = async (expr, tries) => { for (let i = 0; i < (tries || 12); i++) { const v = await E(expr); if (v) return v; await sleep(500) } return null };
 const getLS = async () => JSON.parse((await E("autosaveNow();localStorage.getItem('bldgen_cad')")) || "{}");

 // baseline stamped villa autosave
 await seed(null, "localStorage.removeItem('osacad_demo_done');localStorage.removeItem('osacad_wiz');");
 await go(); await settle();
 const stamped = await waitLS("(()=>{const s=localStorage.getItem('bldgen_cad');if(!s)return null;const a=JSON.parse(s);return (a.g&&a.v!=null)?s:null})()", 20);
 ok("baseline: stamped villa default present", !!stamped && (await E("doc.ents.length")) === 2595);
 const A = JSON.parse(stamped || "{}"); A.sh = [{ title: "SEEDMARK", size: "A3", scale: 50, rows: [] }];
 const TAG = await E("GEN_TAG");

 // 1. reload restores gen/genV/_v from the autosave
 await seed(JSON.stringify(A), "localStorage.setItem('osacad_demo_done','1');");
 await go(); await settle();
 ok("reload restores doc.gen", (await E("doc.gen")) === TAG);
 ok("reload restores doc.genV and doc._v from the autosave", (await E("doc.genV")) === A.gv && (await E("doc._v")) === A.v);
 const L1 = await getLS();
 ok("the next autosave still carries g/gv/v unchanged", L1.g === TAG && L1.gv === A.gv && L1.v === A.v);

 // 2. a non-edit command must not bump _v; a real edit must
 const v0 = await E("doc._v");
 await E("act(()=>1);1");
 ok("non-edit act() does not bump _v", (await E("doc._v")) === v0);
 await E("act(()=>{ doc.push(); doc.ents.splice(0,1); });1");
 ok("a real edit bumps _v (project counts as edited)", (await E("doc._v")) !== v0 && (await E("doc._v")) !== (await E("doc.genV")));
 await seed(JSON.stringify(A), "localStorage.setItem('osacad_demo_done','1');");
 await go(); await settle();
 const lay0 = await E("Object.keys(doc.layers)[0]");
 await E("act(()=>{ const k=Object.keys(doc.layers)[0]; doc.layers[k].c = (doc.layers[k].c===3?4:3); });1");
 ok("layer change without push is seen as an edit (_v differs from genV)", (await E("doc._v")) !== (await E("doc.genV")));

 // 3. end to end: old tag + only non-edit commands since generation -> replaced; after a real edit -> kept
 await seed(JSON.stringify(A), "localStorage.setItem('osacad_demo_done','1');");
 await go(); await settle();
 await E("act(()=>1);1");
 const Lo = await getLS(); Lo.g = "villaOLD:0";
 await seed(JSON.stringify(Lo), "localStorage.setItem('osacad_demo_done','1');");
 await go(); await settle();
 ok("old tag + only non-edit commands: replaced by the current default", (await E("SHEETS.some(s=>s.title==='SEEDMARK')")) === false && (await E("doc.ents.length")) === 2595 && (await E("doc.gen")) === TAG);
 await seed(JSON.stringify(A), "localStorage.setItem('osacad_demo_done','1');");
 await go(); await settle();
 await E("act(()=>{ doc.push(); doc.ents.splice(0,1); });1");
 const Le = await getLS(); Le.g = "villaOLD:0";
 await seed(JSON.stringify(Le), "localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_defnudge','x');");
 await go(); await settle();
 ok("old tag + a real edit: kept (user edit not discarded)", (await E("SHEETS.some(s=>s.title==='SEEDMARK')")) === true && (await E("doc.ents.length")) === 2594);

 // 4. wizard opens pre-filled with the inputs of the default villa
 await seed(null, "localStorage.setItem('osacad_demo_done','1');localStorage.removeItem('osacad_wiz');");
 await go(); await settle();
 await E("openWizard();1");
 const val = id => E("(()=>{const e=document.getElementById('" + id + "');return e?e.value:null})()");
 ok("wizard pre-filled: country Egypt, area 168, aspect 1.1667, floors 2", (await val("w_country")) === "Egypt" && (await val("w_area")) === "168" && (await val("w_aspect")) === "1.1667" && (await val("w_floors")) === "2");
 ok("wizard pre-filled: per-floor heights 3.2 and 3.2, parapet 0.6", (await val("w_hmode")) === "m" && (await val("w_h0")) === "3.2" && (await val("w_h1")) === "3.2" && (await val("w_parapet")) === "0.6");
 ok("wizard says these values give the default villa", (await E("document.getElementById('w_vnote').textContent")) === (await E("t('w_vYes')")));
 // generate from the visible inputs -> identical to the default villa
 await E("designProject(true);1"); const hVilla = await E("fnv(JSON.stringify(doc.ents)) + ':' + doc.ents.length + ':' + SHEETS.length");
 await E("clearNew();1"); await E("openWizard();1");
 await E("document.getElementById('w_gen').click();1"); await settle();
 const hWiz = await E("fnv(JSON.stringify(doc.ents)) + ':' + doc.ents.length + ':' + SHEETS.length");
 ok("generate with the pre-filled values reproduces the default villa exactly (" + hWiz + ")", hWiz === hVilla && (await E("doc.ents.length")) === 2595);

 // 5. changed inputs -> a new, valid generator project; note changes; reset restores
 const setv = (id, v) => E("(()=>{const e=document.getElementById('" + id + "');e.value='" + v + "';e.dispatchEvent(new Event('change',{bubbles:true}))})()");
 await E("openWizard();1");
 await setv("w_area", "240");
 ok("changing a value switches the note to the generator wording", (await E("document.getElementById('w_vnote').textContent")) === (await E("t('w_vNo')")));
 await E("document.getElementById('w_gen').click();1"); await settle();
 const nE = await E("doc.ents.length"), nS = await E("SHEETS.length");
 ok("changed area gives a different valid project (" + nE + " ents, " + nS + " sheets)", nE > 0 && nE !== 2595 && nS > 0 && (await E("doc.gen")) === TAG);
 const bb = await E("(()=>{const a=SHEETS.length;return document.getElementById('w_err')?document.getElementById('w_err').textContent:''})()");
 ok("no error text after the changed generate", !bb || bb === "" || bb === null);
 await E("openWizard();1");
 await E("document.getElementById('w_vreset').click();1");
 ok("reset button restores the default villa values", (await val("w_area")) === "168" && (await val("w_floors")) === "2" && (await val("w_h1")) === "3.2" && (await E("document.getElementById('w_vnote').textContent")) === (await E("t('w_vYes')")));
 // floors 3 shows a third height field and still generates
 await setv("w_floors", "3");
 ok("floors=3 adds a third height field", (await val("w_h2")) !== null);
 await E("document.getElementById('w_gen').click();1"); await settle();
 ok("3-floor project generates", (await E("doc.ents.length")) > 0 && (await E("doc.ents.length")) !== 2595);

 // 6. three languages carry the new strings
 const lang3 = await E("['ar','en','fr'].every(l=>['w_vYes','w_vNo','w_vReset'].every(k=>typeof I18N[l][k]==='string'&&I18N[l][k].length>5))");
 ok("w_vYes/w_vNo/w_vReset exist in ar/en/fr", lang3 === true);

 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
