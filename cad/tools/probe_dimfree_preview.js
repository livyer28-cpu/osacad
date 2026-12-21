/* The free measure (DIMFREE) must write its value on the dimension line while the third point is still being placed,
   and the line he sees must be the line the third tap draws.
   Written after 0.31.351: the preview existed only as dead code (drawMeasDim was defined and never called), so the
   screen showed the two points and an orange rubber band with no number until the measure was committed.
   Against the 0.31.351 build this probe reports 10 failures; against the fix it is all green. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_dimfree_" + process.pid, sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = "file://" + __dirname + "/../cad.html";
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21019", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21019/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value; };
  const J = async e => { const v = await E("JSON.stringify(" + e + ")"); try { return JSON.parse(v); } catch (e2) { return null; } };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(n, Buffer.from(r.result.data, "base64")); };
  let fail = 0, pass = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (c) pass++; else fail++; };
  setTimeout(() => { console.log("FAIL timeout"); process.exit(1); }, 110000);

  const prof = "localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))";
  await send("Page.navigate", { url: URL }); await sleep(900); await E(prof); await send("Page.navigate", { url: URL }); await sleep(1200); await E("setLang('en')"); await E("window.confirm=()=>true;1");
  /* the opening overlay eats taps until it is gone: every tap below must wait for it */
  for (let i = 0; i < 60 && (await E("!!document.getElementById('bootov')")); i++) await sleep(250);

  await E(`window.__pv={
    k:()=>devicePixelRatio||1,
    acc:(d,i)=>Math.abs(d[i]-255)<14&&Math.abs(d[i+1]-210)<16&&Math.abs(d[i+2]-74)<24&&d[i+3]>180,
    box(x0,y0,x1,y1){const k=this.k(),c=document.getElementById('cv'),x=c.getContext('2d');const d=x.getImageData(Math.max(0,Math.round(x0*k)),Math.max(0,Math.round(y0*k)),Math.max(1,Math.round((x1-x0)*k)),Math.max(1,Math.round((y1-y0)*k))).data;let n=0;for(let i=0;i<d.length;i+=4)if(this.acc(d,i))n++;return n;},
    rows(xc,y0,y1){const k=this.k(),c=document.getElementById('cv'),x=c.getContext('2d');const py=Math.max(0,Math.round(y0*k));const d=x.getImageData(Math.round(xc*k),py,1,Math.max(1,Math.round((y1-y0)*k))).data;const o=[];for(let i=0;i<d.length;i+=4)if(this.acc(d,i))o.push(+(y0+(i/4)/k).toFixed(2));return o;},
    cols(yc,x0,x1){const k=this.k(),c=document.getElementById('cv'),x=c.getContext('2d');const px=Math.max(0,Math.round(x0*k));const d=x.getImageData(px,Math.round(yc*k),Math.max(1,Math.round((x1-x0)*k)),1).data;const o=[];for(let i=0;i<d.length;i+=4)if(this.acc(d,i))o.push(+(x0+(i/4)/k).toFixed(2));return o;},
    bg(){const c=document.getElementById('cv'),x=c.getContext('2d'),d=x.getImageData(2,2,1,1).data;return [d[0],d[1],d[2]];},
    ink(x0,y0,x1,y1){const k=this.k(),c=document.getElementById('cv'),x=c.getContext('2d'),b=this.bg();const d=x.getImageData(Math.max(0,Math.round(x0*k)),Math.max(0,Math.round(y0*k)),Math.max(1,Math.round((x1-x0)*k)),Math.max(1,Math.round((y1-y0)*k))).data;let n=0;for(let i=0;i<d.length;i+=4)if(Math.abs(d[i]-b[0])>14||Math.abs(d[i+1]-b[1])>14||Math.abs(d[i+2]-b[2])>14)n++;return n;}
  };1`);

  const tap = async (x, y) => { await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] }); await sleep(40); await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(220); };
  const scr = async (wx, wy) => J("[(()=>{const rc=document.getElementById('cv').getBoundingClientRect();const p=W2S([" + wx + "," + wy + "]);return [rc.left+p[0],rc.top+p[1]]})()][0]");
  const tapW = async (wx, wy) => { const s = await scr(wx, wy); await tap(s[0], s[1]); };
  const aim = async (wx, wy) => { await E("cursor=[" + wx + "," + wy + "];draw();1"); await sleep(140); };
  const setup = async () => { await E("(document.getElementById('dsp')||{remove(){}}).remove();APP.doc.ents.length=0;APP.doc.push();APP.setTool('DIMFREE');view={s:8,ox:100,oy:400,init:1};snapOn=false;cursor=null;draw();1"); await sleep(220); };
  const dimEnts = async () => J("APP.doc.ents.filter(e=>e.layer==='DIM').map(e=>({t:e.t,s:e.s,h:e.h,p:e.p,a:e.a,b:e.b,rot:e.rot}))") || [];
  const longest = es => { const L = es.filter(e => e.t === "LINE").map(e => ({ e: e, len: Math.hypot(e.b[0] - e.a[0], e.b[1] - e.a[1]) })); L.sort((p, q) => q.len - p.len); return L.length ? L[0].e : null; };

  /* ---- horizontal measure: two points, finger at world (5,3) ---- */
  await setup();
  await tapW(0, 0);
  ok("the first point registers at once (not one tap behind the opening)", (await E("pts.length")) === 1);
  await tapW(10, 0);
  ok("the second point registers", (await E("pts.length")) === 2);
  await aim(5, 3);
  const wantY = (await scr(2, 3))[1], colX = (await scr(2, 0))[0];
  const s1 = await scr(1, 0), s9 = await scr(9, 0);
  const R = [s1[0] - 6, wantY - 26, s9[0] + 6, wantY + 8];
  const band = [s1[0] + 8, wantY - 22, s9[0] - 8, wantY - 3];
  const prev = await E("__pv.box(" + R.join(",") + ")");
  ok("the dimension line appears as soon as the two points are set (" + prev + " accent px on the measure)", prev > 40);
  await shot("/tmp/dimfree_preview_H.png");

  const rows = (await J("__pv.rows(" + colX + "," + (wantY - 60) + "," + (wantY + 60) + ")")) || [];
  const onLine = rows.filter(v => Math.abs(v - wantY) <= 2);
  ok("the preview line sits where the third point will put it (" + (onLine.length ? onLine[0] : "none") + " px, third point " + wantY.toFixed(1) + " px)", onLine.length > 0);

  const txtPx = await E("__pv.box(" + band.join(",") + ")");
  ok("the value is written on the preview line (" + txtPx + " glyph px in the band above it)", txtPx > 8);

  const want = await E("(function(){var u='';try{u=String(APP.doc.dimUnit()||'')}catch(e){};return CAD.dnum(10)+(u?' '+u:'')})()");
  const prevTxt = await E("dimFreeTxt(dimFreePlan([0,0],[10,0],[5,3]))");
  ok("the preview writes the measured value (\"" + prevTxt + "\", expected \"" + want + "\")", prevTxt === want);

  await tapW(5, 3);
  ok("the third point commits the measure (nothing left waiting)", (await E("pts.length")) === 0 && (await E("measLine")) === null);
  const es = await dimEnts();
  const dl = longest(es);
  ok("the committed dimension line is the horizontal one through the third point (y=" + (dl ? dl.a[1] : "none") + ")", !!dl && Math.abs(dl.a[1] - 3) < 1e-9 && Math.abs(dl.b[1] - 3) < 1e-9);
  const tx = es.find(e => e.t === "TEXT");
  ok("the committed dimension carries the same value as the preview (\"" + (tx ? tx.s : "none") + "\")", !!tx && tx.s === prevTxt);
  const bb = tx ? await J("(function(t){const a=W2S([t.p[0],t.p[1]]),b=W2S([t.p[0]+t.h*0.6*t.s.length,t.p[1]+t.h]);return [Math.min(a[0],b[0]),Math.min(a[1],b[1]),Math.max(a[0],b[0]),Math.max(a[1],b[1])]})(" + JSON.stringify(tx) + ")") : null;
  const afterInk = bb ? await E("__pv.ink(" + bb.join(",") + ")") : 0;
  /* the same box on an empty drawing: the number must be painted, not just carried on an entity */
  await setup(); await tapW(0, 0);
  const baseInk = bb ? await E("__pv.ink(" + bb.join(",") + ")") : 0;
  ok("the committed number is painted on the drawing (" + afterInk + " ink px in its text box, " + baseInk + " on an empty drawing)", afterInk > 20 && afterInk > baseInk + 20);
  const c0 = await E("__pv.box(" + R.join(",") + ")");
  await aim(8, 6);
  const c1 = await E("__pv.box(" + R.join(",") + ")");
  ok("no stale preview is left behind after the commit (" + c0 + " then " + c1 + " px when the finger moves)", c0 === c1);
  await shot("/tmp/dimfree_committed_H.png");

  /* ---- vertical measure: finger at world (3,5) ---- */
  await setup();
  await tapW(0, 0); await tapW(0, 10); await aim(3, 5);
  const wantX = (await scr(3, 0))[0], rowY = (await scr(0, 6))[1];
  const cols = (await J("__pv.cols(" + rowY + "," + (wantX - 60) + "," + (wantX + 60) + ")")) || [];
  const nearX = cols.filter(v => Math.abs(v - wantX) <= 2);
  ok("vertical measure: the preview line sits where the third point will put it (" + (nearX.length ? nearX[0] : "none") + " px, third point " + wantX.toFixed(1) + " px)", nearX.length > 0);
  await tapW(3, 5);
  const dlV = longest(await dimEnts());
  ok("vertical measure: the committed line lands on it (x=" + (dlV ? dlV.a[0] : "none") + ")", !!dlV && Math.abs(dlV.a[0] - 3) < 1e-9 && Math.abs(dlV.b[0] - 3) < 1e-9);

  /* ---- aligned measure: finger at world (0,10) ---- */
  await setup();
  await tapW(0, 0); await tapW(10, 10); await aim(0, 10);
  const midScr = await scr(0, 10);
  const rowsA = (await J("__pv.rows(" + midScr[0] + "," + (midScr[1] - 70) + "," + (midScr[1] + 70) + ")")) || [];
  const hitA = rowsA.filter(v => Math.abs(v - midScr[1]) <= 2);
  ok("aligned measure: the preview line passes through the finger (" + (hitA.length ? hitA[0] : "none") + " px, finger " + midScr[1].toFixed(1) + " px)", hitA.length > 0);
  await tapW(0, 10);
  const dlA = longest(await dimEnts());
  const midW = dlA ? [(dlA.a[0] + dlA.b[0]) / 2, (dlA.a[1] + dlA.b[1]) / 2] : null;
  const midScr2 = midW ? await scr(midW[0], midW[1]) : null;
  ok("aligned measure: the committed line lands where the preview was (midpoint " + (midScr2 ? midScr2[1].toFixed(1) : "none") + " vs " + midScr[1].toFixed(1) + " px)", !!midScr2 && Math.abs(midScr2[1] - midScr[1]) <= 3);

  /* ---- the preview belongs to the free measure only ---- */
  await E("APP.doc.ents.length=0;APP.doc.push();APP.setTool('LINE');view={s:8,ox:100,oy:400,init:1};snapOn=false;cursor=null;draw();1"); await sleep(200);
  await tapW(0, 0); await aim(5, 3);
  ok("no dimension preview for a tool that is not the free measure", (await E("__pv.box(" + R.join(",") + ")")) === 0);

  console.log("---- " + pass + " pass, " + fail + " fail");
  try { ws.close(); } catch (e) { } try { ch.kill(); } catch (e) { }
  try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
