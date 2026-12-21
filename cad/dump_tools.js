// Ordered inventory of every icon the app shows, for the PDF: the top bar, the rail, and the «كل الأدوات» panel
// in the order the panel draws them. Each row: section, id, Arabic label as the app prints it, its Latin key,
// its icon markup, and what kind of action it is (canvas tool / panel / plain action).
const { spawn } = require("child_process");
const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 40900 + (process.pid % 300);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--window-size=412,915", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/inv_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").split("\n")[0]; return r.result ? r.result.value : undefined; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file:///tmp/osacad-new/cad/cad.html" }); await sleep(3000);

  const out = await E(`(function(){
    const rows = [], seen = new Set();
    const push = (section, id, extra) => { if (!id || seen.has(section + '|' + id)) return; seen.add(section + '|' + id);
      const ico = (typeof ICOAL !== 'undefined' && ICOAL[id]) || id;
      let kind = 'action';
      try { if (PANEL_TOOLS.has(id)) kind = 'panel'; else if (isCanvasTool(id)) kind = 'canvas'; } catch (e) { }
      rows.push(Object.assign({ section, id, kind,
        label: (function(){ try { return t(id); } catch (e) { return id; } })(),
        key: (typeof KEYS !== 'undefined' && KEYS[id]) || '',
        ico, svg: (typeof ICO !== 'undefined' && ICO[ico]) ? svgI(ico, 24) : '',
        locked: !!(window.__LK && window.__LK(id)) }, extra || {})); };
    [...document.getElementById('bar').querySelectorAll('button')].forEach(b => push('topbar', b.id || (b.textContent || '').trim(), { label: (b.getAttribute('aria-label') || b.textContent || '').trim() }));
    [...document.getElementById('dock').querySelectorAll('button')].forEach(b => push('dock', b.id || (b.textContent || '').trim(), { label: (b.getAttribute('aria-label') || b.textContent || '').trim() }));
    try { QL_IDS.forEach(id => push('quick', id)); } catch (e) { }
    try { BASIC_IDS.forEach(id => push('basic', id)); } catch (e) { }
    try { [['draw','g_draw'],['modify','g_modify'],['annotate','g_annotate'],['select','g_select']].forEach(([g]) => GROUPS[g].forEach(id => push(g, id))); } catch (e) { }
    try { FILEIDS.forEach(id => push('file', id)); } catch (e) { }
    return JSON.stringify(rows); })()`);
  if (typeof out === "string" && out.startsWith("EXC:")) { console.log(out); }
  const rows = JSON.parse(out);
  fs.writeFileSync("/tmp/tools_inventory.json", JSON.stringify({ taken: new Date().toISOString(), rows }, null, 1));
  const by = {}; rows.forEach(r => by[r.section] = (by[r.section] || 0) + 1);
  console.log("rows " + rows.length, JSON.stringify(by));
  console.log(rows.filter(r => !r.label || r.label === r.id).map(r => r.section + ":" + r.id).join(" ") || "every row has a label");
  ws.close(); ch.kill(); process.exit(0);
})().catch(e => { console.log("ERR " + e.message); process.exit(1); });
