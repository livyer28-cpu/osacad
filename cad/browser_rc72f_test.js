/* RC72f: plan sizes follow the drawing setup (1:1000 default), room labels fit and never overlap, Arabic labels are
   shaped inside the app, a plan is moved to the empty space instead of landing on existing geometry, and Dimension-All's
   minimum length follows the same setup. Desktop headless Chrome only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
(async () => {
 const port = 9410 + (process.pid % 40), PROF = "/tmp/prof_r72f_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + port, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + port + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
 const J = async x => JSON.parse(await E("JSON.stringify(" + x + ")"));
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__NOSIGN=1;window.AndroidBridge={edition:()=>"full",save:()=>"ok",saveB64:()=>"ok",shareLast:()=>"ok",openOrder:()=>"",pickFile:()=>"",toast:()=>0,lang:()=>"ar",vibrate:()=>0};` });
 await send("Page.navigate", { url: URL }); await sleep(900);
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await send("Page.navigate", { url: URL }); await sleep(2200);
 await E("setLang('en');1"); await sleep(150);

 const hx = s => Array.from(String(s)).map(c => c.codePointAt(0).toString(16).toUpperCase()).join(" ");
 ok("AR_SHAPE exists", (await E("typeof AR_SHAPE")) === "object");
 ok("noon-waw-meem takes initial/final/isolated forms", hx(await E("AR_SHAPE.shape('\u0646\u0648\u0645')")) === "FEE7 FEEE FEE1");
 ok("meem-ta-beh-kha joins as initial/medial/medial/final", hx(await E("AR_SHAPE.shape('\u0645\u0637\u0628\u062E')")) === "FEE3 FEC4 FE92 FEA6");
 ok("lam+alef becomes one ligature", hx(await E("AR_SHAPE.shape('\u0644\u0627')")) === "FEFB");
 ok("Latin text is left alone", (await E("AR_SHAPE.shape('Bath 1.5 x 1.5 m')")) === "Bath 1.5 x 1.5 m");
 ok("Arabic paragraph direction is rtl, Latin is ltr", (await E("AR_SHAPE.dir('\u0646\u0648\u0645')")) === "rtl" && (await E("AR_SHAPE.dir('Bath')")) === "ltr");
 const drawRes = await E("(()=>{window.__ft=[];const of=CanvasRenderingContext2D.prototype.fillText;if(!window.__ftp){window.__ftp=1;CanvasRenderingContext2D.prototype.fillText=function(s,x,y,mw){window.__ft.push(String(s));return of.call(this,s,x,y,mw)}}doc.add({t:'TEXT',p:[0,0],h:1,s:'\u0646\u0648\u0645',layer:'0'});try{fit()}catch(e){}draw();return 'ok '+doc.ents.length})()");
 await sleep(250);
 const drawn = await J("window.__ft");
 ok("draw ran (" + drawRes + ")", String(drawRes).indexOf("ok") === 0);
 ok("the canvas receives the shaped forms, not the raw letters (" + drawn.join("|") + ")", drawn.some(s => hx(s) === "FEE7 FEEE FEE1") && !drawn.some(s => s === "\u0646\u0648\u0645"));
 await E("doc.ents.length=0;doc.undoS=[];1");

 await E("doc.insunits=6;1"); const st1 = await J("drawingSetup()");
 ok("metre drawing: default text height is 2.5 drawing units at 1:1000 (" + st1.text + ")", Math.abs(st1.text - 2.5) < 1e-9 && st1.units === "m");
 await E("doc.insunits=4;1"); const st2 = await J("drawingSetup()");
 ok("millimetre drawing: the same 2.5 mm printed is 2500 units (" + st2.text + ")", Math.abs(st2.text - 2500) < 1e-6 && st2.units === "mm");
 ok("wall default follows the units (200 mm)", Math.abs(st2.wall - 200) < 1e-9 && Math.abs(st1.wall - 0.2) < 1e-9);
 await E("doc.insunits=6;1");

 const p1 = await J("(()=>{const P=PLANGEN.parse('room Bath 0 0 1.5 1.5\\nroom Living 2 0 5 4',drawingSetup());return {err:P.errors,text:P.cfg.text,assumed:P.cfg.assumed,units:P.cfg.units}})()");
 ok("plan takes text height, units and wall from the setup when the chat does not give them", p1.err.length === 0 && Math.abs(p1.text - 2.5) < 1e-9 && p1.units === "m" && p1.assumed && p1.assumed.text === 1);
 const ovl = async dsl => await J("(()=>{const P=PLANGEN.parse('" + dsl + "');const B=PLANGEN.build(P);const T=B.ents.filter(e=>e.t==='TEXT'&&(e.l==='A-TEXT'||e.l==='A-AREA'));const tw=(s,h)=>String(s).length*h*0.55;const bx=e=>[e.p[0]-tw(e.s,e.h)/2,e.p[1]-e.h*0.6,e.p[0]+tw(e.s,e.h)/2,e.p[1]+e.h*0.6];let n=0;for(let i=0;i<T.length;i++)for(let j=i+1;j<T.length;j++){const a=bx(T[i]),b=bx(T[j]);if(a[0]<b[2]&&b[0]<a[2]&&a[1]<b[3]&&b[1]<a[3])n++;}return {n,labels:T.length,warn:B.warnings||[]}})()");
 const o1 = await ovl("units m\\nwall 0.2\\ntext 0.2\\nroom Bath 0 0 1.5 1.5\\nroom Living 2 0 5 4");
 ok("normal sizes: six room labels, none overlapping (" + o1.labels + "/" + o1.n + ")", o1.labels === 6 && o1.n === 0);
 const o2 = await ovl("units m\\nwall 0.2\\ntext 0.9\\nroom Bath 0 0 1.5 1.5\\nroom Living 2 0 5 4");
 ok("big text in a small room: still no overlap (" + o2.n + ") and it says what it did", o2.n === 0 && o2.warn.length > 0);
 const o3 = await ovl("units m\\nwall 0.2\\ntext 0.2\\nroom A 0 0 1 1\\nroom B 1.4 0 1 1\\nroom C 0 1.4 1 1\\nroom D 1.4 1.4 1 1");
 ok("four tiny rooms with text larger than them: no overlap (" + o3.n + ")", o3.n === 0);
 const dimtxt = await J("(()=>{const P=PLANGEN.parse('units m\\nwall 0.2\\ntext 0.2\\nroom Bath 0 0 1.5 1.5\\nroom Living 2 0 5 4');const B=PLANGEN.build(P);return B.ents.filter(e=>e.t==='TEXT'&&e.l==='A-DIM').map(e=>e.p)})()");
 ok("dimension text is placed (2 texts)", Array.isArray(dimtxt) && dimtxt.length === 2);

 await E("doc.ents.length=0;doc.undoS=[];doc.redoS=[];1");
 await E("doc.line([0,0],[10,0]);doc.line([0,0],[0,8]);1");
 const fp = await J("(()=>{const n0=doc.nid;const L=(a,b,l)=>doc.add({t:'LINE',a:a,b:b,layer:l});L([0,0],[1,0],'A-WALL');L([1,0],[1,1],'A-WALL');L([0,0],[0,1],'A-WALL');const moved=placeNewPlan(n0);const pb=planEntBox(e=>e.layer&&e.layer.indexOf('A-')===0),ob=planEntBox(e=>!(e.layer&&e.layer.indexOf('A-')===0));return {moved,pb,ob}})()");
 ok("plan was drawn at all (" + JSON.stringify(fp.pb) + ")", !!fp.pb);
 const sep = fp.pb && fp.ob ? (fp.pb[0] >= fp.ob[2] - 1e-6 || fp.ob[0] >= fp.pb[2] - 1e-6 || fp.pb[1] >= fp.ob[3] - 1e-6 || fp.ob[1] >= fp.pb[3] - 1e-6) : false;
 ok("the plan is moved clear of the drawing that was already there (" + JSON.stringify(fp.ob) + ")", sep && fp.moved > 0);
 ok("the app says it moved the plan", /moved|empty space/i.test(String(await E("(document.getElementById('msg')||{}).textContent||''"))));
 const dm0 = await J("(()=>{doc.ents.length=0;doc.insunits=4;doc.line([0,0],[2000,0]);return dimallSetupMin()})()");
 /* RC72g: the note now also reports an assumed unit, so this case sets a known unit (mm) to keep testing "no adaptation note" */
 ok("long segments, known unit (mm at 1:1000): Dimension-All minimum stays the setup value, 1.3 mm = 1300 units (" + JSON.stringify(dm0) + ")", dm0 && Math.abs(dm0.min - 1300) < 1e-6 && !dm0.note);
 const dm = await J("(()=>{doc.ents.length=0;doc.insunits=0;doc.line([0,0],[0.4,0]);doc.line([0,0],[0,0.5]);doc.line([5,5],[5.6,5.6]);return dimallSetupMin()})()");
 ok("every segment shorter than the setup minimum: it adapts and says so (" + JSON.stringify(dm) + ")", dm && dm.min > 0 && dm.min < 1.3 && /shorter|minimum/i.test(String(dm.note || "")));
 console.log(FAILS ? ("FAILS=" + FAILS) : "ALL OK");
 process.exit(0);
})();
