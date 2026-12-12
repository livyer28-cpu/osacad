/* RC42: share the WHOLE drawing as a DXF FILE via the same share mechanism as the measure
   share image (AndroidBridge.saveB64 + shareLast), with a correct .dxf name (also when the
   open drawing came from a DWG) and the loss-labeling flow of saveDXF (entity types not
   exported are listed before proceeding). DXF output only; no DWG write is claimed.
   The measure share-image buttons are unchanged. Java side: shareLast now maps .dxf to
   application/dxf (was octet-stream) - compiled, not run on Android. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_r42_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21196", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21196/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (m2, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m2, params: p })) });
 const ev = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2.625, mobile: true });
 const boot = async () => { await send("Page.navigate", { url: URL }); await sleep(900) };
 await boot(); await ev("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await boot(); await ev('setLang("en")'); await boot();
 await ev("window.__err=null;window.addEventListener('error',e2=>{window.__err=String(e2.message)});1");

 // menu + registry placement
 const fg = await ev("DOCK_BASE.find(g=>g[0]==='file')[2].join(',')");
 ok("file dock menu: sharedxf right after save", /\bsave,sharedxf\b/.test(fg));
 ok("FILEIDS includes sharedxf", (await ev("FILEIDS.includes('sharedxf')")) === true);
 ok("ACT.sharedxf is a function", (await ev("typeof ACT.sharedxf")) === "function");
 ok("labels ar/en/fr", (await ev("[I18N.ar.sharedxf,I18N.en.sharedxf,I18N.fr.sharedxf].join('|')")) === "مشاركة DXF|Share DXF|Partager DXF");

 // bridge capture
 await ev("window.__cap=null;window.__NOSIGN=1;window.AndroidBridge={saveB64:(n,b)=>{window.__cap={n,b};return 'saved to /x/'+n},shareLast:(n)=>{window.__cap.shared=n;return 'share sheet requested'}};1");

 // drawing that came from a DWG: name must switch to .dxf, content is a real DXF
 await ev("APP.doc.ents.length=0;APP.doc.loss=[];APP.doc.push();fname='villa.dwg';APP.doc.line([0,0],[10,0]);APP.doc.text([1,1],2,'سلام');draw();1");
 await ev("document.getElementById('msg').textContent='';shareDXFfile();1");
 let cap = JSON.parse(await ev("JSON.stringify(window.__cap)"));
 ok("DWG-origin share saves villa.dxf", cap && cap.n === "villa.dxf");
 const dxf = cap ? Buffer.from(cap.b, "base64").toString("utf8") : "";
 ok("shared payload is a DXF (SECTION/EOF)", /^0\nSECTION\n/.test(dxf) && /EOF\s*$/.test(dxf));
 ok("DXF carries the LINE", /\nLINE\n/.test(dxf));
 ok("Arabic text written ASCII-safe (\\U+ escapes)", dxf.indexOf("\\U+0633") !== -1 && !/[^\x00-\x7f]/.test(dxf));
 ok("shareLast called with the .dxf name", cap && cap.shared === "villa.dxf");
 ok("user told the saved name", (await ev("document.getElementById('msg').textContent")).indexOf("villa.dxf") !== -1);

 // loss labeling: import-loss drawing asks, listing what is not exported, before sharing
 await ev("window.__cap=null;window.__ask=null;window.confirm=m=>{window.__ask=m;return false};APP.doc.loss=['SPLINE kept verbatim but cannot be edited here, it may depend on unsupported data'];shareDXFfile();1");
 cap = JSON.parse(await ev("JSON.stringify(window.__cap)"));
 ok("loss: nothing saved when user declines", cap === null);
 const ask = await ev("window.__ask");
 ok("loss: prompt labels the unexported entity type", typeof ask === "string" && ask.indexOf("SPLINE") !== -1);
 await ev("window.confirm=()=>true;shareDXFfile();1");
 cap = JSON.parse(await ev("JSON.stringify(window.__cap)"));
 ok("loss: accept shares a reduced DXF", cap && cap.n === "villa.dxf" && /^0\nSECTION\n/.test(Buffer.from(cap.b, "base64").toString("utf8")));

 // measure share-image buttons unchanged
 ok("measure share image still wired", (await ev("measShare.toString().indexOf('measure.png')!==-1")) === true);
 await ev("APP.setTool('DIST');1"); await sleep(150);
 ok("fab_share still offered for DIST", (await ev("!!document.getElementById('fab_share')")) === true);
 ok("no page errors", (await ev("window.__err")) === null);

 log.forEach(l => console.log(l)); console.log("page-error:", await ev("window.__err"));
 ch.kill(); try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 }); } catch (e) {}
})();
