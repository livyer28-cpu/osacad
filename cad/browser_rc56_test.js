/* RC56: side rail (one icon per category, translucent when idle), fan menu with Erase first, every id has a pictogram, prompt bar not covered, Design the project starts the flow. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { console.log((c?"PASS ":"FAIL ")+n); log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r56_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + port, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + port + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const P = n => "[" + edition + "] " + n;
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__NOSIGN=1;" });
 if (edition === "trial") await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__integ="1";window.AndroidBridge={edition:()=>"trial",trialIntegrity:()=>window.__integ,trialSync:()=>{},save:()=>"ok",saveB64:()=>"ok",shareLast:()=>"ok",openOrder:u=>{}};` });

 await send("Page.navigate", { url: URL }); await sleep(900); await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_sign',JSON.stringify({asked:1}))"); await send("Page.navigate", { url: URL }); await sleep(1000);
 if (edition === "trial") { await E("window.__trialNet&&window.__trialNet(Date.now())"); await sleep(700); await E("(document.getElementById('trialnoteok')||{click(){}}).click()"); }
 await E("__lz('engine');1");
 await E("doc.ents=[];doc.nid=1;doc.add({t:'LINE',a:[0,0],b:[5,0],layer:'0'});draw();1");
 const rail = JSON.parse(await E("(()=>{const d=document.getElementById('dock'),r=d.getBoundingClientRect(),cs=getComputedStyle(d);return JSON.stringify({pos:cs.position,w:r.width,h:r.height,l:r.left,rt:r.right,vw:innerWidth,col:cs.flexDirection})})()"));
 ok(P("dock is a fixed vertical rail narrower than 90px at a screen side "+JSON.stringify(rail)), rail.pos === "fixed" && rail.w < 90 && rail.h > rail.w * 4 && (rail.l < 10 || rail.rt > rail.vw - 10));
 ok(P("one icon per category (all with svg pictogram)"), await E("[...document.querySelectorAll('button.dk[data-dk]')].length>=5&&[...document.querySelectorAll('button.dk[data-dk]')].every(b=>b.querySelector('svg'))"));
 await sleep(3600);
 ok(P("idle rail is semi-transparent"), parseFloat(await E("getComputedStyle(document.getElementById('dock')).opacity")) < 0.9);
 await E("document.querySelector('button.dk[data-dk=edit]').click()"); await sleep(900);
 {const o=await E("getComputedStyle(document.getElementById('dock')).opacity+' '+document.body.className");ok(P("tapping the category wakes the rail "+o), parseFloat(o) > 0.9)};
 const fan = JSON.parse(await E("(()=>{const bs=[...document.querySelectorAll('#tray .tb')].filter(b=>b.offsetParent!==null||getComputedStyle(b).position==='absolute');const rs=bs.map(b=>{const r=b.getBoundingClientRect();return{id:b.dataset.id,l:r.left,t:r.top,r:r.right,b:r.top+64}});let ov=0;const pr=[];for(let i=0;i<rs.length;i++)for(let j=i+1;j<rs.length;j++){const a=rs[i],c=rs[j];if(Math.min(a.r,c.r)-Math.max(a.l,c.l)>8&&Math.min(a.b,c.b)-Math.max(a.t,c.t)>8)ov++,pr.push(a.id+'x'+c.id)}const out=rs.filter(r=>r.l<-1||r.t<-1||r.r>innerWidth+1||r.b>innerHeight+1).length;return JSON.stringify({n:rs.length,first:rs[0]&&rs[0].id,ov,out,pr,rs:rs.map(r=>[r.id,Math.round(r.l),Math.round(r.t),Math.round(r.r),Math.round(r.b)].join('/'))})})()"));
 ok(P("fan: Erase is first (got " + fan.first + ")"), fan.first === "erase");
 ok(P("fan: cells inside viewport and none overlap (n=" + fan.n + " pr=" + fan.pr.join(";") + " ov=" + fan.ov + " out=" + fan.out + ")"), fan.n > 3 && fan.ov === 0 && fan.out === 0);
 await E("closeTray();1");
 const au = JSON.parse(await E('(()=>{const ids=new Set();dockList().forEach(d=>{ids.add(d[1]);d[2].concat(RIBBON_EXTRA[d[0]]||[]).forEach(x=>ids.add(x));(d[2]||[]).forEach(x=>{(DROP[x]||[]).forEach(y=>ids.add(y))})});return JSON.stringify({missing:[...ids].filter(i=>!ICO[i]),n:ids.size})})()')); ok(P("every dock/tray id has its own pictogram, missing=" + au.missing.join(",") + " of " + au.n), au.missing.length === 0 && au.n > 60);
 await E("sel.clear();draw();lispCmdName='SP';lispAsk({kind:'entsel',msg:'Select objects:'});1"); await sleep(300);
 const ov = await E("(()=>{const p=document.getElementById('lispbar');if(!p||getComputedStyle(p).display==='none')return 'nobar';const a=p.getBoundingClientRect(),r=document.getElementById('dock').getBoundingClientRect();return Math.min(a.bottom,r.bottom)-Math.max(a.top,r.top)>0?'overlap':'clear'})()");
 ok(P("prompt bar shown and not covered by the rail (" + ov + ")"), ov === "clear");
 await E("doc.cmd('*ESC*');1");
 await E("closeTray();closePop();ACT.design();1"); await sleep(700);
 const dz = await E("!!document.getElementById('wiz')||!!document.getElementById('dsgopt')||pendingDesign===true");
 ok(P("Design the project starts the flow directly (form in full, project form panel in trial (RC57)): " + dz), dz === true);
 await E("closeTray();for(let q=0;q<9&&window.__back();q++){}1"); await sleep(200);
 ok(P("snap icon is on the rail with a pictogram"), await E("!!document.querySelector('#dock .snapdk svg')"));
 await E("document.querySelector('.snapdk').click();1"); await sleep(900);
 const sf = JSON.parse(await E("(()=>{const b=document.getElementById('snapbar');const ks=[...b.children].filter(x=>getComputedStyle(x).visibility==='visible');const rs=ks.map(x=>x.getBoundingClientRect());let ov=0;for(let i=0;i<rs.length;i++)for(let j=i+1;j<rs.length;j++){const a=rs[i],c=rs[j];if(Math.min(a.right,c.right)-Math.max(a.left,c.left)>8&&Math.min(a.top+54,c.top+54)-Math.max(a.top,c.top)>8)ov++}const out=rs.filter(r=>r.left<-1||r.right>innerWidth+1||r.top<-1||r.bottom>innerHeight+1).length;return JSON.stringify({n:ks.length,ov,out,svg:ks.every(x=>x.querySelector('svg'))})})()"));
 ok(P("snap fan: 12 modes with pictograms, inside screen, no overlap " + JSON.stringify(sf)), sf.n === 12 && sf.ov === 0 && sf.out === 0 && sf.svg === true);
 const before = await E("snapTypes.has('mid')");
 await E("document.querySelector('#snapbar [data-sb=mid]').click();1"); await sleep(500);
 const st = await E("JSON.stringify([snapTypes.has('mid'),document.querySelector('#snapbar [data-sb=mid]').classList.contains('on'),getComputedStyle(document.querySelector('#snapbar [data-sb=mid] .sbon')).display,document.body.classList.contains('snapfan')])");
 ok(P("tapping a snap mode toggles it, on-state badge matches, fan stays open " + st + " (was " + before + ")"), st === JSON.stringify([!before, !before, !before ? "block" : "none", true]));
 await E("document.getElementById('cv').dispatchEvent(new PointerEvent('pointerdown',{bubbles:true}));1"); await sleep(100);
 ok(P("touching the drawing closes the snap fan"), (await E("document.body.classList.contains('snapfan')")) === false);
 await E("say('x');1");
 const hint = JSON.parse(await E("(()=>{const m=document.getElementById('msg'),cs=getComputedStyle(m);return JSON.stringify({fs:parseFloat(cs.fontSize),fw:parseInt(cs.fontWeight),pulse:m.classList.contains('pulse'),bw:cs.borderInlineStartWidth})})()"));
 ok(P("hint card is prominent (15px, bold, accent edge, pulse on change) " + JSON.stringify(hint)), hint.fs >= 15 && hint.fw >= 600 && hint.pulse === true && parseFloat(hint.bw) >= 4);
 ch.kill();
}
(async () => { const w = process.argv[2]; if (!w || w === "full") await run("full", 21361); if (!w || w === "trial") { await sleep(500); await run("trial", 21362); } log.forEach(l => console.log(l)); console.log("failures=" + FAILS); })();
