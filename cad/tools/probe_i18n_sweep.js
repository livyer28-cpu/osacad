/* 0.31.358: the raw-key sweep. Every tool id has a hint in all three languages, the three missing screen keys exist,
   French has nothing missing that English has, and no JavaScript is left as text in the body.
   On 0.31.357: 17 hint keys missing in all three, rooms/room missing, planSkip missing in en and fr, 26 French keys
   missing, and two raw-JS text nodes in the body. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_i18n_" + process.pid, sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = "file://" + __dirname + "/../cad.html";
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21101", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21101/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value; };
  const J = async e => { const v = await E("JSON.stringify(" + e + ")"); try { return JSON.parse(v); } catch (e2) { return null; } };
  let fail = 0, pass = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (c) pass++; else fail++; };
  setTimeout(() => { console.log("FAIL timeout"); process.exit(1); }, 110000);
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: URL + "?v=" + Date.now() }); await sleep(3400);
  for (let i = 0; i < 40 && (await E("!!document.getElementById('bootov')")); i++) await sleep(250);

  const tools = ["to3d", "formwork", "join", "array", "erase", "explode", "ifc", "pdfimport", "convert", "survey", "stake", "wallqty", "qtytable", "v3d", "takeoff", "boq", "rebar"];
  const missing = await J("(function(){const L=['ar','en','fr'],T=" + JSON.stringify(tools) + ",o=[];L.forEach(function(l){T.forEach(function(t){if(!I18N[l]['hint_'+t])o.push(l+':hint_'+t);});});return o;})()");
  ok("all 17 tool ids have a hint in ar, en and fr" + (missing && missing.length ? " (missing " + missing.length + ")" : ""), Array.isArray(missing) && missing.length === 0);
  const arHint = await E("I18N.ar['hint_to3d']");
  ok("the 3D hint is Arabic, not a key or English (\"" + String(arHint).slice(0, 40) + "...\")", /[\u0600-\u06FF]/.test(String(arHint)) && !/hint_/.test(String(arHint)));

  const three = await J("[I18N.ar.rooms,I18N.ar.room,I18N.en.planSkip,I18N.fr.planSkip]");
  ok("rooms and room are Arabic and planSkip exists in en and fr (" + JSON.stringify(three) + ")", three && three[0] === "غرف" && three[1] === "غرفة" && !!three[2] && !!three[3]);

  const missFr = await J("(function(){var o=[];Object.keys(I18N.en).forEach(function(k){if(I18N.fr[k]==null)o.push(k);});return o;})()");
  const missAr = await J("(function(){var o=[];Object.keys(I18N.en).forEach(function(k){if(I18N.ar[k]==null)o.push(k);});return o;})()");
  ok("French is missing nothing English has" + (missFr && missFr.length ? " (" + missFr.slice(0, 6).join(", ") + ")" : ""), Array.isArray(missFr) && missFr.length === 0);
  ok("Arabic is missing nothing English has" + (missAr && missAr.length ? " (" + missAr.slice(0, 6).join(", ") + ")" : ""), Array.isArray(missAr) && missAr.length === 0);

  const txt = await E("document.body.innerText");
  ok("no raw JavaScript is left as text in the body", !/Object\.assign\(I18N/.test(txt) && !/noble-ed25519/.test(txt) && !/function\s*\(/.test(txt));
  const stray = await J("(function(){var o=[];var w=function(n){for(var i=0;i<n.childNodes.length;i++){var c=n.childNodes[i];if(c.nodeType===3&&c.textContent.length>200&&c.parentElement&&c.parentElement.tagName!=='STYLE')o.push(c.textContent.slice(0,50));else if(c.nodeType===1&&c.tagName!=='SCRIPT'&&c.tagName!=='STYLE')w(c);}};w(document.body);return o;})()");
  ok("no stray text node holds code" + (stray && stray.length ? " (" + JSON.stringify(stray).slice(0, 80) + ")" : ""), Array.isArray(stray) && stray.length === 0);

  /* what he actually sees: pick the 3D tool and read the command strip */
  await E("setLang('ar'); try{APP.setTool('to3d');}catch(e){} 1"); await sleep(300);
  const strip = await E("(function(){var s=document.getElementById('cmdstrip_t')||document.getElementById('msg');return s?String(s.textContent):'';})()");
  ok("the strip shows the Arabic hint, not the key (\"" + String(strip).slice(0, 60) + "\")", /[\u0600-\u06FF]/.test(String(strip)) && !/hint_to3d/.test(String(strip)));
  /* every hint must fit the strip at the width it renders: the strip shows "name - hint" and cuts with an ellipsis
     when it does not fit, which reads as broken rather than sparse. scrollWidth > clientWidth is that cut. */
  const over = [];
  /* two phone widths: 360 is the narrow one, and it is the real test - the strip is the window minus the close button */
  for (const VW of [412, 360]) {
  await send("Emulation.setDeviceMetricsOverride", { width: VW, height: 860, deviceScaleFactor: 2, mobile: true }); await sleep(250);
  for (const L of ["ar", "en", "fr"]) {
    await E("setLang('" + L + "');1"); await sleep(120);
    for (const tid of tools) {
      /* the strip itself, at the width it renders: same node, same CSS, same "name - hint" line cmdStripSync builds.
         Two measures, because scrollWidth alone stays clamped at clientWidth on some engines: the range width is the
         text's own width, and an ellipsis character in the label is the cut he actually saw. */
      const m = await J("(function(){ var s=document.getElementById('cmdstrip'), e=document.getElementById('cmdstrip_t'); if(!s||!e) return null; s.classList.add('on'); e.textContent = t('" + tid + "') + ' \\u2014 ' + t('hint_" + tid + "'); var rg=document.createRange(); rg.selectNodeContents(e); var w=rg.getBoundingClientRect().width; return { sw:e.scrollWidth, cw:e.clientWidth, w:Math.round(w), txt:String(e.textContent) }; })()");
      if (!m) { over.push(L + ":" + tid + " (no strip)"); continue; }
      var widest = Math.max(m.sw, m.w);
      if (widest > m.cw + 1 || /\\u2026/.test(m.txt)) over.push(VW + "px " + L + ":" + tid + " +" + Math.round(widest - m.cw) + "px");
    }
  }
  }
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true }); await sleep(150);
  ok("every hint fits the strip in all three languages" + (over.length ? " (over: " + over.join(", ") + ")" : ""), over.length === 0);
  await E("setLang('ar');1"); await sleep(120);
  const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/i18n_strip.png", Buffer.from(r.result.data, "base64"));
  console.log("---- " + pass + " pass, " + fail + " fail");
  try { ws.close(); } catch (e) { } try { ch.kill(); } catch (e) { }
  try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
