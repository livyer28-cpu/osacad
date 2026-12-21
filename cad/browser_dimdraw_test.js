// Fixture-independent: a DXF with a kept dimension is opened in the app and the dimension lines are drawn (pixel check).
const { spawn } = require("child_process"), fs = require("fs"), path = require("path");
const PROF = "/tmp/prof_dimdraw_"+process.pid, URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms)); fs.rmSync(PROF, { recursive: true, force: true });
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21013", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21013/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value; };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync((process.env.SHOTDIR || "/tmp/") + n, Buffer.from(r.result.data, "base64")); };
  let fail = 0, pass = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (c) pass++; else fail++; };
  const prof = "localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))";
  await send("Page.navigate", { url: URL }); await sleep(800); await E(prof); await send("Page.navigate", { url: URL }); await sleep(800); await E(prof); await send("Page.navigate", { url: URL }); await sleep(800); await E('setLang("en")');
  await E("window.confirm=()=>true;1"); setTimeout(() => { console.log("FAIL timeout"); process.exit(1); }, 60000);
  const C = require("./cadcore.js"); const mk = () => { const doc = new C.Doc(); doc.insunits = 4; doc.cmd("LINE 0,0 10,0"); doc.cmd("LINE 0,0 0,5");
    doc.raw = [{ type: "DIMENSION", pairs: [[0, "DIMENSION"], [5, "A1"], [100, "AcDbEntity"], [8, "0"], [100, "AcDbDimension"], [2, "*D1"], [10, "0"], [20, "-3"], [30, "0"], [11, "5"], [21, "-3"], [31, "0"], [70, "33"], [100, "AcDbAlignedDimension"], [13, "0"], [23, "0"], [33, "0"], [14, "10"], [24, "0"], [34, "0"], [3, "S1"]] }];
    const E = (t, p) => ({ type: t, pairs: [[0, t]].concat(p) });
    doc.xraw = { dimstyles: [{ name: "S1", pairs: [[0, "DIMSTYLE"], [2, "S1"], [70, "0"]] }], blocks: [{ name: "*D1", ents: [E("LINE", [[5, "B1"], [100, "AcDbEntity"], [8, "0"], [100, "AcDbLine"], [10, "0"], [20, "-3"], [11, "10"], [21, "-3"]]), E("MTEXT", [[5, "B2"], [100, "AcDbEntity"], [8, "0"], [100, "AcDbMText"], [10, "5"], [20, "-3"], [40, "1"], [1, "10.00"]])] }] };
    return C.toDXF(doc, { allowLoss: true }); };
  const dxf = mk(); fs.writeFileSync("/tmp/dimdraw.dxf", dxf);
  const px = () => E("(()=>{const c=document.getElementById('cv'),x=c.getContext('2d'),d=x.getImageData(0,0,c.width,c.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(Math.abs(d[i]-153)<6&&Math.abs(d[i+1]-204)<6&&d[i+2]>245&&d[i+3]>200)n++;return n})()");
  const open = async b64 => { await E("(()=>{const f=new File([" + JSON.stringify(dxf) + "],'dd.dxf');document.getElementById('file').onchange({target:{files:[f],value:''}})})()"); await sleep(1500); };
  await E("APP.doc.cmd('LINE 0,0 5,0');APP.draw();1"); const before = await px(); ok("no dimension colour pixels before opening", before === 0);
  await open(); await E("APP.draw();1"); await E("APP.fit();APP.draw();1"); await sleep(300);
  console.log('XR', await E('JSON.stringify(Object.keys(APP.doc.xraw||{}))'), await E('APP.doc.raw.length'));
  const after = await px(); ok("dimension lines/text drawn after opening a DXF with a kept dimension (" + after + " px)", after > 50);
  ok("dimension entity not editable: no ents added by it", (await E("APP.doc.ents.length")) === 2);
  const rt = await E("APP.doc.xraw&&APP.doc.xraw.blocks.length"); ok("kept block still present after open", rt === 1);
  const out = await E("CAD.toDXF(APP.doc,{allowLoss:true})"); fs.writeFileSync("/tmp/dimdraw_resaved.dxf", out);
  ok("saving after open writes the DIMENSION and its *D1 block again", /\n0\nDIMENSION\n/.test(out) && /\n2\n\*D1\n/.test(out));
  ok("app kept INSUNITS 4 after opening the DXF, re-save writes 4 not 6", (await E("APP.doc.insunits")) === 4 && /\$INSUNITS\n70\n4\n/.test(out));
  { const T = p => p.map(([a, b]) => a + "\n" + b).join("\n") + "\n";
    const sty = T([[0, "SECTION"], [2, "TABLES"], [0, "TABLE"], [2, "STYLE"], [70, 2], [0, "STYLE"], [2, "STANDARD"], [70, 0], [40, 0], [41, 1], [50, 0], [71, 0], [42, 2.5], [3, "txt"], [4, ""], [0, "STYLE"], [2, "ROMANS"], [70, 0], [40, 0], [41, 1], [50, 0], [71, 0], [42, 2.5], [3, "romans.shx"], [4, ""], [0, "ENDTAB"], [0, "ENDSEC"]]);
    const d2 = T([[0, "SECTION"], [2, "HEADER"], [9, "$INSUNITS"], [70, 4], [0, "ENDSEC"]]) + sty + T([[0, "SECTION"], [2, "ENTITIES"], [0, "TEXT"], [8, "0"], [10, 1], [20, 1], [30, 9], [40, 2], [1, "hello"], [7, "NOSUCH"], [0, "ELLIPSE"], [8, "0"], [10, 1], [20, 1], [30, 9], [11, 2], [21, 0], [31, 1], [40, 0.5], [41, 0], [42, 6.283185307], [0, "ENDSEC"], [0, "EOF"]]);
    var fullNotice = async () => { await E("document.getElementById('dxfdet').click();1"); await sleep(150); const t_ = await E("document.getElementById('msg').textContent+'\\n'+document.getElementById('wiz').textContent"); await E("document.getElementById('wiz').remove();1"); return t_; };
    for (const L of ["ar", "fr", "en"]) { await E("setLang('" + L + "')"); await E("(()=>{const f=new File([" + JSON.stringify(d2) + "],'st.dxf');document.getElementById('file').onchange({target:{files:[f],value:''}})})()"); await sleep(1500); await shot("notice_"+L+".png");
      const w = await fullNotice(); const re = { ar: /أنماط نص مستخدمة بس مش معرّفة[\s\S]*NOSUCH/, fr: /Styles de texte utilisés mais non définis[\s\S]*NOSUCH/, en: /Text styles used but not defined[\s\S]*NOSUCH/ }[L]; ok(L + ": text style loss is shown translated in the open message", re.test(w));
      const zr = { ar: /قطع ناقص محوره الرئيسي مائل/, fr: /Ellipse à grand axe incliné/, en: /Ellipse with a tilted major axis/ }[L]; ok(L + ": Z loss is shown translated", zr.test(w)); ok(L + ": the open notice always says other header/table settings are not carried", { ar: /HEADER والجداول\) مش بتتنقل/, fr: /HEADER et tables\) ne sont pas conservés|HEADER et tables/, en: /HEADER and tables\) are not carried/ }[L].test(w)); ok(L + ": units kept at 4 on this open", (await E("APP.doc.insunits")) === 4); }
    await E("setLang('en')"); }
  { const T2 = p => p.map(([a, b]) => a + "\n" + b).join("\n") + "\n";
    const d3 = T2([[0, "SECTION"], [2, "HEADER"], [9, "$INSUNITS"], [70, 4], [9, "$LUNITS"], [70, 2], [0, "ENDSEC"], [0, "SECTION"], [2, "TABLES"], [0, "TABLE"], [2, "STYLE"], [70, 2], [0, "STYLE"], [2, "STANDARD"], [70, 0], [40, 0], [41, 1], [50, 0], [71, 0], [42, 2.5], [3, "txt"], [4, ""], [0, "STYLE"], [2, "ROMANS"], [70, 0], [40, 0], [41, 0.8], [50, 15], [71, 0], [42, 2.5], [3, "romans.shx"], [4, ""], [0, "ENDTAB"], [0, "ENDSEC"], [0, "SECTION"], [2, "ENTITIES"], [0, "TEXT"], [8, "0"], [10, 1], [20, 1], [30, 9], [40, 2], [1, "kept"], [7, "ROMANS"], [0, "CIRCLE"], [8, "0"], [10, 3], [20, 3], [30, 3.5], [40, 1], [0, "ENDSEC"], [0, "EOF"]]);
    await E("setLang('ar')"); await E("(()=>{const f=new File([" + JSON.stringify(d3) + "],'keep.dxf');document.getElementById('file').onchange({target:{files:[f],value:''}})})()"); await sleep(1500);
    const w3 = await fullNotice(); ok("app: no style/Z warning when they are kept (" + w3.slice(0, 80) + ")", !/ROMANS|Z مش صفر|مش معرّفة/.test(w3) && /تحذيرات فقد: 0/.test(w3) && /HEADER والجداول/.test(w3));
    const o3 = await E("CAD.toDXF(APP.doc,{allowLoss:true})"); ok("app: re-save writes ROMANS record, TEXT style, TEXT Z 9, CIRCLE Z 3.5, LUNITS 2", /\n2\nROMANS\n[\s\S]*?3\nromans.shx/.test(o3) && /\n7\nROMANS\n/.test(o3) && /\n10\n1\n20\n1\n30\n9\n/.test(o3) && /\n30\n3.5\n/.test(o3) && /\$LUNITS\n70\n2\n/.test(o3));
    const ls = await E("(async function(){ const raw=await (async function(){ try{ var db=await new Promise(function(ok,no){var r=indexedDB.open('osacad',1); r.onupgradeneeded=function(){r.result.createObjectStore('auto')}; r.onsuccess=function(){ok(r.result)}; r.onerror=function(){no(r.error)}}); var v=await new Promise(function(ok,no){var q=db.transaction('auto').objectStore('auto').get('bldgen_cad'); q.onsuccess=function(){ok(q.result)}; q.onerror=function(){no(q.error)}}); db.close(); return v; }catch(e){ return null; } })(); const a=JSON.parse(raw||'{}'); return JSON.stringify([a.ts&&Object.keys(a.ts),a.hv]); })()"); ok("app: autosave carries the styles and header variables " + ls, /ROMANS/.test(ls) && /LUNITS/.test(ls));
    await shot("kept_ar.png"); await E("setLang('en')"); }
  await shot("dimdraw.png");
  console.log(fail ? "FAILED " + fail : "ALL PASS " + pass); ch.kill(); process.exit(fail ? 1 : 0);
})();
