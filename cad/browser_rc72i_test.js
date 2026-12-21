// The product name is Latin "OSACAD" (his instruction: «الاسم ميكونش عربى»); the editions are OSACAD Pro / Fast / Lite.
// RC72i About screen, on the owner's instruction: one line, «© جميع الحقوق محفوظة لOSACAD», nothing else.
// No Autodesk paragraph, no third-party essay, no icon line, no estimate line, no remote-status line, no stop switch.
// The GPL licence text and the NOTICE stay inside the package at licenses/ (the DWG library is GPL) but are never
// shown on a screen. The same screen ships in the full app and in the Fast build.
const { spawn } = require("child_process"), fs = require("fs"), path = require("path");
const PROF = "/tmp/prof_i_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const CAD = process.env.CADFILE || (__dirname + "/cad.html"), URL = "file://" + CAD, sleep = ms => new Promise(r => setTimeout(r, ms));
const COPY = { ar: "© جميع الحقوق محفوظة لOSACAD.\nالتطبيق مرخّص للاستخدام على الجهاز اللي اتثبت عليه، والترخيص مش قابل للتحويل.\nممنوع نسخ التطبيق أو إعادة توزيعه أو بيعه أو تأجيره أو تغيير اسمه أو شعاره، وممنوع استخدامه تجاريًا بدون إذن كتابي من OSACAD.\nالتطبيق بيتقدّم زي ما هو، وOSACAD مش مسؤولة عن أي خسارة أو نتائج مترتبة على الكميات والقياسات.\nأي مخالفة للشروط دي بتلغي الترخيص ووقف الاستخدام.", en: "© All rights reserved, OSACAD.\nThe app is licensed for use on the device it was installed on, and the licence is not transferable.\nCopying, redistributing, selling, renting out the app, or changing its name or logo is not allowed, and commercial use needs written permission from OSACAD.\nThe app is provided as it is, and OSACAD is not liable for any loss or result arising from the quantities and measurements.\nAny breach of these terms cancels the licence and stops the use.", fr: "© Tous droits réservés, OSACAD.\nL'application est sous licence pour l'appareil sur lequel elle a été installée, et la licence n'est pas transférable.\nLa copie, la redistribution, la vente, la location de l'application, ou le changement de son nom ou de son logo ne sont pas autorisés, et l'usage commercial exige une autorisation écrite d'OSACAD.\nL'application est fournie telle quelle, et OSACAD n'est pas responsable des pertes ou des conséquences liées aux quantités et aux mesures.\nToute violation de ces conditions annule la licence et met fin à l'utilisation." };
const BODY = { ar: "المطوّر: OSACAD\n\n© جميع الحقوق محفوظة لOSACAD.\nالتطبيق مرخّص للاستخدام على الجهاز اللي اتثبت عليه، والترخيص مش قابل للتحويل.\nممنوع نسخ التطبيق أو إعادة توزيعه أو بيعه أو تأجيره أو تغيير اسمه أو شعاره، وممنوع استخدامه تجاريًا بدون إذن كتابي من OSACAD.\nالتطبيق بيتقدّم زي ما هو، وOSACAD مش مسؤولة عن أي خسارة أو نتائج مترتبة على الكميات والقياسات.\nأي مخالفة للشروط دي بتلغي الترخيص ووقف الاستخدام.", en: "Developer: OSACAD\n\n© All rights reserved, OSACAD.\nThe app is licensed for use on the device it was installed on, and the licence is not transferable.\nCopying, redistributing, selling, renting out the app, or changing its name or logo is not allowed, and commercial use needs written permission from OSACAD.\nThe app is provided as it is, and OSACAD is not liable for any loss or result arising from the quantities and measurements.\nAny breach of these terms cancels the licence and stops the use.", fr: "Développeur : OSACAD\n\n© Tous droits réservés, OSACAD.\nL'application est sous licence pour l'appareil sur lequel elle a été installée, et la licence n'est pas transférable.\nLa copie, la redistribution, la vente, la location de l'application, ou le changement de son nom ou de son logo ne sont pas autorisés, et l'usage commercial exige une autorisation écrite d'OSACAD.\nL'application est fournie telle quelle, et OSACAD n'est pas responsable des pertes ou des conséquences liées aux quantités et aux mesures.\nToute violation de ces conditions annule la licence et met fin à l'utilisation." };
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21171", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21171/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });

  // ---- the files GPL requires must be inside the package, even though no screen shows them
  /* reason for the change: the licence files ship per edition, not in main. libosadwg.so is LibreDWG 0.15
     (GPL-3.0) statically linked, and it exists only in the full and fast source sets, so the obligation follows
     those two and lite must NOT carry it. The old check looked in main/assets/licenses, which never held them. */
  const lic = path.join(__dirname, "..", "android", "app", "src", "full", "assets", "licenses");
  const licFast = path.join(__dirname, "..", "android", "app", "src", "fast", "assets", "licenses");
  const soFull = path.join(__dirname, "..", "android", "app", "src", "full", "jniLibs", "arm64-v8a", "libosadwg.so");
  const soLite = path.join(__dirname, "..", "android", "app", "src", "lite", "jniLibs", "arm64-v8a", "libosadwg.so");
  const gpl = path.join(lic, "GPL-3.0.txt"), notice = path.join(lic, "NOTICE_DWG.txt");
  ok("licenses/GPL-3.0.txt ships in the full build's assets", fs.existsSync(gpl));
  ok("licenses/GPL-3.0.txt ships in the fast build's assets", fs.existsSync(path.join(licFast, "GPL-3.0.txt")));
  ok("the full build really carries the GPL library it must license (libosadwg.so)", fs.existsSync(soFull));
  ok("the lite build carries no libosadwg.so, so it needs no GPL text", !fs.existsSync(soLite));
  ok("licenses/NOTICE_DWG.txt ships in the app assets", fs.existsSync(notice));
  if (fs.existsSync(gpl)) { const g = fs.readFileSync(gpl, "utf8"); ok("the GPL file is the real GPL-3.0 text (" + g.length + " bytes)", /GNU GENERAL PUBLIC LICENSE/.test(g) && /Version 3, 29 June 2007/.test(g)); }
  if (fs.existsSync(notice)) { const n = fs.readFileSync(notice, "utf8"); ok("the NOTICE names LibreDWG and libredwg-web", /LibreDWG/.test(n) && /libredwg-web/i.test(n)); }

  const boot = async (edition, qs) => {
    await send("Page.addScriptToEvaluateOnNewDocument", { source: 'window.__NOSIGN=1;window.AndroidBridge={edition:()=>"' + edition + '",versionName:()=>"0.31.101",save:()=>"ok",saveB64:()=>"ok",shareLast:()=>"ok",trialIntegrity:()=>"1",trialSync:()=>{},openOrder:()=>{},toast:()=>0,lang:()=>"ar",vibrate:()=>0};' });
    await send("Page.navigate", { url: URL + (qs || "") }); await sleep(900);
    await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1}))");
    await send("Page.navigate", { url: URL + (qs || "") }); await sleep(1400);
  };

  await boot("full");
  for (const lg of ["ar", "en", "fr"]) {
    await E('setLang("' + lg + '")'); await sleep(150);
    await E("openAbout()"); await sleep(150);
    const body = (await E("document.getElementById('aboutbody').textContent") || "").trim();
    const head = (await E("document.querySelector('#aboutp div').textContent") || "");
    ok(lg + ": About body is the developer line and the five terms lines", body === BODY[lg]);
    ok(lg + ": About body carries nothing else (no Autodesk, GPL, icons, estimate, remote)", !/Autodesk|GPL|LibreDWG|\u0627\u0644\u0623\u064a\u0642\u0648\u0646\u0627\u062a|\u062a\u0642\u062f\u064a\u0631\u064a\u0629|\u0625\u064a\u0642\u0627\u0641/i.test(body));
    ok(lg + ": header is the build name and version (" + head + ")", /0\.31\.101/.test(head) && /OSACAD|\u0623\u0648\u0633\u0627/.test(head));
    await E("document.getElementById('aboutclose').click()");
  }
  await E("setLang('ar')");
  ok("no stop overlay and no switch object", (await E("!!document.getElementById('ksov')")) === false && (await E("typeof window.KS")) === "undefined");

  // ---- the same one-line About in the Fast build, and the tray no longer offers «كل الأدوات»
  await boot("fast", "?fast=1");
  ok("Fast: build reports itself as Fast", (await E("window.__FAST")) === true);
  await E("openAbout()"); await sleep(150);
  ok("Fast: About is the same body", (await E("document.getElementById('aboutbody').textContent") || "").trim() === BODY.ar);
  ok("Fast: header names the Fast build and its version", /0\.31\.101/.test(await E("document.querySelector('#aboutp div').textContent") || "") && /OSACAD Fast/.test(await E("document.querySelector('#aboutp div').textContent") || ""));
  await E("document.getElementById('aboutclose').click()");
  await E("document.querySelector('#dock button[data-dk=measure]').click()"); await sleep(300);
  const chips = await E("Array.from(document.querySelectorAll('#tray button.tb')).map(b=>b.className)");
  ok("Fast: the measure tray has no all-tools chip (" + chips.join("|") + ")", !chips.some(c => /more/.test(c)));

  await boot("full");
  await E("document.querySelector('#dock button[data-dk=measure]').click()"); await sleep(300);
  const chips2 = await E("Array.from(document.querySelectorAll('#tray button.tb')).map(b=>b.className)");
  ok("full app: the all-tools chip is still there", chips2.some(c => /more/.test(c)));

  // ---- RC72i: one Block icon, with add and insert behind a caret list (the owner's answer: one icon, a list inside)
  await boot("full");
  await E("document.querySelector('#dock button[data-dk=edit]').click()"); await sleep(300);
  const ids = await E("Array.from(document.querySelectorAll('#tray .tb')).map(b=>b.dataset.id)");
  ok("edit tray: exactly one Block icon (" + ids.join("|") + ")", ids.filter(x => x === "BLOCK").length === 1);
  ok("edit tray: no separate INSERT icon", ids.filter(x => x === "INSERT").length === 0);
  ok("the Block icon carries the caret", (await E("!!document.querySelector('#tray .tb.dd[data-id=BLOCK] .tc')")) === true);
  await E("document.querySelector('#tray .tb.dd[data-id=BLOCK] .tc').click()"); await sleep(250);
  const fly = await E("Array.from(document.querySelectorAll('#fly button')).map(b=>b.dataset.fly)");
  ok("the caret lists BLOCK and INSERT (" + (fly || []).join("|") + ")", (fly || []).join(",") === "BLOCK,INSERT");
  await E("closeFly()");
  await boot("fast", "?fast=1");
  await E("document.querySelector('#dock button[data-dk=edit]').click()"); await sleep(300);
  const idsF = await E("Array.from(document.querySelectorAll('#tray .tb')).map(b=>b.dataset.id)");
  ok("Fast: one Block icon and no separate INSERT icon", idsF.filter(x => x === "BLOCK").length === 1 && idsF.filter(x => x === "INSERT").length === 0);

  console.log(log.join("\n"));
  console.log("RESULT failed=" + log.filter(x => x.startsWith("FAIL")).length + " total=" + log.length);
  ws.close(); ch.kill();
})().catch(e => { console.log("ERROR " + e); process.exitCode = 1 });
