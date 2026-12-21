// Evidence probe for the seven items of the 12/12 batch, run against the shipped 0.31.258 page.
// Each item is driven through the app's own functions and the screen is captured; numbers are read from the
// document itself, never assumed.
const { spawn } = require("child_process");
const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 41600 + (process.pid % 200);
const OUT = "/tmp/pdfshots_ev";
fs.mkdirSync(OUT, { recursive: true });
const PDFB64 = fs.existsSync("/tmp/test.pdf") ? fs.readFileSync("/tmp/test.pdf").toString("base64") : "";

(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/ev_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 80; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").split("\n")[0]; return r.result ? r.result.value : undefined; };
  const shot = async f => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(OUT + "/" + f, Buffer.from(r.result.data, "base64")); };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file:///tmp/osacad-new/cad/cad.html" }); await sleep(2800);
  const fix = await E(`(function(){ try{ doc.ents.length=0; doc.raw=[];
    doc.line([0,0],[4000,0]); doc.line([4000,0],[4000,3000]); doc.line([4000,3000],[0,3000]); doc.line([0,3000],[0,0]);
    doc.circle([2000,1500],700); fit(1); draw(true); return doc.ents.length; }catch(e){ return 'EXC '+e.message; } })()`);
  const R = { ver: await E("(window.OSACAD_VER||'')"), fixture: fix };

  // ---- item 5a: typed length and angle (manual entry of distance + angle)
  await E("setTool('LINE')"); await sleep(300);
  await E(`(function(){ const i=document.getElementById('cmd'); i.value='0,0'; runCmd(); return 1; })()`); await sleep(300);
  await E(`(function(){ const i=document.getElementById('cmd'); i.value='3000'; runCmd(); return 1; })()`); await sleep(300);
  await E(`(function(){ const i=document.getElementById('cmd'); i.value=''; runCmd(); return 1; })()`); await sleep(350);
  const afterLen = await E(`(function(){ const e=doc.ents[doc.ents.length-1]; return JSON.stringify(e && e.t==='LINE' ? {a:e.a,b:e.b} : null); })()`);
  R.typedLength = afterLen;
  await shot("item5-length.png");
  await E("setTool('LINE')"); await sleep(200);
  await E(`(function(){ const i=document.getElementById('cmd'); i.value='0,0'; runCmd(); return 1; })()`); await sleep(250);
  await E(`(function(){ const i=document.getElementById('cmd'); i.value='@2000<30'; runCmd(); return 1; })()`); await sleep(300);
  R.typedPolar = await E(`(function(){ const e=doc.ents[doc.ents.length-1]; return JSON.stringify(e && e.t==='LINE' ? {a:e.a,b:e.b} : null); })()`);
  await shot("item5-polar.png");
  R.typedPolarPrompt = await E(`(function(){ const m=document.getElementById('msg'); return m?m.textContent.trim():''; })()`);

  // ---- item 3: export name dialog, prefilled from the layer
  R.expDlg = await E(`(function(){ try { askExportName('dxf', function(){}); return 'opened'; } catch(e){ return 'EXC '+e.message; } })()`);
  await sleep(500);
  R.expDlgInput = await E(`(function(){ const w=document.getElementById('wiz'); if(!w) return 'no wizard'; const i=w.querySelector('input'); return JSON.stringify({ value: i?i.value:'', editable: i?!(i.readOnly||i.disabled):false, title:(w.querySelector('h2')||{}).textContent||'', hint:(w.querySelector('.wnote')||{}).textContent||'' }); })()`);
  await shot("item3-exportname.png");
  await E(`(function(){ const w=document.getElementById('wiz'); if(w) w.remove(); return 1; })()`);

  // ---- item 2: the exports list, and the save confirmation wording
  R.exportLabels = await E(`(function(){ try { const i=I18N.ar; return JSON.stringify({ saved: i.b_saved, list: (t('savedwg')||'') + ' / ' + (t('b_svlist')||''), hasOld: Object.values(i).some(v=>typeof v==='string' && v.indexOf('المحفوظات')>=0) }); } catch(e){ return 'EXC '+e.message; } })()`);
  await E(`(function(){ try{ document.getElementById('b_svlist').click(); }catch(e){} return 1; })()`); await sleep(900);
  await shot("item2-exports.png");
  R.exportsPanel = await E(`(function(){ const el=[...document.querySelectorAll('div')].filter(d=>d.id&&d.id!=='pop'&&/sv|saved|export/i.test(d.id)).map(d=>d.id); const txt=(document.body.innerText||'').slice(0,0); return JSON.stringify(el); })()`);
  await E(`(function(){ try{ closeFly&&closeFly(); }catch(e){} const w=document.querySelector('.wiz'); if(w&&w.id!=='wiz') w.remove(); return 1; })()`);

  // ---- item 4: the rail and its side alternative
  await E(`(function(){ try{ closePop(); }catch(e){} return 1; })()`); await sleep(300);
  R.rail = await E(`(function(){ document.body.classList.add('rshow'); const r=document.getElementById('railbar'); const b=document.getElementById('railswap')||[...document.querySelectorAll('button')].find(x=>(x.getAttribute('aria-label')||'').indexOf('تبديل')>=0); const cs=r?getComputedStyle(r):null;
    return JSON.stringify({ rail: !!r, visible: cs?cs.display+'/'+cs.visibility+'/'+cs.opacity:'', rect: r?JSON.stringify(r.getBoundingClientRect().toJSON?r.getBoundingClientRect().toJSON():{}):'', side: document.body.className, swapBtn: b?b.textContent.trim():'' }); })()`);
  await shot("item4-rail-right.png");
  await E(`(function(){ const b=document.getElementById('railswap')||[...document.querySelectorAll('button')].find(x=>(x.getAttribute('aria-label')||'').indexOf('تبديل')>=0); if(b){b.click(); return 'clicked';} return 'nobtn'; })()`);
  await sleep(600); await shot("item4-rail-left.png");
  R.railAfterSwap = await E(`(function(){ return document.body.className; })()`);

  // ---- item 7: LISP layer picker before running
  R.lispPick = await E(`(function(){ try { const p=lispLayerPick('SCAF'); return 'opened ' + (typeof p); } catch(e){ return 'EXC '+e.message; } })()`);
  await sleep(900);
  R.lispPickDom = await E(`(function(){ const w=document.getElementById('layerspick')||document.getElementById('lisp_pick')||document.querySelector('.wiz'); if(!w) return 'no picker'; return JSON.stringify({ id:w.id, text:(w.innerText||'').replace(/\\s+/g,' ').slice(0,220) }); })()`);
  await shot("item7-lisppick.png");
  await E(`(function(){ const b=document.getElementById('lisp_pick_cancel')||document.getElementById('lisp_pick_no'); if(b) b.click(); const w=document.querySelector('.wiz'); if(w) w.remove(); return 1; })()`);

  // ---- item 1: PDF import, end to end
  if (PDFB64) {
    const pdfRes = await E(`(async function(){ try {
      const b64 = ${JSON.stringify(PDFB64)};
      const bin = atob(b64); const u8 = new Uint8Array(bin.length); for (let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
      const f = new File([u8], 'test.pdf', { type: 'application/pdf' });
      const before = doc.ents.length;
      pdfImportOpen(f);
      const mod = (typeof PDFIMPORT === 'undefined') ? 'undefined' : 'loaded';
      await new Promise(r=>setTimeout(r,11000));
      const m = document.getElementById('msg');
      return JSON.stringify({ before, after: doc.ents.length, mod, msg: m?(m.textContent||'').replace(/\\s+/g,' ').slice(0,240):'' });
    } catch(e){ return 'EXC '+e.message; } })()`);
    R.pdf = pdfRes; await sleep(400); await shot("item1-pdf.png");
  }
  R.deviceSmooth = "not measurable here: headless Chrome on this machine, not his phone";
  console.log(JSON.stringify(R, null, 1));
  ws.close(); ch.kill(); process.exit(0);
})().catch(e => { console.log("ERR " + e.message); process.exit(1); });
