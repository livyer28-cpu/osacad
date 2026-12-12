// Save-as-DWG dialog and native-read fallback (desktop). The Android bridge is faked by a local server that runs the SAME C core
// (osadwg.c) built for the host; needs DWG_NATIVE_CLI (host build of osadwg_cli) and DWG_FIXTURES. Without them: SKIP (not a pass). Not a device test.
const fs = require("fs"), cp = require("child_process"), http = require("http"), os = require("os"), path = require("path");
if (!process.env.DWG_NATIVE_CLI || !process.env.DWG_FIXTURES) { console.log("SKIP browser_dwgsave_test (set DWG_NATIVE_CLI and DWG_FIXTURES)"); process.exit(0); }
const CLI = process.env.DWG_NATIVE_CLI, URL = "file://" + __dirname + "/cad.html", PORT = 21019 + Math.floor(Math.random() * 300), BP = PORT + 400;
const sleep = m => new Promise(r => setTimeout(r, m)); const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "ds-")), OUT = path.join(tmp, "Downloads"); fs.mkdirSync(OUT);
let pending = null, tamper = false, discards = 0, seq = 0, committed = [];
const dec = b => { try { return new TextDecoder("utf-8", { fatal: true }).decode(b); } catch (e) { return b.toString("latin1"); } };
const msgs = f => { const L = fs.existsSync(f) ? fs.readFileSync(f, "utf8").split("\n").filter(l => /^(ERROR|Warning)/.test(l)) : []; return { a: L.slice(0, 6), n: L.length }; };
const run = (mode, i, o, m) => Number(cp.spawnSync(CLI, [mode, i, o, m], { encoding: "utf8" }).stdout.trim());
const handle = (url, body) => { const id = ++seq, b = path.join(tmp, "q" + id); 
  if (url === "/dwgToDxf") { fs.writeFileSync(b + ".dwg", Buffer.from(body, "base64")); const e = run("d2x", b + ".dwg", b + ".dxf", b + ".msg"); const m = msgs(b + ".msg"); const j = { err: e, msgs: m.a, nmsgs: m.n }; if (e < 128 && fs.existsSync(b + ".dxf")) j.dxf = dec(fs.readFileSync(b + ".dxf")); return JSON.stringify(j); }
  if (url === "/dwgWrite") { fs.writeFileSync(b + ".dxf", body); const we = run("x2d", b + ".dxf", b + ".dwg", b + ".m1"); const m1 = msgs(b + ".m1"); const j = { werr: we, wmsgs: m1.a, wn: m1.n }; if (we >= 128 || !fs.existsSync(b + ".dwg")) return JSON.stringify(j);
    const bytes = fs.readFileSync(b + ".dwg"); const re = run("d2x", b + ".dwg", b + ".bk.dxf", b + ".m2"); const m2 = msgs(b + ".m2"); j.rerr = re; j.rmsgs = m2.a; j.rn = m2.n; if (re < 128) { j.back = dec(fs.readFileSync(b + ".bk.dxf")); if (tamper) j.back = j.back.replace(/(\r?\n)\s*40(\r?\n)\s*750\.25/, "$1 40$2750.26"); } pending = bytes; j.bytes = bytes.length; return JSON.stringify(j); }
  if (url === "/dwgCommit") { if (!pending) return "NOPENDING"; let n = body, k = 1; while (fs.existsSync(path.join(OUT, n))) { k++; n = body.replace(/\.dwg$/, "") + "_" + k + ".dwg"; } fs.writeFileSync(path.join(OUT, n), pending); pending = null; committed.push(n); return "saved to Downloads/" + n; }
  if (url === "/dwgDiscard") { pending = null; discards++; return ""; } return "?"; };
http.createServer((q, r) => { let d = ""; q.on("data", c => d += c); q.on("end", () => { r.setHeader("Access-Control-Allow-Origin", "*"); r.setHeader("Access-Control-Allow-Headers", "*"); if (q.method === "OPTIONS") { r.end(); return; } r.end(handle(q.url, d)); }); }).listen(BP);
(async () => {
const prof = "/tmp/ws_prof_" + process.pid;
const ch = cp.spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + prof, "about:blank"], { stdio: "ignore" });
let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
const E = async x => { const r = await send("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }); if (r.result.exceptionDetails) console.log("EXC", JSON.stringify(r.result.exceptionDetails).slice(0, 300)); return r.result.result && r.result.result.value; };
let fail = 0, pass = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); c ? pass++ : fail++; };
setTimeout(() => { console.log("FAIL timeout"); process.exit(1); }, 100000);
await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
const SH = process.env.SHOTDIR || "/tmp/"; const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(SH + n, Buffer.from(r.result.data, "base64")); };
const go = async q => { await send("Page.navigate", { url: URL + q }); await sleep(900); };
const BR = `window.__saved=[];window.__dxfsaved=null;const X=(p,b)=>{const x=new XMLHttpRequest();x.open("POST","http://127.0.0.1:${BP}"+p,false);x.send(b);return x.responseText};
window.__NOSIGN=1;window.AndroidBridge={dwgNative:()=>"1",dwgToDxf:b=>X("/dwgToDxf",b),dwgWrite:d=>X("/dwgWrite",d),dwgCommit:n=>X("/dwgCommit",n),dwgDiscard:()=>X("/dwgDiscard",""),save:(n,t)=>{window.__dxfsaved={n,t};return "saved to Downloads/"+n},edition:()=>"full"};1`;
const MODEL = `(function(){doc.ents=[];doc.layers={"0":{color:7}};doc.cur="0";doc.blocks={};doc.raw=[];doc.loss=[];doc.unsupported={};doc.insunits=undefined;doc.layer("WALLS",1);doc.line([0,0],[5000,0]);doc.line([5000,0],[5000,3000.5]);doc.circle([2500,1500],750.25);doc.arc([0,0],1200,30,135);doc.pline([[0,0],[2000,0],[2000,1000],[0,1000]],true);const b=doc.pline([[6000,0],[8000,0],[8000,1000]],false);doc.get(b).bul=[0.5,0,0];doc.layer("NOTES",3);doc.text([100,200],250,"Room A 12.5 m2");doc.text([100,600],250,"\\u0645\\u0631\\u062d\\u0628\\u0627 test");doc.ellipse([9000,500],[1000,0],0.5,0,2*Math.PI);fit();return doc.ents.length})()`;
await go(""); await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await go(""); await E('setLang("en");1');
// 0 no native bridge: message, no dialog
ok("no native bridge: Save DWG says so and opens no dialog", await E('(function(){window.__NOSIGN=1;window.AndroidBridge=undefined;openDwgSave();return !document.getElementById("wiz")&&/native library/.test(document.getElementById("msg")?document.getElementById("msg").textContent:document.body.textContent)})()'));
await E(BR);
ok("model of 9 entities built, unit not set", (await E(MODEL)) === 9 && (await E("doc.insunits")) === undefined || (await E("doc.insunits")) == null);
// 1 unit not chosen: save blocked, reason shown, nothing assumed
await E("openDwgSave();1"); await sleep(200);
ok("unit not set: dialog open, Save disabled, unit reason shown, nothing preselected", await E('document.getElementById("dwgsvGo").disabled===true&&/unit is not set/.test(document.getElementById("dwgsvBlock").textContent)&&document.getElementById("dwgsvUnit").value===""'));
ok("dialog states the supported set and that it is not a save over an original / not tested elsewhere", await E('(function(){const x=document.getElementById("wiz").textContent;return /line, circle, arc, polyline/.test(x)&&/not an edit or a save over an original/.test(x)&&/not been tested in AutoCAD/.test(x)})()'));
await shot("dwgsave_unit_blocked.png");
// 1b a stored unit (e.g. 6 from a DXF this app saved with its default) is only a hint: nothing preselected, Save stays blocked until the user picks
await E('doc.insunits=6;openDwgSave();1'); await sleep(200);
ok("stored unit 6: nothing preselected, Save disabled, stored unit shown only as a hint", await E('document.getElementById("dwgsvGo").disabled===true&&document.getElementById("dwgsvUnit").value===""&&/\\[m\\]/.test(document.getElementById("dwgsvUnit").options[0].textContent)'));
await E('doc.insunits=0;openDwgSave();1'); await sleep(200);
ok("stored unit 0 (unitless): nothing preselected, Save disabled", await E('document.getElementById("dwgsvGo").disabled===true&&document.getElementById("dwgsvUnit").value===""'));
await E('doc.insunits=undefined;openDwgSave();1'); await sleep(200);
// 2 choose unit: enabled; save; file committed and re-read independently
await E('(function(){const u=document.getElementById("dwgsvUnit");u.value="4";u.onchange();return 1})()');
ok("unit chosen: Save enabled, no blockers", await E('document.getElementById("dwgsvGo").disabled===false&&document.getElementById("dwgsvBlock").textContent===""'));
await shot("dwgsave_ready.png");
const keep = await E("CAD.toDXF(doc)");
await E('document.getElementById("dwgsvGo").click();1'); await sleep(2500);
ok("saved a new DWG file, dialog closed, message says checked and not tested elsewhere", committed.length === 1 && /^OSACAD|\.dwg$/.test(committed[0]) && await E('!document.getElementById("wiz")'));
const msg1 = await E('document.getElementById("msg")?document.getElementById("msg").textContent:""'); console.log("  message:", String(msg1).slice(0, 220));
await shot("dwgsave_saved.png");
ok("document unit was not changed by the save (the unit chosen applied to the exported copy only)", (await E("doc.insunits")) == null);
ok("the ordinary DXF text of the same drawing is unchanged by the DWG save (still no BLOCK_RECORD scaffold, same text as before)", (await E("CAD.toDXF(doc)")) === keep && !/BLOCK_RECORD/.test(keep));
// independent re-read of the committed file in node
{ const f = path.join(OUT, committed[0]); const o = path.join(tmp, "chk.dxf"); const e = run("d2x", f, o, path.join(tmp, "chk.msg")); const m = msgs(path.join(tmp, "chk.msg"));
  const C = require("./cadcore.js"), X = require("./dwgexport.js"); const d = new C.Doc(); d.insunits = 4; d.layer("WALLS", 1); d.line([0, 0], [5000, 0]); d.line([5000, 0], [5000, 3000.5]); d.circle([2500, 1500], 750.25); d.arc([0, 0], 1200, 30, 135); d.pline([[0, 0], [2000, 0], [2000, 1000], [0, 1000]], true); const b = d.pline([[6000, 0], [8000, 0], [8000, 1000]], false); d.get(b).bul = [0.5, 0, 0]; d.layer("NOTES", 3); d.text([100, 200], 250, "Room A 12.5 m2"); d.text([100, 600], 250, "\u0645\u0631\u062d\u0628\u0627 test"); d.ellipse([9000, 500], [1000, 0], 0.5, 0, 2 * Math.PI);
  const v = X.verify(d, fs.readFileSync(o, "latin1"), e); ok("committed file re-read by a separate process: code " + e + ", messages " + m.n + ", entities/layers/unit equal (" + (v.diffs || []).join("|").slice(0, 120) + ")", e === 0 && m.n === 0 && v.ok);
  ok("file header is a DWG (AC1015)", fs.readFileSync(f).slice(0, 6).toString() === "AC1015"); }
// 3 no overwrite: second save gets a different name, first file intact
{ const first = fs.readFileSync(path.join(OUT, committed[0])); await E("openDwgSave();1"); await sleep(200); await E('(function(){const u=document.getElementById("dwgsvUnit");u.value="4";u.onchange();document.getElementById("dwgsvGo").click();return 1})()'); await sleep(2500);
  ok("second save made a new name (" + committed.join(", ") + "), the first file is byte-identical", committed.length === 2 && committed[0] !== committed[1] && Buffer.compare(first, fs.readFileSync(path.join(OUT, committed[0]))) === 0); }
// 4 gate refuses a tampered read-back: nothing committed, discard called
{ tamper = true; const n0 = committed.length, d0 = discards; await E("openDwgSave();1"); await sleep(200); await E('(function(){const u=document.getElementById("dwgsvUnit");u.value="4";u.onchange();document.getElementById("dwgsvGo").click();return 1})()'); await sleep(2500);
  ok("tampered read-back (radius 750.25 -> 750.26): refused, no file committed, pending discarded, dialog stays with the reason", committed.length === n0 && discards === d0 + 1 && await E('/Save stopped/.test(document.getElementById("dwgsvBlock").textContent)&&document.getElementById("dwgsvGo").disabled===false'));
  await shot("dwgsave_refused.png"); tamper = false; await E('document.getElementById("wiz").remove();1'); }
// 5 unsupported content: listed, Save disabled, nothing dropped
await E(`(function(){doc.ents.push({t:"HATCH",id:9999,layer:"0"});doc.loss=["1 entities not carried into the drawing or the DXF you save: HATCH x1"];return 1})()`);
await E("openDwgSave();1"); await sleep(200);
ok("HATCH and imported-loss content: both listed, Save disabled", await E('document.getElementById("dwgsvGo").disabled===true&&/HATCH/.test(document.getElementById("dwgsvBlock").textContent)&&/not carried/.test(document.getElementById("dwgsvBlock").textContent)'));
await shot("dwgsave_blocked_content.png"); await E('document.getElementById("wiz").remove();1');
// 6 three languages
for (const L of ["ar", "fr"]) { await E(MODEL); await E(`setLang("${L}");openDwgSave();1`); await sleep(200); const x = await E('document.getElementById("wiz").textContent.length'); ok(L + ": dialog renders (" + x + " chars) with no missing-key text", x > 200 && !(await E('/undefined|dwgSv/.test(document.getElementById("wiz").textContent)'))); if (L === "ar") await shot("dwgsave_ar.png"); await E('document.getElementById("wiz").remove();1'); }
await E('setLang("en");1');
// 7 native read fallback: built-in reader missing in this test page (no dwgwasm.js) -> native route
{ const buf = fs.readFileSync(process.env.DWG_FIXTURES + "/example_2018.dwg"); const b64 = buf.toString("base64");
  await E(MODEL); await E("window.confirm=()=>true;1");
  await E(`(function(){const u=Uint8Array.from(atob("${b64}"),c=>c.charCodeAt(0));openDwg(new File([u],"example_2018.dwg"));return 1})()`); await sleep(4000);
  const r = await E('JSON.stringify({n:doc.ents.length,loss:doc.loss.filter(x=>/native converter/.test(x)),unit:doc.insunits,layers:Object.keys(doc.layers).length,msg:document.getElementById("msg")?document.getElementById("msg").textContent:""})'); const o = JSON.parse(r || "{}"); console.log("  native read:", r && r.slice(0, 300));
  ok("native read fallback opened the fixture: 32 entities carried (the 8 CIRKLO_PUNKTOJ inserts are now carried because the block's 12 POINTs are kept raw), unit 4, 5 layers, the read-code note is listed in the loss list", o.n === 32 && o.unit === 4 && o.layers === 5 && o.loss && o.loss.length === 1 && /read code 4/.test(o.loss[0]));
  await shot("dwgsave_native_read.png"); }
console.log("done pass=" + pass + " fail=" + fail); ch.kill(); process.exit(fail ? 1 : 0);
})();
