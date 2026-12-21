/* 0.31.352: «تعامد» and «التقاط» are one fixed pair at the left edge, stacked, outside every scrolling row, each
   keeping its lit/unlit look. Before this build they were two small chips in the status line (#sttog, top right,
   side by side): this probe fails on 0.31.351 because #snappair does not exist there. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_snappair_" + process.pid, sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = "file://" + __dirname + "/../cad.html";
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21027", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21027/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value; };
  const J = async e => { const v = await E("JSON.stringify(" + e + ")"); try { return JSON.parse(v); } catch (e2) { return null; } };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(n, Buffer.from(r.result.data, "base64")); };
  let fail = 0, pass = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (c) pass++; else fail++; };
  setTimeout(() => { console.log("FAIL timeout"); process.exit(1); }, 90000);

  const prof = "localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))";
  await send("Page.navigate", { url: URL }); await sleep(900); await E(prof); await send("Page.navigate", { url: URL }); await sleep(1300);
  for (let i = 0; i < 60 && (await E("!!document.getElementById('bootov')")); i++) await sleep(250);
  await E("window.__R=function(id){const e=document.getElementById(id);if(!e)return null;const b=e.getBoundingClientRect();if(!b.width||!b.height)return null;return {l:+b.left.toFixed(1),t:+b.top.toFixed(1),r:+b.right.toFixed(1),b:+b.bottom.toFixed(1)};};window.__OV=function(a,b){return !!a&&!!b&&a.l<b.r&&b.l<a.r&&a.t<b.b&&b.t<a.b;};1");

  const ar = await J("[I18N.ar.ortho,I18N.ar.st_snap]");
  ok("the two labels are the app's own Arabic («تعامد» and «التقاط»): " + JSON.stringify(ar), ar && ar[0] === "تعامد" && ar[1] === "التقاط");

  const pair = await J("__R('snappair')");
  ok("#snappair exists on screen " + JSON.stringify(pair), !!pair);
  const kids = await J("[].map.call(document.querySelectorAll('#snappair button'),function(b){return {id:b.id,txt:(b.textContent||'').trim(),on:b.classList.contains('on')}})");
  ok("it holds exactly the two toggles, «تعامد» first and «التقاط» under it: " + JSON.stringify(kids), Array.isArray(kids) && kids.length === 2 && kids[0].id === "st_ortho" && kids[0].txt === "تعامد" && kids[1].id === "st_snap" && kids[1].txt === "التقاط");

  const ro = await J("__R('st_ortho')"), rs = await J("__R('st_snap')");
  ok("they are stacked, not side by side (ortho bottom " + (ro && ro.b) + " <= snap top " + (rs && rs.t) + ")", !!ro && !!rs && ro.b <= rs.t && Math.abs(ro.l - rs.l) < 1);
  ok("the pair sits at the left edge (left " + (ro && ro.l) + " px, viewport 412)", !!ro && ro.l <= 12);
  ok("the pair is above the bottom band and below the top bar", !!ro && !!rs && ro.t >= 54 && rs.b <= 660);

  const scrollers = await J("(function(){const out=[];let e=document.getElementById('snappair');while(e&&e!==document.body){const cs=getComputedStyle(e);if(/auto|scroll/.test(cs.overflowX+cs.overflowY))out.push(e.id||e.className);e=e.parentElement;}return out;})()");
  ok("nothing that holds them scrolls, so they cannot be scrolled away: " + JSON.stringify(scrollers), Array.isArray(scrollers) && scrollers.length === 0);
  const fixedParent = await E("getComputedStyle(document.getElementById('snappair')).position");
  ok("the container is fixed: " + fixedParent, fixedParent === "fixed");

  const hits = await J("(function(){const ids=['bar','stat','botwrap','dock','qbar','sttog','cmdstrip'];const p=__R('snappair');const out=[];ids.forEach(function(i){const r=__R(i);if(__OV(p,r))out.push(i);});return out;})()");
  ok("it covers none of the bar, the status row, the bottom band, the dock or the quick row: " + JSON.stringify(hits), Array.isArray(hits) && hits.length === 0);

  const bg = async id => E("getComputedStyle(document.getElementById('" + id + "')).backgroundColor");
  const snapOnBg = await bg("st_snap"), orthoOffBg = await bg("st_ortho");
  ok("snap starts lit and ortho starts unlit (" + snapOnBg + " vs " + orthoOffBg + ")", snapOnBg !== orthoOffBg);
  await shot("/tmp/snap_pair_default.png");

  await E("document.getElementById('st_ortho').click();1"); await sleep(250);
  const orthoOnNow = await E("!!orthoOn"), orthoBgNow = await bg("st_ortho");
  ok("tapping «تعامد» turns ortho on and lights it (" + orthoBgNow + ")", orthoOnNow === true && orthoBgNow === snapOnBg);
  await shot("/tmp/snap_pair_ortho_on.png");
  await E("document.getElementById('st_snap').click();1"); await sleep(250);
  const snapOffNow = await E("!!snapOn"), snapBgNow = await bg("st_snap");
  ok("tapping «التقاط» turns the snap off and unlights it (" + snapBgNow + ")", snapOffNow === false && snapBgNow === orthoOffBg);
  await shot("/tmp/snap_pair_both_off.png");

  /* the same pair must still be one fixed pair after the dock rebuilds (the drawing tools change, the pair does not) */
  await E("buildDock();1"); await sleep(200);
  const pair2 = await J("__R('snappair')"), ro2 = await J("__R('st_ortho')"), rs2 = await J("__R('st_snap')");
  ok("after a dock rebuild the pair is in the same place and still stacked", !!pair2 && !!ro2 && !!rs2 && JSON.stringify(pair2) === JSON.stringify(pair) && ro2.b <= rs2.t);
  const stillOld = await E("!!document.getElementById('sttog')");
  ok("the old status-line strip is gone, so the two controls are not shown twice", stillOld === false);

  console.log("---- " + pass + " pass, " + fail + " fail");
  try { ws.close(); } catch (e) { } try { ch.kill(); } catch (e) { }
  try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
