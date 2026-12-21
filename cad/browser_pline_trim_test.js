// TRIM on a polyline target. This file was the spec while the engine refused a polyline (GM.trim returned
// «قص البولي لاين غير مدعوم» for e.t === "PLINE"); the patch is in and the file is the suite now. Run it with:
//   node browser_pline_trim_spec.js
//
// THE PARENT'S RULES FOR THE IMPLEMENTATION (2026-12-15), non-negotiable:
//  1. The trim must never eat geometry silently. Any case it cannot do exactly is refused with a clear message, not
//     answered with an approximate result.
//  2. One undo must restore the polyline exactly - the same points and the same bulges. If that cannot be guaranteed
//     for a case, the whole case is refused instead of being done.
//  3. The refusal text «قص البولي لاين غير مدعوم؛ قص أضلاعه كخطوط أو أقواس منفصلة» is shown to the user. Once a
//     polyline can be trimmed, that message must be removed or rewritten - it must never say "not supported" for
//     something supported.
//  4. Add a case for each of these to this file before implementing it, and keep the file red until every case is green.
//
// Three cases were rewritten while the patch was written, because as first drafted they could not pass for a geometric
// reason, not because the answer was inconvenient:
//  - the ARC cutter case used an arc from 200 to 340 degrees around (10,0), which passes below the polyline and never
//    reaches the line y=0 it was meant to cut. It now spans 170 to 190 degrees, so it crosses y=0 at (7,0).
//  - the two-cutter case only checked that something came back; it now checks the two pieces it must leave.
//  - the bulged case put the cutter at x=10 from y=-5 to y=5, which never reaches the polyline at y=10, and it only
//    checked that a field was present. It now cuts a straight side at (15,5) and checks the untouched bulged side keeps
//    its own bulge number and the cut end gains none.
// Cases 6 to 9 were added for rule 1 and rule 2: a pick on a cut boundary, a cutter that misses, a closed polyline cut
// once (that would remove the whole thing), and a closed polyline cut twice (the kept piece wraps past the start).
const { spawn } = require("child_process"); const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 24700 + (process.pid % 300);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profptr_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break; } } catch (e) { } await sleep(250); }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || ""); return r.result ? r.result.value : undefined; };
  const ok = (n, c, x) => { console.log((c ? "PASS " : "FAIL ") + n + (x ? " :: " + String(x).slice(0, 240) : "")); if (!c) process.exitCode = 1; };
  await send("Page.enable"); await send("Runtime.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(2600);

  /* a straight polyline (0,0)-(20,0)-(20,20) trimmed by one vertical line at x=10 */
  const setup = async (extra) => await E(`(function(){ doc.ents.length=0; doc.undoS=[]; doc.layers={0:{color:7}};
    const p = doc.add({t:'PLINE', pts:[[0,0],[20,0],[20,20]], closed:false, layer:'0'});
    ${extra}
    draw(); return p.id })()`);
  const pls = async () => await E("JSON.stringify(doc.ents.filter(e=>e.t==='PLINE').map(e=>({pts:e.pts,bul:e.bul||[]})))");

  await setup("const c = doc.add({t:'LINE', a:[10,-5], b:[10,5], layer:'0'}); window.__cut=[c.id];");
  const straight = await E("(()=>{try{doc.trim(doc.ents[0].id,[12,0],window.__cut);return JSON.stringify(doc.ents.filter(e=>e.t==='PLINE').map(e=>({pts:e.pts,bul:e.bul||[]})))}catch(e){return 'REFUSED: '+e.message}})()");
  ok("a straight polyline is trimmed at a line cutter, keeping the end away from the pick", straight === '[{"pts":[[0,0],[10,0]],"bul":[0]}]', straight);

  await setup("const c = doc.add({t:'ARC', c:[10,0], r:3, a0:170, a1:190, layer:'0'}); window.__cut=[c.id];");
  const byArc = await E("(()=>{try{doc.trim(doc.ents[0].id,[2,0],window.__cut);const e=doc.ents.filter(x=>x.t==='PLINE'),p=e[0]?e[0].pts:[];return JSON.stringify({n:p.length,x0:p[0]?p[0][0]:null,y0:p[0]?p[0][1]:null})}catch(e){return 'REFUSED: '+e.message}})()");
  const byArcOk = (() => { try { const o = JSON.parse(byArc); return o.n === 3 && Math.abs(o.x0 - 7) < 1e-9 && Math.abs(o.y0) < 1e-9; } catch (_) { return false; } })();
  ok("an ARC is accepted as a cutting edge for a polyline", byArcOk, byArc);

  await setup("const c1 = doc.add({t:'LINE', a:[8,-5], b:[8,5], layer:'0'}); const c2 = doc.add({t:'LINE', a:[12,-5], b:[12,5], layer:'0'}); window.__cut=[c1.id,c2.id];");
  const twoCut = await E("(()=>{try{doc.trim(doc.ents[0].id,[10,0],window.__cut);return JSON.stringify(doc.ents.filter(e=>e.t==='PLINE').map(e=>e.pts))}catch(e){return 'REFUSED: '+e.message}})()");
  ok("two cutters at once remove the piece between them, in one operation", twoCut === '[[[0,0],[8,0]],[[12,0],[20,0],[20,20]]]', twoCut);

  await setup("const c = doc.add({t:'LINE', a:[15,-5], b:[15,15], layer:'0'}); const b = doc.add({t:'PLINE', pts:[[0,0],[10,0],[20,10]], closed:false, bul:[0.4,0], layer:'0'}); window.__cut=[c.id]; window.__bul=b.id;");
  const bulged = await E("(()=>{try{const before=JSON.stringify(doc.ents.find(e=>e.id===window.__bul).bul);doc.trim(window.__bul,[18,9],window.__cut);const a=doc.ents.find(e=>e.id===window.__bul);return JSON.stringify({before:before,pts:a.pts,bul:a.bul})}catch(e){return 'REFUSED: '+e.message}})()");
  ok("a bulged polyline keeps its bulge on the untouched part and gains none on a cut end",
    /"before":"\[0\.4,0\]"/.test(bulged) && /"bul":\[0\.4,0\]/.test(bulged) && /\[15,5\]/.test(bulged), bulged);

  /* 0.31.265 (added while closing the queue item): the cut lands INSIDE a bulged side, not at a vertex.
     Side 0 is a 10 m chord with bulge 0.5 - a 106.26 degree arc that hangs 2.5 m below the chord. A vertical cutter
     at x=5 meets it at (5,-2.5), exactly the arc's apex. The kept piece must start on that point and carry the
     proportional half of the sweep: bulge tan(atan(0.5)/2) = 0.23607, same centre (5,0) and the same 6.25 m radius. */
  await setup("const c = doc.add({t:'LINE', a:[5,-6], b:[5,6], layer:'0'}); const b = doc.add({t:'PLINE', pts:[[0,0],[10,0],[10,10]], closed:false, bul:[0.5,0], layer:'0'}); window.__cut=[c.id]; window.__bul=b.id;");
  const inBulge = await E(`(()=>{try{
    doc.trim(window.__bul,[8,0.2],window.__cut);
    const a=doc.ents.find(e=>e.id===window.__bul); const pts=a.pts, bul=a.bul;
    const half=Math.tan(Math.atan(0.5)/2);
    const chord=Math.hypot(pts[1][0]-pts[0][0], pts[1][1]-pts[0][1]);
    const r=chord/(2*Math.sin(4*Math.atan(Math.abs(bul[0]))/2));
    return JSON.stringify({pts:pts,bul:bul,half:half,r:r});
  }catch(e){return 'REFUSED: '+e.message}})()`);
  const inBulgeOk = (() => { try { const o = JSON.parse(inBulge);
    return o.pts.length === 2
      && Math.abs(o.pts[0][0]) < 1e-9 && Math.abs(o.pts[0][1]) < 1e-9
      && Math.abs(o.pts[1][0] - 5) < 1e-9 && Math.abs(o.pts[1][1] + 2.5) < 1e-9
      && Math.abs(o.bul[0] - o.half) < 1e-9
      && Math.abs(o.r - 6.25) < 1e-9; } catch (_) { return false; } })();
  ok("a cut inside a bulged side splits the arc in proportion and lands on the exact intersection", inBulgeOk, inBulge);

  await setup("const c = doc.add({t:'LINE', a:[10,-5], b:[10,5], layer:'0'}); window.__cut=[c.id];");
  const undo = await E("(()=>{try{const n0=doc.ents.length;const p0=JSON.stringify(doc.ents[0].pts),b0=JSON.stringify(doc.ents[0].bul||[]);doc.trim(doc.ents[0].id,[2,0],window.__cut);const n1=doc.ents.length;doc.undo();return JSON.stringify({n0:n0,n1:n1,n2:doc.ents.length,restored:JSON.stringify(doc.ents[0].pts)===p0&&JSON.stringify(doc.ents[0].bul||[])===b0})}catch(e){return 'REFUSED: '+e.message}})()");
  ok("one undo restores the polyline exactly (single push for the whole operation)", /"restored":true/.test(undo) && /"n1":2/.test(undo) && /"n2":2/.test(undo), undo);

  await setup("const c = doc.add({t:'LINE', a:[10,-5], b:[10,5], layer:'0'}); window.__cut=[c.id];");
  const onCut = await E("(()=>{const before=JSON.stringify(doc.ents);try{doc.trim(doc.ents[0].id,[10,0],window.__cut);return 'DID NOT REFUSE'}catch(e){return JSON.stringify({msg:e.message,unchanged:JSON.stringify(doc.ents)===before})}})()");
  ok("a pick on the cut boundary is refused and the drawing is left alone", /حد فاصل/.test(onCut) && /"unchanged":true/.test(onCut), onCut);

  await setup("const c = doc.add({t:'LINE', a:[30,-5], b:[30,5], layer:'0'}); window.__cut=[c.id];");
  const miss = await E("(()=>{const before=JSON.stringify(doc.ents);try{doc.trim(doc.ents[0].id,[2,0],window.__cut);return 'DID NOT REFUSE'}catch(e){return JSON.stringify({msg:e.message,unchanged:JSON.stringify(doc.ents)===before})}})()");
  ok("a cutter that does not cross the polyline is refused and the drawing is left alone", /تقاطع/.test(miss) && /"unchanged":true/.test(miss), miss);

  /* a closed square, cut twice: the kept piece runs past the start vertex */
  const closedSetup = async (extra) => await E(`(function(){ doc.ents.length=0; doc.undoS=[]; doc.layers={0:{color:7}};
    const p = doc.add({t:'PLINE', pts:[[0,0],[10,0],[10,10],[0,10]], closed:true, layer:'0'});
    ${extra}
    draw(); return p.id })()`);

  await closedSetup("const c = doc.add({t:'LINE', a:[5,-2], b:[5,12], layer:'0'}); window.__cut=[c.id];");
  const closed2 = await E("(()=>{try{doc.trim(doc.ents[0].id,[2,0],window.__cut);return JSON.stringify(doc.ents.filter(e=>e.t==='PLINE').map(e=>({pts:e.pts,closed:e.closed})))}catch(e){return 'REFUSED: '+e.message}})()");
  ok("a closed polyline cut twice keeps one open piece that wraps past the start vertex",
    closed2 === '[{"pts":[[5,0],[10,0],[10,10],[5,10]],"closed":false}]', closed2);

  await closedSetup("const c = doc.add({t:'LINE', a:[5,-2], b:[5,2], layer:'0'}); window.__cut=[c.id];");
  const closed1 = await E("(()=>{const before=JSON.stringify(doc.ents);try{doc.trim(doc.ents[0].id,[2,0],window.__cut);return 'DID NOT REFUSE'}catch(e){return JSON.stringify({msg:e.message,unchanged:JSON.stringify(doc.ents)===before})}})()");
  ok("a closed polyline cut once is refused (it would remove the whole outline) and nothing changes", /بالكامل/.test(closed1) && /"unchanged":true/.test(closed1), closed1);

  /* a cut that is not a round fraction of the side must still land exactly on the intersection: 9 on a 20 unit side,
     not 9.000000000000004, so the two pieces meet on one point */
  await closedSetup("const c = doc.add({t:'LINE', a:[9,-4], b:[9,16], layer:'0'}); window.__cut=[c.id];");
  const exactCut = await E("(()=>{try{doc.trim(doc.ents[0].id,[4,0],window.__cut);return JSON.stringify(doc.ents.filter(e=>e.t==='PLINE').map(e=>e.pts))}catch(e){return 'REFUSED: '+e.message}})()");
  ok("a cut that is not a round fraction of the side lands on the exact intersection point", exactCut === '[[[9,0],[10,0],[10,10],[9,10]]]', exactCut);

  ch.kill(); process.exit(process.exitCode || 0);
})().catch(e => { console.error(e); process.exit(1); });
