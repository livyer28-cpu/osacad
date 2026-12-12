// Needs DWG_BUNDLE (path to dwgwasm.js) and DWG_FIXTURES (dir with example_*.dwg). Without them: SKIP, not a pass.
const { spawn } = require("child_process"), fs = require("fs"), path = require("path");
if (!process.env.DWG_BUNDLE || !process.env.DWG_FIXTURES) { console.log("SKIP browser_dimension_test (set DWG_BUNDLE and DWG_FIXTURES)"); process.exit(0); }
const PROF = "/tmp/prof_dim_"+process.pid, URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms)); fs.rmSync(PROF, { recursive: true, force: true });
const WASM = path.join(__dirname, "dwgwasm.js"); fs.copyFileSync(process.env.DWG_BUNDLE, WASM);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21014", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21014/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value; };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync((process.env.SHOTDIR || "/tmp/") + n, Buffer.from(r.result.data, "base64")); };
  let fail = 0, pass = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (c) pass++; else fail++; };
  const prof = "localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))";
  await send("Page.navigate", { url: URL }); await sleep(800); await E(prof); await send("Page.navigate", { url: URL }); await sleep(800); await E(prof); await send("Page.navigate", { url: URL }); await sleep(800); await E('setLang("en")');
  await E("APP.doc.cmd('LINE 0,0 5,0');APP.doc.cmd('LINE 5,0 5,5');APP.draw();window.confirm=()=>true;1");
  const msg = () => E("document.getElementById('msg').textContent");
  const openB64 = async (name, b64, wait) => { await E("(()=>{const b=Uint8Array.from(atob(" + JSON.stringify(b64) + "),c=>c.charCodeAt(0));const f=new File([b]," + JSON.stringify(name) + ");document.getElementById('file').onchange({target:{files:[f],value:''}})})()"); for (let i = 0; i < (wait || 60); i++) { await sleep(500); const m = await msg(); if (!/Reading DWG/.test(m)) return m; } return await msg(); };
  const fx = f => fs.readFileSync(path.join(process.env.DWG_FIXTURES, f)).toString("base64");
  const checks = { en: [/9 DIMENSION entities are kept in the DXF with their drawing blocks and dimension styles and are drawn here for viewing only \(not edited\)/, /attribute values on inserted blocks are not kept/, /text attachment point is not exposed/, /Dimension style values not carried/], ar: [/9 عنصر DIMENSION بيتحفظ في الـDXF مع بلوك الرسم/, /(خاصية|attribute).*مش محفوظة|تحذير من قارئ DWG/, /نقطة تثبيت نص البُعد/, /قيم نمط الأبعاد غير المنقولة/], fr: [/9 entités DIMENSION sont conservées dans le DXF/, /valeurs d.attributs sur les blocs insérés/, /point d'ancrage du texte de cote/, /Valeurs de style de cotation non reprises/] };
  for (const L of ["en", "ar", "fr"]) {
    await E("setLang('" + L + "')"); const m = await openB64("example_2018.dwg", fx("example_2018.dwg")); ok(L + ": file opened, message: " + m.slice(0, 90), /example_2018\.dwg/.test(m));
    const txt = await E("(document.getElementById('wiz')||{textContent:''}).textContent"); checks[L].forEach((re, i) => ok(L + ": details panel line " + (i + 1) + " is translated", re.test(txt)));
    if (L !== "en") { const leaks = L === "ar" ? txt.match(/\b[a-z]{3,}(?: [a-z]{3,}){2,}/g) : txt.match(/\b(?:the|are|is not|not carried|entities|values|inserted|written|warning|because|rotated|object class|unhandled)\b/g); ok(L + ": no English sentence anywhere in the whole details panel (technical names like ATTDEF, POINT, ISO-25 excepted): " + JSON.stringify((leaks || []).slice(0, 3)), !leaks); }
    ok(L + ": no untranslated English dimension line in the panel (non-en)", L === "en" || !/DIMENSION entities are kept|SOLID elevation|attachment point is not exposed|style values not carried|it is written as 0|every other Z value|not read from the file/.test(txt));
    ok(L + ": document keeps 9 DIMENSION records and 9 blocks, saved DXF blocked without allowLoss", (await E("APP.doc.raw.filter(r=>r.type==='DIMENSION').length")) === 9 && (await E("APP.doc.xraw.blocks.length")) === 9 && /DXF save blocked/.test(await E("(()=>{try{CAD.toDXF(APP.doc);return 'saved'}catch(e){return e.message}})()")));
    await E("(()=>{const w=document.getElementById('wiz');const el=[...w.querySelectorAll('div,li,p,span')].filter(e=>!e.children.length&&/DIMENSION|Z|DIM/.test(e.textContent)&&" + JSON.stringify(String(checks[L][0].source.slice(0, 6))) + ".length>0).find(e=>/DIMENSION/.test(e.textContent)&&/(4 |٤)/.test(e.textContent));if(el)el.scrollIntoView({block:'start'});return !!el})()");
    await sleep(300); await shot("osacad_dim_details_" + L + ".png"); await E("document.querySelector('#wiz .wbar button').click();1");
  }
  { await E("setLang('en')"); await openB64("example_2018.dwg", fx("example_2018.dwg")); const dx = await E("CAD.toDXF(APP.doc,{allowLoss:true})");
    ok("app save path: DXF text has 9 DIMENSION, 9 anonymous *D blocks and a DIMSTYLE table", (dx.match(/\n0\nDIMENSION\n/g) || []).length === 9 && (dx.match(/\n2\n\*D\d+\n70\n1\n/g) || []).length === 9 && /\n2\nDIMSTYLE\n/.test(dx));
    await E("autosave();1"); await send("Page.navigate", { url: URL }); await sleep(1200);
    ok("after autosave and reload the dimensions, blocks and styles are still there", (await E("APP.doc.raw.filter(r=>r.type==='DIMENSION').length")) === 9 && (await E("APP.doc.xraw&&APP.doc.xraw.blocks.length")) === 9 && (await E("APP.doc.xraw.dimstyles.length")) === 1);
    ok("reloaded document still writes the same DXF text", (await E("CAD.toDXF(APP.doc,{allowLoss:true})")) === dx);
    await E("APP.doc.cmd('LINE 0,0 5,0');APP.doc.cmd('UNDO');1"); ok("undo keeps dimension data", (await E("APP.doc.xraw&&APP.doc.xraw.blocks.length")) === 9); }
  ch.kill(); console.log(fail ? "FAIL " + fail : "ALL OK " + pass + " PASS"); process.exit(fail ? 1 : 0);
})().catch(e => { console.log("FAIL " + e.message); process.exit(1); });
