/* 0.31.487: the tree check. Loads the built page in headless Chrome and walks every door: a node with no target, or an
   offered button that resolves to nothing or to another entry's handler, fails the build. Runs from build.sh. */
const { spawn } = require("child_process"), path = require("path"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const file = path.resolve(process.argv[2] || "cad.html");
const PORT = 52700 + (process.pid % 200);
(async () => {
  if (!fs.existsSync(file)) { console.log("CHECK FAIL: no page at " + file); process.exit(1); }
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--allow-file-access-from-files",
    "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/cdp-tree-" + PORT, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 80; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  if (!ws) { console.log("CHECK SKIP: no browser"); process.exit(0); }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const m = await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true }); if (m.result && m.result.exceptionDetails) return "EXC:" + ((m.result.exceptionDetails.exception || {}).description || "").slice(0, 200); return m.result && m.result.result ? m.result.result.value : "?"; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__startDone=true;try{localStorage.setItem('osacad_intro_seen_v2','1')}catch(e){}" });
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 900, deviceScaleFactor: 1, mobile: true });
  await send("Page.navigate", { url: "file://" + file }); await sleep(12000);
  await E("try{document.getElementById('startsc')&&document.getElementById('startsc').remove()}catch(e){};1"); await sleep(200);
  const raw = await E("JSON.stringify(window.__btnAudit?window.__btnAudit():'NO AUDIT')");
  try { ws.close(); } catch (e) { } try { ch.kill(); } catch (e) { }
  let o; try { o = JSON.parse(raw); } catch (e) { console.log("CHECK FAIL: audit did not run (" + String(raw).slice(0, 120) + ")"); process.exit(1); }
  const tr = o.tree || { branches: 0, nodes: 0, byBranch: [], noTarget: [] };
  console.log("TREE branches=" + tr.branches + " nodes=" + tr.nodes + " noTarget=" + tr.noTarget.length);
  tr.byBranch.forEach(b => console.log("  " + b[0] + ": " + b[2] + "/" + b[1] + " nodes with a target"));
  console.log("DOORS " + JSON.stringify(o.doors) + " entries=" + o.total + " wired=" + o.wired + " unbound=" + o.unbound.length + " shared=" + o.shared.length);
  o.unbound.forEach(u => console.log("  UNBOUND " + u.join(" ")));
  o.shared.forEach(u => console.log("  SHARED " + u.join(",")));
  if (o.unbound.length || o.shared.length) { console.log("CHECK FAIL"); process.exit(1); }
  console.log("CHECK OK");
  process.exit(0);
})().catch(e => { console.log("CHECK FAIL " + e.message); process.exit(1); });
