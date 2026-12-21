// RC179: an R12 file keeps polylines as POLYLINE+VERTEX records. The reader kept them but the viewer never drew
// them, so a converted R12 drawing looked empty. This opens a real R12 file with a closed polyline and an
// ellipse-approximation polyline and checks they reach the screen (pixels), while the records stay untouched.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_poly_" + process.pid, DL = "/tmp/dl_poly"; fs.rmSync(PROF, { recursive: true, force: true }); fs.rmSync(DL, { recursive: true, force: true }); fs.mkdirSync(DL, { recursive: true });
const SRC = process.env.POLY_DXF || "/downloads/vershots-177/plan-R12.dxf";
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21077", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21077/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Page.javascriptDialogOpening") { ws.send(JSON.stringify({ id: 99999, method: "Page.handleJavaScriptDialog", params: { accept: true } })); return } if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync((process.env.SHOTDIR || "/tmp/") + n, Buffer.from(r.result.data, "base64")); };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  await send("Page.navigate", { url: URL }); await sleep(1000);
  await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('osacad_tour_v1','1')");
  await send("Page.navigate", { url: URL }); await sleep(1200);
  await E('setLang("ar")');
  const dxf = fs.readFileSync(SRC, "utf8");
  ok("the R12 file keeps its polylines as POLYLINE+VERTEX records", /(^|\n)POLYLINE\r?\n/.test(dxf) && /(^|\n)VERTEX\r?\n/.test(dxf));
  await E(`(function(){const f=new File([new Blob([${JSON.stringify(dxf)}])],"plan-R12.dxf");openPicked(f);})()`);
  await sleep(1400);
  await E("(function(){var w=document.getElementById('wiz');if(w){var b=w.querySelector('.wbar button');if(b)b.click();else w.remove();}return 1})()");
  const st = await E(`(function(){const rg=CAD.rawGeom(doc);const pl=rg.items.filter(x=>x.t==="PL");
    return JSON.stringify({rawTypes:(doc.raw||[]).map(r=>r.type).filter((v,i,a)=>a.indexOf(v)===i), pl:pl.length, pts:pl.map(x=>x.pts.length), ents:doc.ents.length});})()`);
  const S = JSON.parse(st);
  ok("the viewer builds polyline geometry from the records (" + S.pl + " polylines, points " + JSON.stringify(S.pts) + ")", S.pl >= 2 && S.pts.every(n => n >= 3));
  // draw at a known scale and look at the pixels along the top edge of the closed rectangle (1,3.6)-(3,3.6)
  await E("view.s=60;view.ox=120;view.oy=700;draw();1"); await sleep(250);
  const px = await E(`(function(){const cv=document.querySelector('canvas');const cx=cv.getContext('2d');const dpr=cv.width/cv.getBoundingClientRect().width;
    const X=x=>Math.round((view.ox+x*view.s)*dpr), Y=y=>Math.round((view.oy-y*view.s)*dpr);
    let hit=0;for(let i=0;i<=60;i++){const x=1+(3-1)*i/60;const xx=X(x),yy=Y(3.6);
      const d=cx.getImageData(Math.max(0,xx-2),Math.max(0,yy-2),5,5).data;
      for(let k=0;k<d.length;k+=4){if(d[k]>90||d[k+1]>90||d[k+2]>90){hit++;break}}}
    return hit;})()`);
  ok("the closed polyline is actually on screen (non-background pixels along its top edge: " + px + "/61 samples)", px > 45);
  const still = await E("JSON.stringify((doc.raw||[]).filter(r=>r.type==='POLYLINE').length)");
  ok("the POLYLINE records are still there untouched (" + still + ")", Number(still) >= 2);
  await shot("poly-r12-on-screen.png");
  console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
