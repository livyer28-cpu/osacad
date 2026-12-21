// RC22: layout board: blocks, snap, adjacency dropdown, lock, Finish builds a free-layout project.
// RC22: layout board: blocks, snap, adjacency dropdown, lock, Finish builds a free-layout project.
const { spawn } = require("child_process");
const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const PORT = 21017, PROF = "/tmp/prof_drag__"+process.pid + Date.now(), URL = "file://" + __dirname + "/cad.html";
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
 await send("Emulation.setDeviceMetricsOverride",{width:375,height:740,deviceScaleFactor:1,mobile:true});
 await go("?test"); await settle();
 await E("clearNew();1"); await E("openWizard();1");
 ok("board button exists", (await E("!!document.getElementById('w_bd_open')")) === true);
 await E("document.getElementById('w_bd_open').click();1");
 ok("fresh untouched default board: no block is flagged as overlapping (data-ovl 0 on all)",(await E("(()=>{const r=[...document.querySelectorAll('#w_board svg g[id^=w_bd_r] polygon[data-ovl]')];return r.length>=8&&r.every(x=>x.dataset.ovl==='0')})()"))===true);
 const A=(i,k)=>E("(()=>{const e=document.querySelector('#w_bd_r"+i+" polygon');if(!e)return NaN;const b=e.getBBox();return b['"+k+"']})()"); // the room is a polygon now, so read its box
 // helper: dispatch pointer sequence on an element, dx,dy in METRES of model space (svg units), via the svg scale
 const drag=async(sel,dx,dy,end)=>E(`(()=>{const el=document.querySelector('${sel}'),sv=document.getElementById('w_bd_svg'),b=el.getBoundingClientRect(),vb=sv.viewBox.baseVal,sr=sv.getBoundingClientRect(),sc=Math.min(sr.width/vb.width,sr.height/vb.height);const o={bubbles:true,pointerId:7,clientX:b.left+b.width/2,clientY:b.top+b.height/2};el.dispatchEvent(new PointerEvent('pointerdown',o));sv.dispatchEvent(new PointerEvent('pointermove',Object.assign({},o,{clientX:o.clientX+${dx}*sc,clientY:o.clientY-${dy}*sc})));sv.dispatchEvent(new PointerEvent('${end||"pointerup"}',Object.assign({},o,{clientX:o.clientX+${dx}*sc,clientY:o.clientY-${dy}*sc})));return 1})()`);
 // untouched default Living block (index 0): select by tap, touch area must be >= 44 px
 await drag('#w_bd_r0 polygon',0,0);
 ok("untouched default Living block: handle touch area >= 44 px on a 375 px phone",(await E("(()=>{const b=document.getElementById('w_bd_hd0').getBoundingClientRect();return Math.min(b.width,b.height)>=44})()"))===true);
 ok("untouched default Kitchen block (tap to select): handle touch area >= 44 px",await (async()=>{await drag('#w_bd_r1 polygon',0,0);return (await E("(()=>{const b=document.getElementById('w_bd_hd1').getBoundingClientRect();return Math.min(b.width,b.height)>=44})()"))===true})());
 // select block 1 (tap), expect a resize handle
 await drag('#w_bd_r1 polygon',0,0);
 ok("selected unlocked block shows a resize handle",(await E("!!document.getElementById('w_bd_hd1')"))===true);
 ok("a block that is not selected has no handle",(await E("!!document.getElementById('w_bd_hd2')"))===false);
 const w0=await A(1,'width'),h0=await A(1,'height');
 await drag('#w_bd_hd1',0.9,0.7);
 const w1=await A(1,'width'),h1=await A(1,'height');
 ok("dragging the handle grows the block (w "+w0+" to "+w1+", h "+h0+" to "+h1+")",w1>w0+0.5&&h1>h0+0.4||(w1>w0&&h1>h0));
 ok("grown block stays inside the building (model x+w <= L, y+h <= W)",(await E("(()=>{const B=window.__boardState(),r=B.floors[B.f].rooms[1];return r.x+r.w<=B.L+1e-6&&r.y+r.h<=B.W+1e-6})()"))===true);
 await drag('#w_bd_hd1',500,500);
 ok("a huge drag is clamped to the building edge",(await E("(()=>{const B=window.__boardState(),r=B.floors[B.f].rooms[1];return Math.abs(r.x+r.w-B.L)<0.01&&Math.abs(r.y+r.h-B.W)<0.01})()"))===true);
 ok("handle touch area is at least 44 px on screen",(await E("(()=>{const b=document.getElementById('w_bd_hd1').getBoundingClientRect();return Math.min(b.width,b.height)>=44})()"))===true);
 ok("on a 1 m block the touch area is capped at 60% of the short side (a 1 m block is resized in the table)",(await E("(()=>{const B=window.__boardState(),r=B.floors[B.f].rooms[1];const w0=r.w,h0=r.h;r.w=1;r.h=1;window.__boardRender();const b=document.getElementById('w_bd_hd1');const v=+b.getAttribute('width');r.w=w0;r.h=h0;window.__boardRender();return v<=0.6+1e-9})()"))===true);
 ok("visible handle is at least 24 px on screen",(await E("(()=>{const b=document.querySelector('#w_bd_r1 rect[data-hv]').getBoundingClientRect();return Math.min(b.width,b.height)>=24})()"))===true);
 await drag('#w_bd_hd1',-50,-50);
 ok("shrinking stops at the 1 m minimum, never zero or negative",(await A(1,'width'))>=1-1e-9&&(await A(1,'height'))>=1-1e-9);
 // cancel restores
 const wc=await A(1,'width'),hc=await A(1,'height');
 await drag('#w_bd_hd1',2,2,'pointercancel');
 ok("pointercancel during a resize restores the size ("+wc+"x"+hc+")",Math.abs((await A(1,'width'))-wc)<1e-9&&Math.abs((await A(1,'height'))-hc)<1e-9);
 const xc=await A(1,'x'),yc=await A(1,'y');
 await drag('#w_bd_r1 polygon',3,3,'pointercancel');
 ok("pointercancel during a move restores the position",Math.abs((await A(1,'x'))-xc)<1e-9&&Math.abs((await A(1,'y'))-yc)<1e-9);
 // overlap highlight: drag block 2 onto block 1 centre area
 await E("document.getElementById('w_bd_r2')&&1");
 const sh=await E("JSON.stringify([...document.querySelectorAll('#w_board svg g[id^=w_bd_r] polygon[data-ovl]')].map(r=>r.dataset.ovl))");
 ok("every block carries an overlap flag",JSON.parse(sh).length>=8);
 await E("(()=>{window.__boardState().floors[window.__boardState().f].rooms[2].x=window.__boardState().floors[window.__boardState().f].rooms[1].x;window.__boardState().floors[window.__boardState().f].rooms[2].y=window.__boardState().floors[window.__boardState().f].rooms[1].y;window.__boardRender();return 1})()");
 ok("two blocks stacked on each other are both drawn with the overlap warning",(await E("document.querySelector('#w_bd_r1 polygon').dataset.ovl+document.querySelector('#w_bd_r2 polygon').dataset.ovl"))==="11");
 ok("the overlap warning is dashed orange, not the selection red",(await E("document.querySelector('#w_bd_r2 polygon').getAttribute('stroke')"))==="#e60");
 await E("(()=>{const R=window.__boardState().floors[window.__boardState().f].rooms;R[2].x=R[1].x+R[1].w+0.5;R[2].y=0;R[1].h=5.4;window.__boardRender();return 1})()");
 ok("moved apart: the overlap warning is gone",(await E("document.querySelector('#w_bd_r1 polygon').dataset.ovl+document.querySelector('#w_bd_r2 polygon').dataset.ovl"))==="00");
 ok("selected block is the last svg group, so its handle is not covered",(await E("(()=>{const gs=document.querySelectorAll('#w_bd_svg g[data-i]');return gs[gs.length-1].id==='w_bd_r'+window.__boardState().sel})()"))===true);
 ok("on a 375 px phone the size table is folded by default",(await E("document.getElementById('w_bd_tabbox').open"))===false);
 ok("the table is still in the page and its inputs work when folded",(await E("!!document.getElementById('w_bd_w1')"))===true);
 await E("document.querySelector('#w_bd_tabbox summary').click();1");
 ok("tapping the summary opens the table",(await E("document.getElementById('w_bd_tabbox').open"))===true);
 await E("window.__boardRender();1");
 ok("the open or folded choice survives a board redraw",(await E("document.getElementById('w_bd_tabbox').open"))===true);
 // locked block: no handle
 await E("(()=>{const R=window.__boardState().floors[window.__boardState().f].rooms;R[3].lock=true;window.__boardState().sel=3;window.__boardRender();return 1})()");
 ok("locked block has no resize handle",(await E("!!document.getElementById('w_bd_hd3')"))===false);
 await go(); await settle(); await E("clearNew();1"); await E("openWizard();1"); await E("document.getElementById('w_bd_open').click();1");
 ok("without ?test the board really opens (so the hook check is not vacuous)",(await E("document.querySelectorAll('#w_board svg g[id^=w_bd_r]').length"))===8);
 ok("test hooks are absent without ?test in the URL",(await E("typeof window.__boardState+typeof window.__boardRender+typeof window.__sketchLoad"))==="undefinedundefinedundefined");
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
