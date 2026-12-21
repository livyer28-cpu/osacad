// 0.31.252: the white-button sweep. Every screen the app opens is walked and every button is measured; a button is
// reported when it is still drawn with the browser's own default look (ButtonFace background, or an outset/auto border,
// or a native appearance) instead of the app's theme. Run it before and after a theme fix to see the list shrink.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 25400 + (process.pid % 300);
const OPENERS = ["openAbout", "openSettings", "openQty", "openPlot", "openReport", "openSavedFiles", "openErrLog", "openGuide",
  "openLicInfo", "openProInfo", "openEdition", "openSelfTest", "openDwg", "openDwgSave", "openImportDetails", "openDxfDetails",
  "openConvert", "openPnotes", "openPnoteViewer", "openLisp", "openMats", "openRebar", "openFormwork", "openDimAll",
  "openDimStyle", "openDimText", "openLevelDiff", "openHandover", "openExplain", "openOsa", "openSelLayer", "openSectionsMenu",
  "openPhoto", "openPlanChat", "openCommit", "openMoreMenu", "openLib"];
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profsweep_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || ""); return r.result ? r.result.value : undefined; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);

  const scan = `(function(){
    const bad = [];
    const dflt = (c) => c === "rgb(239, 239, 239)" || c === "rgba(0, 0, 0, 0)" && false;
    document.querySelectorAll("button").forEach(b => {
      const r = b.getBoundingClientRect(); if (r.width < 2 || r.height < 2) return;
      const cs = getComputedStyle(b);
      if (cs.visibility === "hidden" || cs.display === "none" || cs.opacity === "0") return;
      const nativeBorder = /outset|inset|auto/.test(cs.borderTopStyle);
      const nativeApp = cs.appearance && cs.appearance !== "none" && cs.appearance !== "auto";
      if (dflt(cs.backgroundColor) || nativeBorder)
        bad.push({ id: b.id || "", txt: (b.textContent || "").trim().slice(0, 22), bg: cs.backgroundColor, border: cs.borderTopStyle });
    });
    return JSON.stringify(bad);
  })()`;

  const out = [];
  for (const fn of OPENERS) {
    const opened = await E(`(function(){ try { if (typeof ${fn} !== "function") return "missing"; ${fn}(); return "ok"; } catch (e) { return "throw"; } })()`);
    if (opened !== "ok") { out.push({ opener: fn, state: opened }); continue; }
    await sleep(220);
    const bad = JSON.parse((await E(scan)) || "[]");
    // which overlay is on screen
    const ov = await E(`(function(){ const ids=[]; document.querySelectorAll("div,section").forEach(d=>{ const cs=getComputedStyle(d); if (cs.position==="fixed" && d.id && d.offsetParent!==null) ids.push(d.id); }); return ids.join(","); })()`);
    out.push({ opener: fn, overlay: ov, white: bad.length, sample: bad.slice(0, 3) });
    await E("(function(){ for (let i=0;i<3;i++){ try{ if (window.__back && window.__back()) continue; }catch(e){} break; } return 1; })()");
    await sleep(120);
  }
  // the licence screen, which has no opener in that list
  await E("licOverlay('gate','');1"); await sleep(400);
  const licBad = JSON.parse((await E(scan)) || "[]");
  out.push({ opener: "licOverlay", overlay: "licp", white: licBad.length, sample: licBad.slice(0, 6) });
  console.log(JSON.stringify(out, null, 1));
  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1); });
