// Screenshot driver for the icon manual. For each tool it does the same three things the reader would do:
// finds the icon in the app, taps it, and works it - capturing the screen at each step together with the exact
// prompt the app printed. Nothing is drawn by the driver: the pictures are the app's own screens.
//
//   node cad/shot_tools.js --jobs=/tmp/jobs.json --out=/downloads/pdfshots
//
// jobs.json: [{ id, section, kind, steps: [ {type:"point",v:"800,800"} | {type:"text",v:"..."} | {type:"tap"} ] }]
const { spawn } = require("child_process");
const fs = require("fs");
const path = require("path");
const sleep = ms => new Promise(r => setTimeout(r, ms));

const arg = n => { const a = process.argv.find(x => x.startsWith("--" + n + "=")); return a ? a.split("=").slice(1).join("=") : null; };
const JOBS = JSON.parse(fs.readFileSync(arg("jobs"), "utf8"));
const OUT = arg("out") || "/downloads/pdfshots";
const ONLY = arg("only") ? arg("only").split(",") : null;
fs.mkdirSync(OUT, { recursive: true });

const PORT = 41200 + (process.pid % 200);
const FIXTURE = `(function(){ try{
  doc.ents.length = 0; doc.raw = [];
  doc.line([0,0],[4000,0]); doc.line([4000,0],[4000,3000]); doc.line([4000,3000],[0,3000]); doc.line([0,3000],[0,0]);
  doc.circle([2000,1500],700);
  doc.line([600,600],[1600,600]);
  doc.line([600,2200],[1600,2200]);
  fit(1); draw(true); return "ok " + doc.ents.length;
}catch(e){ return "EXC " + e.message; } })()`;

(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915", "--force-device-scale-factor=2", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/shots_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 80; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").split("\n")[0]; return r.result ? r.result.value : undefined; };
  const shot = async (file, clip) => { const p = { format: "png" }; if (clip) p.clip = Object.assign({ scale: 1 }, clip); const r = await send("Page.captureScreenshot", p); fs.writeFileSync(path.join(OUT, file), Buffer.from(r.result.data, "base64")); return file; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });

  const report = [];
  for (const job of JOBS) {
    if (ONLY && !ONLY.includes(job.id)) continue;
    await send("Page.navigate", { url: "file:///tmp/osacad-new/cad/cad.html" }); await sleep(2600);
    const fix = await E(FIXTURE); await sleep(400);
    const rec = { id: job.id, section: job.section, kind: job.kind, fixture: fix, steps: [] };

    // 1. where the icon lives: the panel / bar / rail with the row in view
    const where = await E(`(function(){
      const sec = ${JSON.stringify(job.section)}, tid = ${JSON.stringify(job.id)};
      try {
        if (sec === 'topbar' || sec === 'dock') {
          const host = document.getElementById(sec === 'topbar' ? 'bar' : 'dock');
          const b = host && [...host.querySelectorAll('button')].find(x => (x.id || x.textContent.trim()) === tid);
          if (!b) return JSON.stringify({ ok: false });
          const r = b.getBoundingClientRect(); return JSON.stringify({ ok: true, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)] });
        }
        const view = sec === 'file' ? 'file' : sec;
        showMenu(view); closeFly && closeFly();
        let b = null;
        const rows = [...pop.querySelectorAll('button')];
        b = rows.find(x => x.dataset.t === tid || x.dataset.b === tid) || rows.find(x => (x.textContent || '').indexOf(tid) >= 0);
        if (!b) return JSON.stringify({ ok: false, rows: rows.length });
        b.scrollIntoView({ block: 'center' });
        const r = b.getBoundingClientRect(), pr = pop.getBoundingClientRect();
        return JSON.stringify({ ok: true, rect: [Math.round(r.left), Math.round(r.top), Math.round(r.width), Math.round(r.height)], panel: [Math.round(pr.left), Math.round(pr.top), Math.round(pr.width), Math.round(pr.height)] });
      } catch (e) { return JSON.stringify({ ok: false, err: e.message }); } })()`);
    const w = JSON.parse(where || '{"ok":false}');
    rec.where = w;
    if (w.ok && w.panel) {
      const [px, py, pw, ph] = w.panel, ry = w.rect[1] - py;
      const top = Math.max(0, Math.min(Math.max(0, ry - 120), Math.max(0, ph - 300)));
      await shot(job.id + "-a.png", { x: px, y: py + top, width: pw, height: Math.min(ph - top, 420) });
    } else if (w.ok) {
      await shot(job.id + "-a.png", { x: 0, y: Math.max(0, w.rect[1] - 40), width: 412, height: Math.min(200, 915 - w.rect[1] + 40) });
    } else {
      await shot(job.id + "-a.png");
    }

    // 2. tap it the way the icon taps it, then read what the app asked for
    const tap = await E(`(function(){ try {
      const sec = ${JSON.stringify(job.section)}, tid = ${JSON.stringify(job.id)};
      if (sec === 'topbar' || sec === 'dock') { const host = document.getElementById(sec === 'topbar' ? 'bar' : 'dock'); const b = host && [...host.querySelectorAll('button')].find(x => (x.id || x.textContent.trim()) === tid); if (!b) return 'nobtn'; b.click(); }
      else { showMenu(${JSON.stringify(job.section === 'file' ? 'file' : job.section)}); const rows = [...pop.querySelectorAll('button')]; const b = rows.find(x => x.dataset.t === tid || x.dataset.b === tid); if (!b) return 'norow'; b.click(); }
      return 'tapped'; } catch (e) { return 'EXC ' + e.message; } })()`);
    await sleep(700);
    const msg = () => E(`(function(){ const b = document.getElementById('botwrap'), i = document.getElementById('cmd');
      return [(b ? (b.innerText || '').replace(/\\s+/g, ' ').trim() : ''), '| placeholder: ' + (i ? i.placeholder : '')].join(' '); })()`);
    rec.tap = tap; rec.prompt0 = await msg();
    await shot(job.id + "-b.png");

    // 3. work it: type the points and values the tool asks for
    for (let k = 0; k < (job.steps || []).length; k++) {
      const s = job.steps[k];
      if (s.type === "text") {
        await E(`(function(){ const i = document.getElementById('cmd'); i.value = ${JSON.stringify(s.v)}; runCmd(); return 1; })()`);
      } else if (s.type === "tap") {
        await E(`(function(){ const c = document.getElementById('cv'); if (!c) return 0; const r = c.getBoundingClientRect(); return 1; })()`);
      } else {
        await E(`(function(){ const i = document.getElementById('cmd'); i.value = ${JSON.stringify(s.v)}; runCmd(); return 1; })()`);
      }
      await sleep(450);
      rec.steps.push({ k, input: s.v || s.type, prompt: await msg() });
      await shot(job.id + "-s" + (k + 1) + ".png");
    }
    await sleep(300);
    rec.final = await msg();
    rec.ents = await E(`(function(){ try { return doc.ents.length; } catch (e) { return -1; } })()`);
    await shot(job.id + "-z.png");
    report.push(rec);
    console.log(job.id, "|", job.section, "|", tap, "|", (rec.prompt0 || "").slice(0, 70), "| ents", rec.ents);
  }
  fs.writeFileSync(path.join(OUT, "_report.json"), JSON.stringify(report, null, 1));
  ws.close(); ch.kill(); process.exit(0);
})().catch(e => { console.log("ERR " + e.message); process.exit(1); });
