// Sokkia SDR33: the delivered reader/writer inside the page, the .sdr/.raw import path into the drawing, and the
// SDR33 export form. The reader's own rules are respected: no invented header/JOB options, no Arabic in fixed fields.
const { spawn } = require("child_process"); const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21900 + (process.pid % 300);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profsdr_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  const ok = (n, c, x) => { console.log((c ? "PASS " : "FAIL ") + n + (x ? " :: " + String(x).slice(0, 400) : "")); if (!c) process.exitCode = 1; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);
  await E("(function(){const b=[...document.querySelectorAll('*')].filter(e=>/^(تمام|بعدين|تم)$/.test((e.textContent||'').trim())&&e.children.length===0&&e.getBoundingClientRect().width>0);b.forEach(t=>{try{(t.closest('button,.btn')||t).click()}catch(e){}});return 1})()"); await sleep(300);

  ok("the SDR module is in the page", (await E("typeof OsaSDR === 'object' && typeof OsaSDR.parseSDR === 'function' && typeof OsaSDR.exportSDR === 'function'")) === true);

  const OPTS = `{version:'SDR33 V04-04.30',sessionName:'SITE-01',header:{serialNumber:'42',dateTime:'12-Dec-26 19:00',angleUnit:'1',distanceUnit:'1',pressureUnit:'1',temperatureUnit:'1',coordinatePrompt:'1',angleDirection:'1'},job:{pointIdType:'1',includeElevation:'2',atmosphereCorrection:'1',curvatureRefractionCorrection:'1',refractiveConstant:'1',seaLevelCorrection:'1'}}`;
  const round = await E("(function(){const pts=[{no:'1',e:500000.5,n:3200000.25,z:12.5,desc:'BM',code:'TP'},{no:'2',e:500010,n:3200010,z:null,desc:'',code:'TP'}];const r=OsaSDR.exportSDR(pts," + OPTS + ");if(!r.ok)return 'EXPORT FAILED '+r.errors.join('|');const b=OsaSDR.parseSDR(r.text);return JSON.stringify({ok:r.ok,lines:r.text.split('\\r\\n').length,stx:r.text.charCodeAt(0)===2,etx:r.text.indexOf('\\x03')>0,p:b.points.length,p0:b.points[0],z2:b.points[1].z,check:b.checksum===r.checksum})})()");
  const R = JSON.parse(String(round));
  ok("export then parse returns the same values", R.ok && R.p === 2 && R.p0.e === 500000.5 && R.p0.n === 3200000.25 && R.p0.z === 12.5 && R.z2 === null, round);
  ok("the file carries STX, ETX and a matching checksum", R.stx && R.etx && R.check, JSON.stringify({ stx: R.stx, etx: R.etx, check: R.check }));

  // import through the real picker path with a .sdr name
  const sdrText = await E("(function(){return OsaSDR.exportSDR([{no:'101',e:-250.75,n:1000.5,z:8.25,desc:'P1',code:'TP'},{no:'102',e:-240,n:1010,z:9,desc:'P2',code:'TP'}]," + OPTS + ").text})()");
  const imp = await E("(async function(){const f=new File([" + JSON.stringify(String(sdrText)) + "],'site.sdr',{type:'text/plain'});const before=doc.ents.length;openPicked(f);await new Promise(r=>setTimeout(r,700));const sheet=document.getElementById('sdrc');const txt=sheet?sheet.textContent:'';const b=document.getElementById('sdrc_ok');if(b)b.click();await new Promise(r=>setTimeout(r,400));const pts=doc.ents.filter(e=>e.t==='POINT');return JSON.stringify({sheet:!!sheet,txt:txt.slice(0,200),added:doc.ents.length-before,pts:pts.length,p0:pts[0]?{p:pts[0].p,z:pts[0].z}:null})})()");
  const I = JSON.parse(String(imp));
  ok("a .sdr file opens the SDR sheet with the counts", I.sheet && /نقطة/.test(I.txt), I.txt);
  ok("the points enter the drawing with their own coordinates", I.added === 2 && I.p0.p[0] === -250.75 && I.p0.p[1] === 1000.5 && I.p0.z === 8.25, JSON.stringify(I.p0));

  // damaged + unknown records still import the valid points, with warnings
  const bad = await E("(async function(){const t='\\x02\\r\\n00NM'+'SDR33 V04-04.30'.padEnd(16)+'0042'+'12-Dec-26 19:00 '.padEnd(16)+'11111'+'1'+'\\r\\n'+'99XX junk record here\\r\\n'+'this line is broken\\r\\n08TP'+'201'.padEnd(16)+'1000.000'.padEnd(16)+'-250.000'.padEnd(16)+'7.500'.padEnd(16)+'PT1'.padEnd(16)+'\\r\\n\\x03'+'00000\\r\\n';const f=new File([t],'broken.raw',{type:'text/plain'});doc.ents.length=0;openPicked(f);await new Promise(r=>setTimeout(r,700));const sheet=document.getElementById('sdrc');const txt=sheet?sheet.textContent:'';const b=document.getElementById('sdrc_ok');if(b)b.click();await new Promise(r=>setTimeout(r,300));return JSON.stringify({txt:txt.slice(0,400),pts:doc.ents.filter(e=>e.t==='POINT').length})})()");
  const B = JSON.parse(String(bad));
  ok("a damaged line and an unknown record warn but do not stop the valid point", B.pts === 1 && /تالف|غير معروفة/.test(B.txt), B.txt);

  // export form
  const form = await E("(function(){APP.ACT.survey();const b=document.getElementById('sp_sdrx');if(!b)return 'no button';b.click();const f=document.getElementById('sdrx');if(!f)return 'no form';const ids=[...f.querySelectorAll('input,select')].map(x=>x.id);return JSON.stringify({ids:ids,n:ids.length})})()");
  const F = JSON.parse(String(form));
  ok("the panel opens the SDR33 export form with every option", F.n >= 15 && F.ids.indexOf('sx_cp') > 0 && F.ids.indexOf('sx_ad') > 0, JSON.stringify(F.ids));
  const ex = await E("(function(){window.__dl=null;window.dl=function(n,t){window.__dl={n:n,t:String(t)};};document.getElementById('sx_ses').value='SITE-9';document.getElementById('sx_ver').value='SDR33 V04-04.30';document.getElementById('sx_go').click();const d=window.__dl;if(!d)return JSON.stringify({msg:document.getElementById('sx_msg').textContent});const b=OsaSDR.parseSDR(d.t);return JSON.stringify({name:d.n,len:d.t.length,p:b.points.length,first:b.points[0],hdr:b.header.version,msg:document.getElementById('sx_msg').textContent})})()");
  const X = JSON.parse(String(ex));
  ok("the export writes a file the reader reads back", X.p === 1 && X.hdr === 'SDR33 V04-04.30' && /\.sdr$/.test(String(X.name)) && X.first.e === -250 && X.first.z === 7.5, String(ex));
  const arabic = await E("(function(){window.__dl=null;document.getElementById('sx_ses').value='موقع';document.getElementById('sx_go').click();return JSON.stringify({dl:!!window.__dl,msg:document.getElementById('sx_msg').textContent.slice(0,160)})})()");
  const A = JSON.parse(String(arabic));
  ok("an Arabic session name is refused, not written", !A.dl && /مرفوض/.test(A.msg), String(arabic));

  const shot = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/downloads/sdr-export.png", Buffer.from(shot.result.data, "base64"));
  await E("(function(){const c=document.getElementById('sx_cx');if(c)c.click();return 1})()"); await sleep(300);
  const shot2 = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/downloads/sdr-panel.png", Buffer.from(shot2.result.data, "base64"));
  ok("no page errors", errs.length === 0, errs.slice(0, 2).join(" | "));
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
