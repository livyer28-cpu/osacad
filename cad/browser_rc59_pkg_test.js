/* RC59 part B: .osacad package round trip over a stub phone bridge; (1) running a LISP no longer cancels an armed design pick with a visible "pick cancelled" (his DIMALL report);
   (2) the idle rail is readable over dense linework; (3) photo notes + .osacad package round trip; (4) the single
   keyboard card answers real taps. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
(async () => {
 const PROF = "/tmp/prof_r59_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21164", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21164/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const tp = (t, x, y) => send("Input.dispatchTouchEvent", { type: t, touchPoints: t === "touchEnd" ? [] : [{ x, y, id: 1 }] });
 const tapAt = async (x, y) => { await tp("touchStart", x, y); await sleep(60); await tp("touchEnd", x, y); };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__NOSIGN=1;" });
 await send("Page.navigate", { url: URL }); await sleep(900);
 await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));1");
 await send("Page.navigate", { url: URL }); await sleep(1000);
 await E("__lz('engine');setLang('ar');1");
 await E("window.confirm=()=>false;window.alert=()=>{};1");

 // stub phone bridge, then a photo note placed the way the panel tap would store it
 await E("window.AndroidBridge={_f:{},_ph:{},saveB64:function(n,b){this._f[n]=b;return 'saved to stub';},shareLast:function(){},photoSave:function(id,b){if(this._ph[id])return 'err:exists';this._ph[id]=b;return 'saved';},photoB64:function(id){return this._ph[id]||'';},photoDelete:function(id){delete this._ph[id];return 'deleted';},voiceB64:function(){return '';},voicePut:function(){return 'saved';}};1");
 await E("AndroidBridge.photoSave('pT1', btoa('JPEGDATA1')); pnotesSave([{id:'pT1',p:[2,2],text:'',date:'2026-12-07'}]);1");
 // draw two entities and a task pin, then export the package
 await E("document.getElementById('cmd').value='LINE 0,0 10,10';runCmd();document.getElementById('cmd').value='CIRCLE 5,5 2';runCmd();1"); await sleep(400);
 await E("pinsSave([{p:[1,1],text:'مهمة',date:'2026-12-07',done:false}]);1");
 ok("package export saved one .osacad file", (await E("osaExport();Object.keys(AndroidBridge._f).filter(n=>/\\.osacad$/.test(n)).length")) === 1);
 const zr = JSON.parse(await E("(()=>{const n=Object.keys(AndroidBridge._f).find(x=>/\\.osacad$/.test(x));const u=b64ToU8(AndroidBridge._f[n]);const z=CAD.zipRead(u);const man=JSON.parse(new TextDecoder().decode(z['manifest.json']));const st=JSON.parse(new TextDecoder().decode(z['drawing.json']));return JSON.stringify({names:Object.keys(z).sort(),fmt:man.format,ver:man.version,units:man.units,order:man.order,datum:man.datum,ents:st.e.length,pins:man.counts.pins,photos:man.counts.photos,ph:!!z['photos/pT1.jpg']})})()"));
 ok("package contents: manifest+drawing+pins+pnotes+photo (" + zr.names.join(",") + ")", zr.fmt === "osacad" && zr.ver === 1 && zr.ents === 2 && zr.pins === 1 && zr.photos === 1 && zr.ph === true);
 ok("manifest states units, order and datum explicitly", zr.units.length > 4 && zr.order === "x,y" && zr.datum.length > 4);
 // import it back over an empty doc and check everything lands
 await E("doc.ents=[];doc.raw=[];pinsSave([]);pnotesSave([]);delete AndroidBridge._ph['pT1'];1");
 await E("(()=>{const n=Object.keys(AndroidBridge._f).find(x=>/\\.osacad$/.test(x));const u=b64ToU8(AndroidBridge._f[n]);openOsa(new File([u],n));1})()"); await sleep(600);
 ok("import restored the drawing", (await E("doc.ents.length")) === 2);
 ok("import restored the task pin", (await E("pinsLoad().length")) === 1);
 ok("import restored the photo note and its bytes", (await E("pnotesLoad().length===1 && AndroidBridge.photoB64('pT1')===btoa('JPEGDATA1')")) === true);
 // a corrupt package is refused with the Arabic error, doc untouched
 await E("(()=>{const n=Object.keys(AndroidBridge._f).find(x=>/\\.osacad$/.test(x));const u=b64ToU8(AndroidBridge._f[n]);const nl=new DataView(u.buffer).getUint16(26,true);u[30+nl+5]^=0xff;window.__badf=new File([u],'bad.osacad');1})()");
 await E("openOsa(window.__badf);1"); await sleep(400);
 ok("corrupt package refused with a clear message", /مش سليم/.test(String(await E("document.getElementById('msg').textContent"))));
 ok("doc untouched after the corrupt package", (await E("doc.ents.length")) === 2);

 ch.kill(); console.log("failures=" + FAILS); process.exit(FAILS ? 1 : 0)})();
