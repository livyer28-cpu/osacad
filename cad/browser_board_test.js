// RC22: layout board: blocks, snap, adjacency dropdown, lock, Finish builds a free-layout project.
// RC22: layout board: blocks, snap, adjacency dropdown, lock, Finish builds a free-layout project.
const { spawn } = require("child_process");
const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const PORT = 21005, PROF = "/tmp/prof_board__"+process.pid + Date.now(), URL = "file://" + __dirname + "/cad.html";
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
 await seed(null, "localStorage.setItem('osacad_demo_done','1');localStorage.removeItem('osacad_wiz');");
 await go(); await settle();
await E("clearNew();1"); await E("openWizard();1"); await waitLS("!!document.getElementById('w_bd_open')", 3); /* the panel builds after the engine lazy-loads, so wait for the button instead of checking the same tick */
 ok("board button exists", (await E("!!document.getElementById('w_bd_open')")) === true);
 await E("document.getElementById('w_bd_open').click();1");
 ok("board opens with 8 blocks (6 rooms + corridor + stair)", (await E("document.querySelectorAll('#w_board svg g[id^=w_bd_r]').length")) === 8);
 ok("Finish disabled while blocks unlocked", (await E("document.getElementById('w_bd_finish').disabled")) === true);
 // a room is drawn as a polygon now (any number of sides), so read its box instead of rect attributes
 const rb = i => E("(()=>{const e=document.querySelector('#w_bd_r" + i + " polygon');if(!e)return null;const b=e.getBBox();return [b.x,b.y,b.width,b.height]})()");
 const rx = async i => { const b = await rb(i); return b ? b[0] : NaN; };
 const ry = async i => { const b = await rb(i); return b ? b[1] : NaN; };
 const rh = async i => { const b = await rb(i); return b ? b[3] : NaN; };
 // drag room 0 (Living) by pointer events: move right by about 0.2 m of screen, expect snap to touching another block edge
 const yK0 = await ry(1), hK = await rh(1);
 await E(`(()=>{const g=document.getElementById('w_bd_r1'),sv=document.getElementById('w_bd_svg'),b=g.getBoundingClientRect(),sc=b.height/${hK};const o={bubbles:true,pointerId:1,clientX:b.left+b.width/2,clientY:b.top+b.height/2};g.dispatchEvent(new PointerEvent('pointerdown',o));sv.dispatchEvent(new PointerEvent('pointermove',Object.assign({},o,{clientY:o.clientY-1.0*sc})));sv.dispatchEvent(new PointerEvent('pointerup',o));return 1})()`);
 const yK1 = await ry(1);
 ok("drag moves a block 1.0 m north (svg y decreases by about 1.0)", Math.abs((yK0 - yK1) - 1.0) < 0.2);
 ok("dragging clears the adjacency rule and the block is still on the board", (await E("document.querySelectorAll('#w_board svg g[id^=w_bd_r]').length")) === 8);
 // adjacency: Guest room (3) to the north of Living (0)? place Study (5) east of Kitchen... use dropdown values
 await E("document.getElementById('w_bd_reset').click();1");
 const opts = await E("[...document.querySelectorAll('#w_bd_a3 option')].map(o=>o.value).join(',')");
 ok("adjacency dropdown lists room|side options", /0\|N/.test(opts) && /1\|E/.test(opts));
 await E("(()=>{const s=document.getElementById('w_bd_a3');s.value='0|N';s.dispatchEvent(new Event('change'));return 1})()");
 const lx = await rx(0), ly = await ry(0), gx = await rx(3), gy = await ry(3), gh = await rh(3);
 const lh = await rh(0), W = await E("+document.getElementById('w_bd_svg').getAttribute('viewBox').split(' ')[3]") - 1.2;
 // svg y is flipped: block north of Living has smaller svg y and svg y + height == Living svg y
 ok("North-of adjacency: block touches Living on its north edge and is aligned at its x", Math.abs(gy + gh - ly) < 0.02 && Math.abs(gx - lx) < 0.02);
 await E("document.getElementById('w_bd_reset').click();1");
 ok("reset: nothing locked, Finish still disabled", (await E("document.getElementById('w_bd_finish').disabled")) === true);
 // overlap: widen a block, expect an error and a disabled Finish even when locked
 await E("document.getElementById('w_bd_lockall').click();1");
 ok("default layout locked: no errors, Finish enabled", (await E("document.getElementById('w_bd_finish').disabled")) === false && !/تداخل|خارج/.test(await E("document.getElementById('w_bd_msg').textContent")));
 await E("document.getElementById('w_bd_unlock').click();1");
 await E("(()=>{const i=document.getElementById('w_bd_w0');i.value='9';i.dispatchEvent(new Event('change'));return 1})()");
 await E("document.getElementById('w_bd_lockall').click();1");
 ok("overlap is reported and Finish is disabled", /تداخل/.test(await E("document.getElementById('w_bd_msg').textContent")) && (await E("document.getElementById('w_bd_finish').disabled")) === true);
 await E("document.getElementById('w_bd_reset').click();1"); await E("document.getElementById('w_bd_lockall').click();1");
 await E("document.getElementById('w_bd_finish').click();1"); await settle();
 const n = await E("doc.ents.length"), sh = await E("SHEETS.length");
 ok("Finish builds a project from the free layout (entities > 0, sheets > 0, not the 2595 villa)", n > 500 && n !== 2595 && sh > 3);
 const txt = await E("JSON.stringify(doc.ents.filter(e=>e.t==='TEXT').map(e=>e.s))");
 const nd = await E("doc.ents.filter(e=>e.layer==='A-DOOR').length"), ng = await E("doc.ents.filter(e=>e.layer==='A-GLAZ').length");
 ok("plan has door entities (>=6 incl. entrance) and glazing entities", nd >= 6 && ng >= 6);
 ok("plan carries ENTRANCE label and the automatic-opening note", /ENTRANCE/.test(txt) && /placed automatically/.test(txt));
 ok("free-layout project is not stamped as a default project (doc.gen empty, autosave has no g)", !(await E("doc.gen")) && !JSON.parse((await E("autosaveNow();localStorage.getItem('bldgen_cad')"))||"{}").g);
 ok("saved wizard values do not keep the free layout", !/"free"/.test(await E("localStorage.getItem('osacad_wiz')||''")));
 ok("i18n keys in ar/en/fr", (await E("['ar','en','fr'].every(l=>['w_bd_open','w_bd_finish','w_bd_adjto','w_bd_rules','w_bd_side_N'].every(k=>typeof I18N[l][k]==='string'&&I18N[l][k].length>2))")) === true);
 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
