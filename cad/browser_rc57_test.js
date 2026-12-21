/* RC57: the hint card (#msg) is the top layer: nothing covers its text (rail, fan, dialogs) and the LISP chips row sits in the layout instead of over the card. Real-phone report: STAKEEXPORT chip and LISP button covered the card text in RC56. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
(async () => {
 const PROF = "/tmp/prof_r57_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21157", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21157/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__NOSIGN=1;" });
 await send("Page.navigate", { url: URL }); await sleep(900); await E("window.__lispPickAll=1;1");
 await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));1");
 await send("Page.navigate", { url: URL }); await sleep(1000); await E("window.__lispPickAll=1;1");
 await E("__lz('engine');1");
 // a LISP chips row like the phone had: LISP button + a command chip
 const setup = "say('Ready. Pick a tool from the top or type a command. Trial: saving DXF, and DWG for reading.');const c=document.getElementById('lispchips');c.innerHTML='';const rw=document.createElement('div');rw.className='lcrow';c.appendChild(rw);for(const n of ['LISP','\\u25B6 STAKEEXPORT']){const b=document.createElement('button');b.textContent=n;rw.appendChild(b)};1";
 await E(setup); await sleep(300);
 const geo = JSON.parse(await E("(()=>{const m=document.getElementById('msg').getBoundingClientRect();const bs=[...document.querySelectorAll('#lispchips button')].map(b=>b.getBoundingClientRect());const ov=bs.filter(r=>r.left<m.right&&r.right>m.left&&r.top<m.bottom&&r.bottom>m.top).length;return JSON.stringify({ov,n:bs.length,mh:m.height})})()"));
 ok("LISP and command chips do not overlap the hint card (" + JSON.stringify(geo) + ")", geo.n === 2 && geo.ov === 0 && geo.mh > 20);
 const top = async tag => { const r = await E("(()=>{const m=document.getElementById('msg'),q=m.getBoundingClientRect();const pts=[[.1,.5],[.5,.5],[.9,.5],[.5,.2],[.5,.8]];let bad=0;for(const p of pts){const x=q.left+q.width*p[0],y=q.top+q.height*p[1];const e=document.elementFromPoint(x,y);if(!(e&&(e===m||m.contains(e))))bad++}return bad})()"); ok("hint card is the top layer, nothing over its text: " + tag + " (covered points " + r + ")", r === 0); };
 await top("plain");
 await E("document.querySelector('button.dk[data-dk=edit]').click()"); await sleep(800); await top("fan open");
 {const g=JSON.parse(await E("(()=>{const b=document.getElementById('fanbk');if(!b)return JSON.stringify({none:1});const q=b.getBoundingClientRect();const ts=[...document.querySelectorAll('#tray .tb')];const out=ts.filter(t=>{const r=t.getBoundingClientRect();return r.left<q.left-1||r.right>q.right+1||r.top<q.top-1||r.bottom>q.bottom+1}).length;const cs=getComputedStyle(b);const dk=document.querySelector('button.dk[data-dk=edit]').getBoundingClientRect(),cx=dk.left+dk.width/2,cy=dk.top+dk.height/2;const rad=ts.map(t=>{const r=t.getBoundingClientRect();return Math.hypot(r.left+r.width/2-cx,r.top+r.height/2-cy)});return JSON.stringify({n:ts.length,out,bg:cs.backgroundColor,rmin:Math.round(Math.min(...rad)),rmax:Math.round(Math.max(...rad))})})()"));
 ok("fan has a backdrop panel holding every cell, rings tight around the icon (" + JSON.stringify(g) + ")", !g.none && g.n > 8 && g.out === 0 && g.rmax < 330 && g.rmin > 60);
 const lk=await E("(()=>{document.querySelector('#tray .tb').classList.add('lk');const l=document.querySelector('#tray .tb.lk');return getComputedStyle(l.querySelector('span'),'::before').content+' '+getComputedStyle(l.querySelector('i'),'::after').content})()");
 ok("lock mark is a badge on the icon, not beside the label (" + lk + ")", /^(none|normal) ./.test(lk) && !/^(none|normal) (none|normal)$/.test(lk));}
 for (const [cat, ids] of [["draw", ["LINE", "CIRCLE", "RECTANG"]], ["edit", ["erase", "TRIM", "COPY", "MOVE"]], ["measure", ["MEASRAD", "MEASDIA", "DIMFREE"]]]) {
  await E("closeTray();document.querySelector('button.dk[data-dk=" + cat + "]').click()"); await sleep(700);
  const g = JSON.parse(await E("(()=>{const dk=document.querySelector('button.dk[data-dk=" + cat + "]').getBoundingClientRect(),cx=dk.left+dk.width/2,cy=dk.top+dk.height/2;const rr=b=>{const r=b.getBoundingClientRect();return Math.hypot(r.left+r.width/2-cx,r.top+r.height/2-cy)};const all=[...document.querySelectorAll('#tray .tb')];const pr=" + JSON.stringify(ids) + ".map(id=>all.find(b=>b.dataset.id===id)).filter(Boolean);const rest=all.filter(b=>!pr.includes(b));const prM=Math.max(...pr.map(rr)),reM=rest.length?Math.min(...rest.map(rr)):1e9;return JSON.stringify({np:pr.length,prMax:Math.round(prM),restMin:Math.round(reM),n:all.length})})()"));
  ok("fan " + cat + ": the " + ids.length + " primary tools sit on the first ring, the rest further out " + JSON.stringify(g), g.np === ids.length && g.prMax < g.restMin + 1); }
 await E("closeTray();1");
 await E("openSnapFan&&openSnapFan();1"); await sleep(600); await top("snap fan open"); await E("closeSnapFan&&closeSnapFan();1");
 await E("lispCmdName='SP';lispAsk({kind:'entsel',msg:'Select objects:'});1"); await sleep(400); await top("prompt bar open"); await E("doc.cmd('*ESC*');1");
 await E("ACT.design();1"); await sleep(700); await E("say('Important: check the units before you save.');1"); await sleep(300); await top("design dialog open");
 for (const side of ["right", "left"]) { if (side === "left") { await E("document.querySelector('button.dk.flip').click();1"); await sleep(400); }
  await E("doc.ents=[];doc.add({t:'LINE',a:[0,0],b:[5,0],layer:'0'});draw();setTool('DIST');1"); await sleep(400);
  const f = JSON.parse(await E("(()=>{const f=document.getElementById('fab'),d=document.getElementById('dock');const bs=[...f.querySelectorAll('button')].map(b=>b.getBoundingClientRect()),r=d.getBoundingClientRect();const ov=bs.filter(q=>q.left<r.right&&q.right>r.left&&q.top<r.bottom&&q.bottom>r.top).length;return JSON.stringify({n:bs.length,ov,vis:getComputedStyle(f).display})})()"));
  ok("floating Share/Cancel buttons do not overlap the rail (rail " + side + ") " + JSON.stringify(f), f.n >= 2 && f.ov === 0 && f.vis !== "none"); }
 {await E("window.confirm=()=>true;1");
  const N = 4000, SRC = JSON.stringify(require("fs").readFileSync(__dirname + "/dall_sample.lsp", "utf8"));
  const setup = async () => { await E("doc.ents=[];doc.nid=1;doc.undoS=[];for(let i=0;i<" + N + ";i++)doc.add({t:'LINE',a:[(i%50)*1200,Math.floor(i/50)*900],b:[(i%50)*1200+1000,Math.floor(i/50)*900+300],layer:'0'});draw();doc.undoS=[];1"); await E("lispFiles=[{name:'dall.lsp',src:" + SRC + "}];lispRebuild();1"); };
  await E("window.__seen=0;window.__max=0;window.__auto=0;new MutationObserver(()=>{const p=document.getElementById('lispprog');if(p){window.__seen=1;if(!window.__max)window.__max=doc.ents.length;if(window.__auto){window.__auto=0;document.getElementById('lispprogcancel').click()}}}).observe(document.body,{childList:true,subtree:true,characterData:true});1");
  await setup(); await E("window.__auto=1;window.__run=lispRun('DALL');1"); await sleep(500); await E("lispAnswer({enter:true});1"); await E("window.__run");
  const c1 = await E("doc.ents.length"), seen1 = await E("window.__seen");
  ok("a long LISP run shows a progress bar with a Cancel button (seen " + seen1 + ")", seen1 === 1);
  ok("Cancel stops the run, removes the progress bar, undoes the run (entities " + c1 + " of " + N + ")", c1 === N && (await E("!document.getElementById('lispprog')")) === true && (await E("!lispBusy")) === true);
  await setup(); await E("window.__max=0;window.__max2=0;if(!window.__tkw){window.__tkw=1;const o=lispTick;lispTick=function(...a){{const L=doc.ents.length;if(L>4000&&L<28000&&(!window.__max2||L<window.__max2))window.__max2=L;}return o.apply(this,a)}};lispRebuild();window.__run=lispRun('DALL');1"); await sleep(500); await E("lispAnswer({enter:true});1"); await E("window.__run");
  const c2 = await E("doc.ents.length"), grow = await E("clearInterval(window.__iv);window.__max2");
  ok("an uncancelled run finishes with all dimensions (entities " + c2 + "), the drawing was already growing at a tick (" + grow + "), bar gone", c2 === N * 7 && grow > N && grow < c2 && (await E("!document.getElementById('lispprog')")) === true);
  await E("doc.undo();1"); const c3 = await E("doc.ents.length"); ok("one undo removes the whole run (entities " + c3 + ")", c3 === N); }
 {await E("window.__calls=[];window.AndroidBridge={save:(n,x)=>'saved to Download/'+n,saveB64:(n,x)=>'saved to Download/'+n,shareLast:n=>'x',useSaved:(n,m)=>{window.__calls.push(n+'|'+m);return m==='send'?'share sheet requested':'open requested'},listSaved:()=>'OK\\nstake_out.csv\\t2048\\t1700000000000\\tDownload/\\nplan.dxf\\t9000\\t1690000000000\\tDownload/\\n',edition:()=>'full',trialIntegrity:()=>'1',trialSync:()=>{}};1");
  await E("setLang('ar');dl('stake_out.csv','a,b','text/csv');say(t('rpSaved','stake_out.csv'));1"); await sleep(400);
  const msg = await E("document.getElementById('msg').textContent");
  ok("after export the message shows WHERE it was saved, not only the name (" + msg + ")", /Download\/stake_out\.csv/.test(msg) && /تم الحفظ في/.test(msg));
  const bar = await E("JSON.stringify(['savedshare','savedopen','savedlist'].map(i=>!!document.getElementById(i)))");
  ok("an Open / Share / Files bar appears after export " + bar, bar === "[true,true,true]");
  await E("document.getElementById('savedshare').click();document.getElementById('savedopen').click();1"); const calls = await E("JSON.stringify(window.__calls)");
  ok("Share and Open call the phone with the saved file name " + calls, calls === '["stake_out.csv|send","stake_out.csv|view"]');
  await E("document.getElementById('savedlist').click();1"); await sleep(300);
  const rows = await E("JSON.stringify([...document.querySelectorAll('#savedrows > div')].map(r=>r.textContent.slice(0,22)))"), info = await E("document.getElementById('savedinfo').textContent");
  ok("Saved files list shows the app's files and the folder (" + rows + " | " + info + ")", JSON.parse(rows).length === 2 && /Download/.test(info));
  await E("document.getElementById('savedclose').click();1"); await E("closeTray();document.querySelector('button.dk[data-dk=file]').click()"); await sleep(600);
  ok("Saved files is a tool in the Files category", (await E("!!document.querySelector('#tray .tb[data-id=savedfiles]')")) === true);
  await E("delete window.AndroidBridge;1"); }
 console.log("failures=" + FAILS); ch.kill(); process.exit(process.exitCode || 0);
})().catch(e => { console.log("FAIL harness:", e.message); process.exit(1) });
