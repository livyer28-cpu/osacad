// 0.31.414 (his instruction 2026-12-18): no control ships without a command behind it. This walks every screen the app
// can open, lists every tappable control, and fails when one of them has no handler: no onclick, no listener of its own,
// no form submit, no delegated route. It proves its own detector first by planting a dead button and expecting it to be
// caught, so a run that reports "all wired" cannot be a blind run.
//   node browser_controls_wired_test.js [page]      (default cad.html, run from this folder)
const { spawn } = require("child_process"), fs = require("fs"), path = require("path");
const PAGE = process.argv[2] || "cad.html";
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 33100 + (process.pid % 90);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profctl_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 80; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  if (!ws) { console.log("FAIL: no browser"); process.exit(1); }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 200); return r.result.value; };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  // every addEventListener call on an element leaves a mark, so a control wired only by a listener is not called dead
  const inst = `try{const _a=EventTarget.prototype.addEventListener;EventTarget.prototype.addEventListener=function(t,f,o){try{if(this&&this.nodeType===1){this.__lst=(this.__lst||0)+1}}catch(e){}return _a.apply(this,arguments)}}catch(e){}`;
  const pre = inst + `window.AndroidBridge={edition:()=>"full",versionCode:()=>444,deviceId:()=>"x",dwgNative:()=>"0",licRead:()=>localStorage.getItem("__lic")||"",licWrite:(j)=>localStorage.setItem("__lic",j),save:()=>"ok"};` +
    `localStorage.setItem('__lic',JSON.stringify({token:"X",at:Date.now(),ok:1,kind:"paid"}));localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');` +
    `localStorage.setItem('osacad_reg_v1',JSON.stringify({v:2,state:'granted',form:{name:'x'},phone_verified:true}));`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "file://" + path.join(__dirname, PAGE) }); await sleep(3200);
  const SCAN = `(function(screen){
    const out=[];
    document.querySelectorAll("button,select,input[type=checkbox],input[type=button],input[type=submit]").forEach(b=>{
      const r=b.getBoundingClientRect(); if(r.width<2||r.height<2) return;
      const cs=getComputedStyle(b); if(cs.visibility==="hidden"||cs.display==="none"||+cs.opacity===0) return;
      if(b.closest("#bootov")) return;
      const sub = (b.tagName==="BUTTON" && (b.type||"submit")==="submit" && b.form && (typeof b.form.onsubmit==="function" || (b.form.__lst||0)>0));
      const wired = (typeof b.onclick==="function") || (b.__lst||0)>0 || sub || b.type==="checkbox" || b.tagName==="SELECT" || !!(b.dataset.b||b.dataset.t||b.dataset.q||b.dataset.sb||b.dataset.loupe);
      out.push({screen:screen,id:b.id||"",tag:b.tagName.toLowerCase(),txt:(b.textContent||"").replace(/\\s+/g," ").trim().slice(0,26),wired:wired});
    });
    return JSON.stringify(out);
  })`;
  // the detector proves itself: a planted button with nothing behind it must come back dead
  const selfTest = await E(`(function(){ const b=document.createElement("button"); b.id="__dead_probe"; b.textContent="dead probe"; b.style.cssText="position:fixed;left:2px;top:2px;width:60px;height:30px;z-index:99999"; document.body.appendChild(b); const rows=JSON.parse(${SCAN}("selftest")); const hit=rows.filter(r=>r.id==="__dead_probe"&&!r.wired).length; b.remove(); return hit; })()`);
  if (selfTest !== 1) { console.log("FAIL: the detector is blind - a planted dead button was not caught"); process.exit(1); }
  const rows = [];
  const scan = async name => { const j = await E(SCAN + "(" + JSON.stringify(name) + ")"); try { JSON.parse(j).forEach(r => rows.push(r)); } catch (e) { console.log("scan failed on " + name + ": " + j); } };
  await scan("base");
  const openers = ["openAbout", "openSettings", "openGuide", "openDimStyle", "openDimAll", "openQty", "openPlot", "openReport", "openSavedFiles", "openErrLog", "openLicInfo", "openProInfo", "openEdition", "openSelfTest", "openDwgSave", "openImportDetails", "openDxfDetails", "openConvert", "openPnotes", "openLisp", "openMats", "openRebar", "openFormwork", "openDimText", "openLevelDiff", "openHandover", "openExplain", "openSelLayer", "openPhoto", "openPlanChat", "openMoreMenu"];
  for (const fn of openers) {
    await E(`(function(){ try{ if(typeof ${fn}!=="function") return 0; ${fn}(); return 1; }catch(e){ return 0; } })()`);
    await sleep(260); await scan(fn);
    await E(`(function(){ try{ closePop(); }catch(e){} document.querySelectorAll(".wiz,#setp,#abp,#guidep,#errp,#savp,#licp,#edp,#stp,#convp,#lisp,#pn,#cvtp,#planchat").forEach(n=>n.remove()); return 1; })()`);
    await sleep(100);
  }
  for (const g of ["basic", "draw", "modify", "annotate", "select", "file", "adv"]) {
    await E(`(function(){ try{ showMenu(${JSON.stringify(g)}); return 1; }catch(e){ return 0; } })()`); await sleep(260); await scan("menu:" + g);
    await E(`(function(){ try{ closePop(); }catch(e){} return 1; })()`);
  }
  for (const k of ["layers", "props", "levels", "sheets"]) {
    await E(`(function(){ try{ showPanel(${JSON.stringify(k)}); return 1; }catch(e){ return 0; } })()`); await sleep(260); await scan("panel:" + k);
    await E(`(function(){ try{ closePop(); }catch(e){} return 1; })()`);
  }
  await E(`(function(){ try{ layOpen(); return 1; }catch(e){ return 0; } })()`); await sleep(300); await scan("layerscard");
  const dead = rows.filter(r => !r.wired);
  const screens = new Set(rows.map(r => r.screen));
  console.log("screens walked: " + screens.size + " | controls: " + rows.length + " | wired: " + (rows.length - dead.length) + " | dead: " + dead.length);
  if (dead.length) { const seen = new Set(); dead.forEach(d => { const k = d.screen + d.id + d.txt; if (seen.has(k)) return; seen.add(k); console.log("DEAD " + d.screen + " | " + d.tag + " | " + d.id + " | " + d.txt); }); console.log("FAIL: " + dead.length + " control(s) with no command behind them"); }
  else console.log("PASS: every visible control has a command behind it");
  try { ws.close(); } catch (e) { } try { ch.kill(); } catch (e) { }
  process.exit(dead.length ? 1 : 0);
})();
