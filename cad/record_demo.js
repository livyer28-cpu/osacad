// Screen recording of the current build for the «أوسا كاد» channel: three features, no audio, vertical.
// Frames come from the browser itself (Page.startScreencast), so the picture is the app's own screen; a synthetic
// cursor dot is drawn over the page so the viewer can see where the tap lands. Frames are muxed by ffmpeg.
//
//   node cad/record_demo.js --pdf=/tmp/test.pdf --out=/downloads/osacad-demo.mp4
const { spawn, spawnSync } = require("child_process");
const fs = require("fs");
const path = require("path");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const arg = n => { const a = process.argv.find(x => x.startsWith("--" + n + "=")); return a ? a.split("=").slice(1).join("=") : null; };
const OUT = arg("out") || "/downloads/osacad-demo.mp4";
const PDF = arg("pdf");
const FR = "/tmp/demoframes";
fs.rmSync(FR, { recursive: true, force: true }); fs.mkdirSync(FR, { recursive: true });
const PORT = 43100 + (process.pid % 200);
const W = 540, H = 960, DSF = 2;          // 540x960 CSS at 2x = 1080x1920 output

(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
    "--window-size=" + W + "," + H, "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/rec_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 80; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  const frames = [];
  ws.onmessage = m => {
    const d = JSON.parse(m.data);
    if (d.method === "Page.screencastFrame") {
      const { data, metadata, sessionId } = d.params;
      frames.push({ t: metadata.timestamp, data });
      ws.send(JSON.stringify({ id: ++id, method: "Page.screencastFrameAck", params: { sessionId } }));
      return;
    }
    if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; }
  };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").split("\n")[0]; return r.result ? r.result.value : undefined; };

  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: W, height: H, deviceScaleFactor: DSF, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));" });
  await send("Page.navigate", { url: "file:///tmp/osacad-new/cad/cad.html" }); await sleep(3000);

  // a cursor the viewer can follow: a soft dot plus a ring that flashes on press
  await E(`(function(){ const d=document.createElement('div'); d.id='__cur';
    d.style.cssText='position:fixed;z-index:99999;width:26px;height:26px;margin:-13px 0 0 -13px;border-radius:50%;background:rgba(47,224,184,.35);border:2px solid #2fe0b8;pointer-events:none;transition:transform .06s linear;left:${W/2}px;top:${H/2}px';
    document.body.appendChild(d); window.__curMove=(x,y)=>{d.style.left=x+'px';d.style.top=y+'px';};
    window.__curTap=()=>{d.style.transform='scale(1.6)';setTimeout(()=>{d.style.transform='scale(1)'},160);}; return 1; })()`);

  const moveTo = async (x, y, steps = 18, stepMs = 22) => {
    const s = await E("JSON.stringify({x:parseFloat(document.getElementById('__cur').style.left),y:parseFloat(document.getElementById('__cur').style.top)})");
    const p = JSON.parse(s || '{"x":0,"y":0}');
    for (let i = 1; i <= steps; i++) {
      const nx = p.x + (x - p.x) * i / steps, ny = p.y + (y - p.y) * i / steps;
      await E(`window.__curMove(${nx},${ny})`);
      await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: nx, y: ny, button: "none" });
      await sleep(stepMs);
    }
  };
  const tap = async (x, y) => {
    await moveTo(x, y);
    await E("window.__curTap()");
    await send("Input.dispatchMouseEvent", { type: "mousePressed", x, y, button: "left", clickCount: 1 });
    await sleep(70);
    await send("Input.dispatchMouseEvent", { type: "mouseReleased", x, y, button: "left", clickCount: 1 });
    await sleep(650);
  };
  const centerOf = async sel => {
    const s = await E(`(function(){ const e=document.querySelector(${JSON.stringify(sel)}); if(!e) return 'none'; const r=e.getBoundingClientRect(); return JSON.stringify([Math.round(r.left+r.width/2),Math.round(r.top+r.height/2)]); })()`);
    return s === 'none' ? null : JSON.parse(s);
  };

  await send("Page.startScreencast", { format: "png", quality: 85, maxWidth: W, maxHeight: H, everyNthFrame: 1 });
  const t0 = Date.now();
  const hold = async ms => { const end = Date.now() + ms; while (Date.now() < end) { await sleep(100); } };

  // ---- scene 1: search inside «كل الأدوات»
  await hold(900);
  let c = await centerOf("#menubtn"); if (c) await tap(c[0], c[1]);
  await hold(900);
  const sb = await E(`(function(){ const i=[...document.querySelectorAll('input')].find(x=>x.id&&/search|find/i.test(x.id))||document.querySelector('#popsearch,#psearch'); if(!i) return 'none'; const r=i.getBoundingClientRect(); return JSON.stringify([Math.round(r.left+r.width/2),Math.round(r.top+r.height/2),i.id]); })()`);
  if (sb && sb !== 'none') {
    const [sx, sy, sid] = JSON.parse(sb);
    await tap(sx, sy);
    for (const ch2 of "قص") { await E(`(function(){const i=document.getElementById(${JSON.stringify(sid)}); i.value+=${JSON.stringify(ch2)}; i.dispatchEvent(new Event('input',{bubbles:true})); return 1;})()`); await sleep(420); }
  }
  await hold(1600);

  // ---- scene 2: LISP with the layer screen before the run
  await E("(function(){ try{ closePop(); }catch(e){} try{ doc.layers={0:{color:7},A:{color:3},B:{color:5}}; }catch(e){} return 1; })()");
  await hold(400);
  await E("(function(){ lispLayerPick('SCAF'); return 1; })()");
  await hold(1500);
  const lb = await E(`(function(){ const l=document.querySelector('#wiz label'); if(!l) return 'none'; const r=l.getBoundingClientRect(); return JSON.stringify([Math.round(r.left+r.width/2),Math.round(r.top+r.height/2)]); })()`);
  if (lb && lb !== 'none') { const [lx, ly] = JSON.parse(lb); await tap(lx, ly); }
  await hold(1200);
  const rb = await centerOf("#lp_run"); if (rb) { await moveTo(rb[0], rb[1], 10, 18); await hold(700); }
  await hold(900);
  await E("(function(){ const w=document.getElementById('wiz'); if(w) w.remove(); return 1; })()");

  // ---- scene 3: PDF in, drawing out
  if (PDF && fs.existsSync(PDF)) {
    const b64 = fs.readFileSync(PDF).toString("base64");
    await E("(function(){ try{ doc.ents.length=0; doc.raw=[]; }catch(e){} fit&&fit(1); draw&&draw(true); return 1; })()");
    await hold(700);
    await E(`(async function(){ try{
      const bin=atob(${JSON.stringify(b64)}); const u8=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
      pdfImportOpen(new File([u8],'plan.pdf',{type:'application/pdf'})); return 1; }catch(e){ return 'EXC '+e.message; } })()`);
    await hold(1400);
    const ok = await E(`(function(){ const b=[...document.querySelectorAll('button')].find(x=>/كل الصفحات|حوّل المحدد/.test(x.textContent||'')); if(!b) return 'none'; const r=b.getBoundingClientRect(); return JSON.stringify([Math.round(r.left+r.width/2),Math.round(r.top+r.height/2)]); })()`);
    if (ok && ok !== 'none') { const [bx, by] = JSON.parse(ok); await tap(bx, by); }
    await hold(2600);
  }
  await hold(800);
  await send("Page.stopScreencast");
  await sleep(200);

  // ---- mux: each frame lasts until the next one, so the timing is the recording's own
  const n = frames.length;
  if (!n) { console.log("no frames captured"); process.exit(1); }
  let list = "";
  for (let i = 0; i < n; i++) {
    const f = path.join(FR, "f" + String(i).padStart(5, "0") + ".png");
    fs.writeFileSync(f, Buffer.from(frames[i].data, "base64"));
    const dur = (i + 1 < n ? frames[i + 1].t - frames[i].t : 0.5);
    list += "file '" + f + "'\nduration " + Math.max(0.02, dur).toFixed(3) + "\n";
  }
  list += "file '" + path.join(FR, "f" + String(n - 1).padStart(5, "0") + ".png") + "'\n";
  fs.writeFileSync(path.join(FR, "list.txt"), list);
  const ff = spawnSync("ffmpeg", ["-y", "-f", "concat", "-safe", "0", "-i", path.join(FR, "list.txt"),
    "-vf", "scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,fps=30",
    "-pix_fmt", "yuv420p", "-c:v", "libx264", "-preset", "medium", "-crf", "23", "-movflags", "+faststart", OUT], { encoding: "utf8" });
  const dur = frames.length > 1 ? (frames[frames.length - 1].t - frames[0].t) : 0;
  console.log(JSON.stringify({ frames: n, seconds: +dur.toFixed(1), out: OUT, ffmpeg: ff.status === 0 ? "ok" : (ff.stderr || "").slice(-400) }));
  ws.close(); ch.kill(); process.exit(0);
})().catch(e => { console.log("ERR " + e.message); process.exit(1); });
