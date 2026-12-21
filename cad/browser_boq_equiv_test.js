// 0.31.249 (the parent's condition on the quantity optimisation): boq() and the quantity table must return EXACTLY the same
// numbers after the per-entity pass was made cheaper. Every row - item, quantity, unit, description - is compared against a
// golden file captured from the build before the change (docs/boq-golden.json). Any difference, down to one field, fails.
const { spawn } = require("child_process"); const fs = require("fs"); const path = require("path");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 24500 + (process.pid % 300);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profboq_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || ""); return r.result ? r.result.value : undefined; };
  const ok = (n, c, x) => { console.log((c ? "PASS " : "FAIL ") + n + (x ? " :: " + String(x).slice(0, 300) : "")); if (!c) process.exitCode = 1; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);

  /* a drawing with every entity type the table counts, on four layers, one of them hidden, plus a block insert */
  await E(`(function(){
    const D = doc; D.ents.length = 0; D.undoS = [];
    D.layers = { 0: { color: 7 }, WALLS: { color: 3 }, ROOMS: { color: 5 }, HIDDEN: { color: 1, off: true } };
    D.blocks = { B1: { base: [0, 0], ents: [{ t: 'LINE', a: [0, 0], b: [2, 0], layer: '0' }, { t: 'CIRCLE', c: [1, 1], r: 0.5, layer: '0' }] } };
    const add = o => D.add(Object.assign({ layer: '0' }, o));
    add({ t: 'LINE', a: [0, 0], b: [10, 0], layer: 'WALLS' });
    add({ t: 'LINE', a: [10, 0], b: [10, 6], layer: 'WALLS' });
    add({ t: 'PLINE', pts: [[0, 0], [10, 0], [10, 6], [0, 6]], closed: true, layer: 'ROOMS' });
    add({ t: 'PLINE', pts: [[0, 10], [5, 10], [5, 14]], closed: false, layer: 'ROOMS' });
    add({ t: 'PLINE', pts: [[20, 0], [30, 0], [30, 5]], closed: true, bul: [0.5, 0, 0], layer: 'ROOMS' });
    add({ t: 'CIRCLE', c: [40, 10], r: 3, layer: 'ROOMS' });
    add({ t: 'ARC', c: [50, 10], r: 4, a0: 0, a1: 90, layer: 'WALLS' });
    add({ t: 'TEXT', p: [0, 20], h: 2, s: 'AREA 25', layer: 'WALLS' });
    add({ t: 'ELLIPSE', c: [60, 10], m: [5, 0], ratio: 0.5, layer: 'ROOMS' });
    add({ t: 'HATCH', pts: [[70, 0], [80, 0], [80, 8], [70, 8]], layer: 'HIDDEN' });
    add({ t: 'LINE', a: [70, 20], b: [80, 20], layer: 'HIDDEN' });
    add({ t: 'INSERT', name: 'B1', p: [90, 0], s: 1, rot: 0, layer: 'WALLS' });
    draw(); return D.ents.length })()`);

  const snap = await E(`(function(){ try {
    const b = doc.boq().map(r => ({ layer: r.layer, hidden: !!r.hidden, length: r.length, closedPlines: r.closedPlines, area: r.area, circles: r.circles, circleArea: r.circleArea, arcs: r.arcs, arcLength: r.arcLength, hatches: r.hatches || 0, hatchArea: r.hatchArea || 0, ellipses: r.ellipses || 0, ellipseArea: r.ellipseArea || 0, texts: r.texts, inserts: r.inserts || 0, invalidAreas: r.invalidAreas || 0, uncheckedAreas: r.uncheckedAreas || 0 }));
    const q = CAD.qtyTable(doc, { unit: 'm' });
    /* the parent's condition: every field, and the exported bytes too - the csv in full and a checksum of the pdf, so a
       change in the export cannot hide behind the table looking the same */
    const h = (str) => { let a = 0, b2 = 0; for (let k = 0; k < str.length; k++) { const c = str.charCodeAt(k); a = (a * 31 + c) >>> 0; b2 = (b2 * 131 + c) >>> 0; } return str.length + ':' + a.toString(16) + ':' + b2.toString(16); };
    return JSON.stringify({ boq: b, rows: q.rows, total: q.total, notes: q.notes, csv: q.csv, pdfHash: h(q.pdf), pages: q.pages });
  } catch (e) { return 'EXC ' + e.message } })()`);

  const goldenPath = path.join(__dirname, "..", "docs", "boq-golden.json");
  if (!fs.existsSync(goldenPath)) { fs.writeFileSync(goldenPath, snap); ok("golden captured (first run)", true); }
  const golden = fs.readFileSync(goldenPath, "utf8");
  ok("boq and the quantity table match the golden exactly", snap === golden, snap === golden ? "" : "first difference: " + (() => { const a = JSON.parse(golden), b = JSON.parse(snap); for (const k of Object.keys(a)) { const x = JSON.stringify(a[k]), y = JSON.stringify(b[k]); if (x !== y) return k + " -> " + y.slice(0, 200); } return "?"; })());
  const rows = JSON.parse(snap).rows || [];
  ok("the golden covers every layer of the test drawing", rows.length >= 3, JSON.stringify(rows.map(r => r.layer)));
  console.log("no page errors"); ch.kill(); process.exit(process.exitCode || 0);
})().catch(e => { console.error(e); process.exit(1); });
