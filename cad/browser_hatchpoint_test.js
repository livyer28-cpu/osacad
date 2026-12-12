// Synthetic HATCH/POINT import details panel in ar/fr/en (no decoder needed, uses DWGIMPORT.toDoc on a synthetic database). Screenshots go to SHOTDIR.
const { spawn } = require("child_process"), fs = require("fs"), path = require("path");
const PROF = "/tmp/prof_hp_"+process.pid, URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms)); fs.rmSync(PROF, { recursive: true, force: true });
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21028", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21028/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value; };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync((process.env.SHOTDIR || "/tmp/") + n, Buffer.from(r.result.data, "base64")); };
  let fail = 0, pass = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (c) pass++; else fail++; };
  const prof = "localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))";
  await send("Page.navigate", { url: URL }); await sleep(800); await E(prof); await send("Page.navigate", { url: URL }); await sleep(800); await E(prof); await send("Page.navigate", { url: URL }); await sleep(800); await E('setLang("en")');
  await E("APP.doc.cmd('LINE 0,0 5,0');APP.doc.cmd('LINE 5,0 5,5');APP.draw();window.confirm=()=>true;1");
  const fixture = `(() => { const ENT = (t, o) => Object.assign({ type: t, layer: "A", ownerBlockRecordSoftId: "1F", colorIndex: 256, lineType: "", lineweight: 29, isVisible: true, extrusionDirection: { x: 0, y: 0, z: 1 } }, o);
    const EDG = P => ({ boundaryPathTypeFlag: 1, numberOfEdges: P.length, edges: P.map((p, i) => { const q = P[(i + 1) % P.length]; return { type: 1, start: { x: p[0], y: p[1] }, end: { x: q[0], y: q[1] } }; }) });
    const HT = (paths, o) => ENT("HATCH", Object.assign({ handle: "D1", patternName: "SOLID", solidFill: 1, associativity: 1, numberOfBoundaryPaths: paths.length, boundaryPaths: paths, transparency: 40, gradientFlag: 0 }, o));
    const SQ = [[0, 0], [10, 0], [10, 10], [0, 10]];
    const db = { entities: [HT([EDG(SQ)]), ENT("POINT", { handle: "E1", position: { x: 3, y: 4, z: 5 }, thickness: 0, angle: 0 }), HT([EDG(SQ)], { solidFill: 0, patternName: "ANGLE" }), HT([EDG(SQ), EDG([[2, 2], [4, 2], [4, 4], [2, 4]])]), ENT("POINT", { handle: "E2", position: { x: 1, y: 1, z: 0 }, thickness: 0, angle: 0.5 })],
      header: { INSUNITS: 4 }, tables: { LAYER: { entries: [{ name: "A", colorIndex: 3, off: false, frozen: false }] }, BLOCK_RECORD: { entries: [{ name: "*Model_Space", handle: "1F" }] } } };
    const res = DWGIMPORT.toDoc(db, 0), d = res.doc, rp = res.report;
    Object.assign(APP.doc, { ents: d.ents, layers: d.layers, raw: d.raw || [], loss: d.loss, unsupported: d.unsupported || {}, blocks: d.blocks || {}, nid: d.nid, undoS: [], redoS: [], cur: "0", insunits: d.insunits }); fit(); draw(); openImportDetails(rp); return rp.mappedTotal + "/" + rp.notCarriedTotal; })()`;
  const txt = () => E("document.getElementById('wiz').textContent");
  for (const [lang, must, mustNot] of [
    ["ar", ["منسوب التهشير", "شفافية التهشير", "ارتباط التهشير", "عناصر POINT", "زاوية نظام إحداثيات المستخدم"], [/HATCH elevation/, /HATCH transparency/, /HATCH association/, /POINT entities are kept/, /UCS angle/]],
    ["fr", ["L\u2019élévation de la HATCH".replace("\u2019", "'"), "transparence de la HATCH", "association de la HATCH", "entités POINT", "angle SCU de point"], [/HATCH elevation/, /HATCH transparency/, /HATCH association/, /POINT entities are kept/, /UCS angle/]],
    ["en", ["HATCH elevation is not read by the DWG decoder", "HATCH transparency is not kept", "HATCH association with its boundary", "POINT entities are kept in the DXF", "UCS angle"], []]]) {
    await E('setLang("' + lang + '")'); await E("window.confirm=()=>true;1"); const r = await E(fixture); const T = await txt();     ok(lang + ": synthetic db maps 2 (solid HATCH + POINT) and refuses 3 (pattern HATCH, two-path HATCH, POINT with angle): " + r, r === "2/3");
    must.forEach(w => ok(lang + ": details panel contains translated text: " + w, T.includes(w)));
    mustNot.forEach(rx => ok(lang + ": no untranslated English leftover " + rx, !rx.test(T)));
    ok(lang + ": zero-elevation assumption is listed, not silent (panel mentions elevation line)", lang === "en" ? /elevation is not read/.test(T) : lang === "ar" ? /منسوب التهشير/.test(T) : /élévation de la HATCH/.test(T));
    ok(lang + ": POINT loss line stays one line (PDMODE note not split into its own line)", await E("(()=>{const w=document.getElementById('wiz');return ![...w.querySelectorAll('div')].some(d=>!d.children.length&&/^(the point display style|le style d|ونمط عرض)/.test(d.textContent.trim()))})()"));
    await E("document.getElementById('wiz').scrollTop=0;1"); await shot("osacad_hatchpoint_details_" + lang + "_top.png");
    await E("(()=>{const w=document.getElementById('wiz');w.scrollTop=w.scrollHeight;return 1})()"); await shot("osacad_hatchpoint_details_" + lang + "_end.png");
    ok(lang + ": last line of the panel is above the footer bar", await E("(()=>{const w=document.getElementById('wiz');const b=w.querySelector('.wbar').getBoundingClientRect();const l=[...w.querySelectorAll('div')].filter(e=>!e.children.length&&e.textContent.trim()).pop().getBoundingClientRect();return l.bottom<=b.top+1})()"));
    await E("(()=>{const w=document.getElementById('wiz');if(w)w.remove();return 1})()"); }
  console.log(fail ? "FAIL " + fail : "ALL OK " + pass + " PASS"); ch.kill(); process.exit(fail ? 1 : 0);
})();
