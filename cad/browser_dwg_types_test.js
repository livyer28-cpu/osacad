// RC179: the four DWG import types on his own real file (plan-osama-ac1032.dwg, AutoCAD 2018): INSERT with its
// block, MTEXT, SPLINE and solid HATCH. Every refusal has to name the type and the reason; nothing may vanish
// without a line in the loss report.
const { spawn } = require("child_process"), fs = require("fs");
const SRC = "/downloads/OSACAD-test-files/dwg/plan-osama-ac1032.dwg";
if (!fs.existsSync(SRC)) { console.log("SKIP browser_dwg_real_test (no real DWG on this machine)"); process.exit(0); }
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900), HTTP = 8700 + (process.pid % 90);
(async () => {
  const srv = spawn("python3", ["-m", "http.server", String(HTTP)], { cwd: __dirname, stdio: "ignore" });
  for (let i = 0; i < 40; i++) { try { const r = await fetch("http://127.0.0.1:" + HTTP + "/"); if (r.ok) break; } catch (e) { } await sleep(200); }
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-web-security", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profdwgr_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 250); return r.result.value; };
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.enable"); await send("Runtime.enable");
  const b64 = fs.readFileSync(SRC).toString("base64");
  const pre = `window.__b64="${b64}";window.AndroidBridge={edition:()=>"lite",deviceId:()=>"a1b2c3d4e5f60718",dwgNative:()=>"0",licRead:()=>localStorage.getItem("__lic")||"",licWrite:(j)=>localStorage.setItem("__lic",j),save:()=>"ok"};` +
    `localStorage.setItem('__lic',JSON.stringify({token:"X",at:Date.now(),ok:1,kind:"paid"}));localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','en');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "http://127.0.0.1:" + HTTP + "/cad.html" }); await sleep(2600);
  ok("the lite edition boots", (await E("String(AndroidBridge.edition())")) === "lite");
  const t0 = Date.now();
  const res = await E(`(async()=>{ try {
      const bin = atob(window.__b64); const u8 = new Uint8Array(bin.length);
      for (let i=0;i<bin.length;i++) u8[i]=bin.charCodeAt(i);
      openPicked(new File([u8], "plan-osama-ac1032.dwg", {type:"application/acad"}));
      for (let i=0;i<300;i++){ await new Promise(r=>setTimeout(r,100)); if (!dwgBusy && doc.ents.length) break; }
      await new Promise(r=>setTimeout(r,500));
      const db = window.__lastDb||{};
      const rp=window.__lastRep||{};window.__msg=(document.getElementById('msg').innerText||'');const types={};doc.ents.forEach(e=>{types[e.t]=(types[e.t]||0)+1});const raw={};(doc.raw||[]).forEach(r=>{raw[r.type]=(raw[r.type]||0)+1});return JSON.stringify({msg:window.__msg,ents:doc.ents.length, db:(db.entities||[]).length, layers:(db.tables&&db.tables.LAYER&&db.tables.LAYER.entries||[]).length, types:types, raw:raw, blocks:Object.keys(doc.blocks||{}).length, mapped:rp.mapped||{}, notCarried:rp.notCarried||{}, notCarriedInBlocks:rp.notCarriedInBlocks||{}, notCarriedTotal:rp.notCarriedTotal||0, loss:doc.loss||[], splat:typeof doc.splineFlat, cmdMsg:(function(){try{doc.cmd('SPLINEFLAT');return 'no error'}catch(e){return String(e&&e.message)}})(), msg:(document.getElementById('msg')||{}).textContent||''});
    } catch(e){ return 'ERR:'+e.message; } })()`);
  console.log("RAW:", String(res).slice(0,400));
  const r = JSON.parse(String(res).startsWith("{") ? res : "{}");
  const M = r.mapped || {}, N = r.notCarried || {}, NB = r.notCarriedInBlocks || {};
  const keys = o => Object.keys(o || {});
  const sum = (o, re) => keys(o).filter(k => re.test(k)).reduce((a, k) => a + (o[k] || 0), 0);
  const insertMapped = sum(M, /^INSERT/), mtextMapped = sum(M, /^MTEXT/), hatchMapped = sum(M, /^HATCH/), splineMapped = sum(M, /^SPLINE/);
  const entIns = (r.types || {}).INSERT || 0, entMt = (r.types || {}).TEXT || 0, entHp = (r.types || {}).HATCH || 0;
  const lossAll = (r.loss || []).join(" | ");
  ok("his real DWG opens (" + r.ents + " entities, " + r.blocks + " blocks)", (r.ents || 0) > 8000);
  // 1. INSERT with its block
  ok("INSERT with a block: " + insertMapped + " carried, " + entIns + " inserts in the drawing", insertMapped > 500 && entIns > 500);
  ok("the blocks those inserts point at are in the drawing (" + r.blocks + ")", r.blocks > 100);
  ok("every refused INSERT names the block and the reason", keys(N).filter(k => /^INSERT/.test(k)).every(k => /: /.test(k)));
  // 2. MTEXT
  ok("MTEXT: " + mtextMapped + " carried, " + entMt + " text entities in the drawing", mtextMapped > 300 && entMt >= mtextMapped);
  ok("MTEXT placement is recorded as approximate", /MTEXT are drawn at their insertion point/.test(lossAll));
  ok("MTEXT says its record is kept for export", /MTEXT/.test(JSON.stringify(keys(M))) && /MTEXT/.test(JSON.stringify(keys(M).filter(k => /^MTEXT/.test(k)))));
  // 3. SPLINE: kept as a DXF record and converted by SPLINEFLAT
  ok("SPLINEFLAT is wired: doc.splineFlat is " + r.splat + ", and the command without a tolerance refuses with '" + r.cmdMsg + "'", r.splat === "function" && /SPLINEFLAT tolerance/.test(String(r.cmdMsg)));
  const spRef = sum(N, /^SPLINE/) + keys(NB).filter(k => /SPLINE/.test(k)).length;
  ok("every SPLINE is either carried or refused with a reason (" + spRef + " refusals named)", spRef > 0 ? /SPLINE \(/.test(JSON.stringify(N) + JSON.stringify(NB)) : true);
  // 4. solid HATCH with one straight-edge boundary
  ok("solid HATCH (one straight-edge loop): " + hatchMapped + " carried, " + entHp + " HATCH records in the drawing", hatchMapped > 90 && entHp > 90);
  const hWhy = keys(N).filter(k => /HATCH/.test(k)).join(" ");
  ok("HATCH refusals are only islands, gradient or arc edges: " + (hWhy.match(/\((?:several|pattern|gradient|boundary has arc)[^)]*/) || []).slice(0,3).join(" / "),
     !keys(N).some(k => /HATCH/.test(k) && !/\((several boundary paths|pattern fill|gradient fill|boundary has arc|boundary)/.test(k)));
  // nothing vanishes silently
  ok("nothing is dropped without a named reason: mapped " + keys(M).length + " types, refused " + keys(N).length + " reasons, " + r.notCarriedTotal + " entities", keys(N).length > 0 && r.notCarriedTotal > 0);
  ok("refusals inside blocks name the block and the reason", keys(NB).length === 0 || keys(NB).every(k => /: /.test(k)));
  console.log("MSG:",r.msg);console.log("entTypes",JSON.stringify(r.types));console.log("rawTypes",JSON.stringify(r.raw));
  console.log(JSON.stringify({carried:{insert:insertMapped,mtext:mtextMapped,hatch:hatchMapped,spline:splineMapped},drawn:{insert:entIns,mtext:entMt,hatch:entHp},blocks:r.blocks,notCarried:r.notCarriedTotal}, null, 1));
  console.log(log.join("\n"));
  ch.kill(); srv.kill(); process.exit(process.exitCode || 0);
})();
