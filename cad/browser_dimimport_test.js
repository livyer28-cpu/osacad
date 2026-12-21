// Imported DIMENSION records are drawn from their own dimension block, and the export keeps them as real
// DIMENSION records with their DIMSTYLE and their block in BLOCKS (never exploded into lines and text).
const { spawn } = require("child_process"), fs = require("fs");
const SRC = "/downloads/OSACAD-test-files/dwg/plan-osama-ac1032.dwg";
if (!fs.existsSync(SRC)) { console.log("SKIP browser_dimimport_test (no real DWG on this machine)"); process.exit(0); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900), HTTP = 8700 + (process.pid % 90);
(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(HTTP)], { cwd: __dirname, stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { const r = await fetch("http://127.0.0.1:" + HTTP + "/"); if (r.ok) break; } catch (e) { } await sleep(200); }
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-web-security", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profdim_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1; };
  const b64 = fs.readFileSync(SRC).toString("base64");
  await send("Page.enable"); await send("Runtime.enable");
  const pre = `window.__dwgB64="${b64}";window.AndroidBridge={edition:()=>"full",deviceId:()=>"a1b2c3d4e5f60718",dwgNative:()=>"0",licRead:()=>localStorage.getItem('__lic'),licWrite:(v)=>localStorage.setItem('__lic',v)};localStorage.setItem('__lic',JSON.stringify({token:"X",at:Date.now(),ok:1,kind:"paid"}));localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','en');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "http://127.0.0.1:" + HTTP + "/cad.html" }); await sleep(2700);
  const script = [
    "(async()=>{ try {",
    " const bin=atob(window.__dwgB64); const u8=new Uint8Array(bin.length); for(let i=0;i<bin.length;i++)u8[i]=bin.charCodeAt(i);",
    " openPicked(new File([u8],'plan.dwg',{type:'application/acad'}));",
    " for(let i=0;i<200;i++){ await new Promise(x=>setTimeout(x,100)); if(!dwgBusy && doc.ents.length) break; }",
    " await new Promise(x=>setTimeout(x,400));",
    " const dims=doc.raw.filter(r=>r.type==='DIMENSION');",
    " const geo=CAD.dimGeom(doc);",
    " const xb=(doc.xraw&&doc.xraw.blocks)?doc.xraw.blocks.map(b=>b.name):[];",
    " const names=dims.map(d=>{const p=d.pairs.find(q=>q[0]===2);return p?p[1]:null;});",
    " const covered=names.filter(n=>xb.indexOf(n)>=0).length;",
    " const dxf=CAD.toDXF(APP.doc,{allowLoss:true});",
    " const NL=String.fromCharCode(10), mark=ty=>NL+'0'+NL+ty+NL;",
    " const iE=dxf.indexOf(NL+'ENTITIES'+NL), iB=dxf.indexOf(NL+'BLOCKS'+NL);",
    " const ent=dxf.slice(iE), blk=dxf.slice(iB,iE);",
    " const cnt=(part,ty)=>part.split(mark(ty)).length-1;",
    " return JSON.stringify({rawDims:dims.length, prims:geo.length, covered:covered, xrawBlocks:xb.length,",
    "   dimRecords:cnt(ent,'DIMENSION'), blocks:cnt(blk,'BLOCK'), ents:doc.ents.length});",
    "} catch(e){ return 'ERR:'+e.message } })()"
  ].join("\n");
  const r = await E(script);
  if (typeof r === "string" && r.startsWith("ERR")) { console.log("FAIL import: " + r); process.exit(1); }
  const o = JSON.parse(r);
  ok("every imported dimension has its drawing block carried (" + o.covered + " of " + o.rawDims + ")", o.rawDims > 0 && o.covered === o.rawDims);
  ok("dimGeom draws them (" + o.prims + " primitives from " + o.rawDims + " dimensions)", o.prims >= o.rawDims);
  ok("the export keeps them as real DIMENSION records (" + o.dimRecords + ")", o.dimRecords === o.rawDims);
  ok("their blocks are written into BLOCKS (" + o.blocks + " BLOCK records)", o.blocks >= 504);
  ok("no page errors", errs.length === 0);
  try { ch.kill("SIGKILL"); } catch (e) { }
  try { srv.kill(); } catch (e) { }
  process.exit(process.exitCode || 0);
})();
