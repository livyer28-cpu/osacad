// Baseline numbers for the snap/pick path on Osama's own drawing, before any change:
// how long nearestSnap takes, how many entities it flattens, how big the intersection set gets, and how big the
// grid's loose list is. Same environment as the frame work: headless Chrome, 412x915 at 2x, CPU throttled 6x.
const { spawn } = require("child_process");
const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 44600 + (process.pid % 200);
const OUT = process.argv[2] || "/tmp/snapbase.json";

(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915",
    "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/sn_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 80; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").split("\n")[0]; return r.result ? r.result.value : undefined; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));" });
  await send("Page.navigate", { url: "file:///tmp/osacad-new/cad/cad.html" }); await sleep(2800);
  const load = await E(`new Promise(res=>{ const s=document.createElement('script'); s.src='file:///tmp/osa_real_fixture.js'; s.onload=()=>{ try{ osaLoadState(window.__ST,'real'); fit(1); draw(true); res('ok '+doc.ents.length); }catch(e){ res('EXC '+e.message); } }; s.onerror=()=>res('no fixture'); document.head.appendChild(s); })`);
  await sleep(800);
  await send("Emulation.setCPUThrottlingRate", { rate: 6 });

  const R = { fixture: load };
  R.ents = await E("doc.ents.length");
  R.layers = await E("Object.keys(doc.layers||{}).length");
  R.grid = await E("(function(){ const g=hitGrid(); return JSON.stringify({ cell:g.cell, cells:g.map.size, loose:g.loose.length, ents:doc.ents.length }); })()");

  // nearestSnap on 200 points spread over the drawing's own extent, 14 world units of tolerance
  R.snap = await E(`(function(){
    const bb = doc.bboxAll ? doc.bboxAll() : null;
    let x0=0,y0=0,x1=1000,y1=1000;
    try { const b=[]; doc.ents.forEach(e=>{const q=doc.bbox(e); if(q){b.push(q);}}); if(b.length){x0=Math.min(...b.map(v=>v[0]));y0=Math.min(...b.map(v=>v[1]));x1=Math.max(...b.map(v=>v[2]));y1=Math.max(...b.map(v=>v[3]));} } catch(e){}
    const pts=[]; for(let i=0;i<200;i++){ pts.push([x0+(x1-x0)*((i*37)%200)/200, y0+(y1-y0)*((i*91)%200)/200]); }
    let flatCount=0, nearSum=0, segSum=0, intSum=0, calls=0;
    const t0=performance.now();
    for(const p of pts){ const r=CAD.nearestSnap(doc,p,14); calls++; if(r) intSum++; }
    const t1=performance.now();
    return JSON.stringify({ ms_total:+(t1-t0).toFixed(1), ms_per_call:+((t1-t0)/pts.length).toFixed(3), hits:intSum, pts:pts.length, extent:[Math.round(x0),Math.round(y0),Math.round(x1),Math.round(y1)] });
  })()`);

  // how many entities pass the bbox window and how many segments that yields, for one point
  R.window = await E(`(function(){
    const p=[0,0]; let pass=0, flat=0, segs=0, S=0;
    const pts=[]; const b=[]; doc.ents.forEach(e=>{const q=doc.bbox(e); if(q) b.push(q);});
    if(b.length){ const x0=Math.min(...b.map(v=>v[0])),y0=Math.min(...b.map(v=>v[1])),x1=Math.max(...b.map(v=>v[2])),y1=Math.max(...b.map(v=>v[3]));
      for(let i=0;i<50;i++) pts.push([x0+(x1-x0)*((i*37)%50)/50, y0+(y1-y0)*((i*91)%50)/50]); }
    const tol=14;
    for(const q of pts){ let S2=[]; doc.ents.forEach(x=>{ const bb=doc.bbox(x); if(!bb) return; if(q[0]<bb[0]-tol||q[0]>bb[2]+tol||q[1]<bb[1]-tol||q[1]>bb[3]+tol) return; pass++; CAD.flat(x).forEach(e=>{ flat++; CAD.segs(e).forEach(s=>{ segs++; if(Math.min(s[0][0],s[1][0])-tol<=q[0]&&Math.max(s[0][0],s[1][0])+tol>=q[0]&&Math.min(s[0][1],s[1][1])-tol<=q[1]&&Math.max(s[0][1],s[1][1])+tol>=q[1]) S2.push([e.id,s]); }); }); }); S+=S2.length; }
    return JSON.stringify({ points: pts.length, entities_passing_bbox_per_point: +(pass/pts.length).toFixed(1), flattened_per_point: +(flat/pts.length).toFixed(1), segs_per_point: +(segs/pts.length).toFixed(1), segments_in_intersection_set_per_point: +(S/pts.length).toFixed(1) });
  })()`);

  // one hover: pick + full draw
  R.hover = await E(`(function(){
    const rc=cv.getBoundingClientRect(); const q=[rc.width/2, rc.height/2];
    const t0=performance.now(); for(let i=0;i<10;i++){ cursor=pick(q); } const t1=performance.now();
    const t2=performance.now(); for(let i=0;i<3;i++){ draw(true); } const t3=performance.now();
    return JSON.stringify({ pick_ms:+((t1-t0)/10).toFixed(2), draw_ms:+((t3-t2)/3).toFixed(2) });
  })()`);

  console.log(JSON.stringify(R, null, 1));
  fs.writeFileSync(OUT, JSON.stringify(R, null, 1));
  ws.close(); ch.kill(); process.exit(0);
})().catch(e => { console.log("ERR " + e.message); process.exit(1); });
