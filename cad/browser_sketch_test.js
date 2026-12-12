// RC23: sketch photo to board rooms (offline), kind select, add and delete blocks.
// RC23: sketch photo to board rooms (offline), kind select, add and delete blocks.
const { spawn } = require("child_process");
const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const PORT = 21074, PROF = "/tmp/prof_sketch__"+process.pid + Date.now(), URL = "file://" + __dirname + "/cad.html";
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
 await go("?test"); await settle();
 await E("clearNew();1"); await E("openWizard();1"); await E("document.getElementById('w_bd_open').click();1");
 ok("sketch button and file input exist on the board", (await E("!!document.getElementById('w_sk_open')&&document.getElementById('w_sk_file').accept==='image/*'")) === true);
 // a wobbly hand-drawn 3 x 2 grid on uneven light, tilted 2 degrees, drawn in the page
 const mkimg = `(()=>{const c=document.createElement('canvas');c.width=640;c.height=480;const x=c.getContext('2d');const gr=x.createLinearGradient(0,0,640,480);gr.addColorStop(0,'#f2f2ee');gr.addColorStop(1,'#cfcfc8');x.fillStyle=gr;x.fillRect(0,0,640,480);x.translate(320,240);x.rotate(2*Math.PI/180);x.translate(-320,-240);x.strokeStyle='#222';x.lineWidth=4;x.lineCap='round';let s=3;const r=()=>(s=(s*16807)%2147483647)/2147483647-0.5;
  const wob=(a,b,cc,d)=>{x.beginPath();x.moveTo(a,b);const n=12;for(let i=1;i<=n;i++){x.lineTo(a+(cc-a)*i/n+r()*4,b+(d-b)*i/n+r()*4)}x.stroke()};
  [50,223,397,570].forEach(v=>wob(v,50,v,430));[50,240,430].forEach(v=>wob(50,v,570,v));return c.toDataURL('image/png')})()`;
 const res = await E(`window.__sketchLoad(${mkimg})`);
 ok("sketch read: 6 rooms (got " + JSON.stringify(res) + ")", res && res.n === 6);
 ok("board shows 6 blocks and the verification note", (await E("document.querySelectorAll('#w_board svg g[id^=w_bd_r]').length")) === 6 && /verif|مراجعتك|vérifier/.test(await E("document.getElementById('w_sk_msg').textContent")));
 const wsx = JSON.parse(await E("JSON.stringify([...document.querySelectorAll('#w_bd_tab input[type=number][id^=w_bd_w]')].map(i=>+i.value))"));
 ok("widths are about the plot width / 3 (all within 25% of each other)", wsx.length === 6 && Math.max(...wsx) / Math.min(...wsx) < 1.25);
 ok("nothing is locked yet, Finish disabled", (await E("document.getElementById('w_bd_finish').disabled")) === true);
 // kind select, add and delete
 await E("(()=>{const s=document.getElementById('w_bd_k5');s.value='stair';s.dispatchEvent(new Event('change'));return 1})()");
 ok("kind select: block 5 is a stair (window checkbox disabled)", (await E("document.getElementById('w_bd_win5').disabled")) === true);
 await E("document.getElementById('w_bd_addb').click();1");
 ok("add block: 7 blocks", (await E("document.querySelectorAll('#w_board svg g[id^=w_bd_r]').length")) === 7);
 await E("document.getElementById('w_bd_d6').click();1");
 ok("delete block: back to 6", (await E("document.querySelectorAll('#w_board svg g[id^=w_bd_r]').length")) === 6);
 await E("document.getElementById('w_bd_lockall').click();1");
 const msg = await E("document.getElementById('w_bd_msg').textContent");
 ok("sketch layout validates (no overlap/outside error; got: " + msg.slice(0, 120).replace(/\n/g, "|") + ")", !/تداخل|خارج/.test(msg));
 // re-import keeps the stair and locked blocks, replaces the unlocked rooms
 await E("document.getElementById('w_bd_unlock').click();1");
 await E("document.getElementById('w_bd_l0').click();1"); await E("document.getElementById('w_bd_l5').click();1");
 const re2 = await E(`window.__sketchLoad(${mkimg})`);
 ok("re-import keeps the stair block and the locked block: 6 new + 2 locked kept = 8 blocks", re2 && re2.n === 6 && (await E("document.querySelectorAll('#w_board svg g[id^=w_bd_r]').length")) === 8);
 ok("note says how many were replaced and kept, and the margin tip is visible", /4.*2|2.*4/.test(await E("document.getElementById('w_sk_msg').textContent")) && (await E("!!document.getElementById('w_sk_tip')")) === true);
 await E("document.getElementById('w_bd_reset').click();1");
 await E("window.__sketchLoad(" + mkimg.replace(/`/g,"") + ")");
 // blank image
 await E("document.getElementById('w_bd_unlock').click();1");
 const blank = await E("window.__sketchLoad((()=>{const c=document.createElement('canvas');c.width=200;c.height=150;const x=c.getContext('2d');x.fillStyle='#eee';x.fillRect(0,0,200,150);return c.toDataURL()})())");
 ok("blank page: reports no rooms, board unchanged (6 blocks)", blank && blank.n === 0 && (await E("document.querySelectorAll('#w_board svg g[id^=w_bd_r]').length")) === 6 && /مقفولة|closed|fermée/.test(await E("document.getElementById('w_sk_msg').textContent")));
 const bad = await E("window.__sketchLoad('data:image/png;base64,AAAA')");
 ok("a broken image gives an error message and keeps the board", bad && bad.n === -1 && (await E("document.querySelectorAll('#w_board svg g[id^=w_bd_r]').length")) === 6);
 ok("i18n keys in ar/en/fr", (await E("['ar','en','fr'].every(l=>['w_sk_open','w_sk_note','w_sk_none','w_sk_fail','w_sk_stretch','w_sk_kept','w_sk_tip','w_bd_kind','w_bd_k_stair','w_bd_addb','w_bd_delb'].every(k=>typeof I18N[l][k]==='string'&&I18N[l][k].length>1))")) === true);
 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
