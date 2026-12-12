/* RC50: ANY open*() / closePop / locked tap cancels the pick (generic loop). (RC49: pick cancel on panels/menus/trays, cancel message after a refused replace, saved wizard values used by generate, floor plan corner wording. (RC48 base: design "generate" asks for an insertion point, draws there and zooms to it; level difference signed numbers. (base: reviewer minors of RC45 (whole-number never shows 0 for a non-zero value, arrow style on DIMRAD/DIMDIA, saved-style guard), the design entry expands an options list instead of launching, and hardware Back (__back) closes every panel like the in-app close/back. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { console.log((c?"PASS ":"FAIL ")+n); log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_r50_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + port, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + port + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const P = n => "[" + edition + "] " + n;
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true });
 if (edition === "trial") await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__integ="1";window.__NOSIGN=1;window.AndroidBridge={edition:()=>"trial",trialIntegrity:()=>window.__integ,trialSync:()=>{},save:()=>"ok",saveB64:()=>"ok",shareLast:()=>"ok",openOrder:u=>{}};` });
 await send("Page.navigate", { url: URL }); await sleep(900); await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await send("Page.navigate", { url: URL }); await sleep(1000);
 if (edition === "trial") { await E("window.__trialNet&&window.__trialNet(Date.now())"); await sleep(700); await E("(document.getElementById('trialnoteok')||{click(){}}).click()"); }
 await E("setLang('en')"); await E("window.__err=null;window.addEventListener('error',e=>{window.__err=String(e.message)});1");

 const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/downloads/" + n, Buffer.from(r.result.data, "base64")); };
 const btn = id => "document.getElementById('" + id + "')";
 const click = id => E(btn(id) + ".click();1");
 const cls = id => E(btn(id) + ".className");
 const has = id => E("!!" + btn(id));

 await E("setLang('en')"); await E("window.__err=null;window.addEventListener('error',e=>{window.__err=String(e.message)});1");
 ok("rail: Select icon exists", await has("dk_sel"));
 ok("rail: Erase icon exists", await has("dk_erase"));
 ok("rail: Ortho icon exists", await has("dk_ortho"));
 ok("the three are fixed (no data-dk, so no long-press drag or hide)", (await E("[...document.querySelectorAll('#dock .dk.fixed')].every(b=>!b.dataset.dk)")) === true);
 await click("dk_sel"); await sleep(250);
 ok("tap Select: the tool is SELECT and the icon is on (" + (await E("tool")) + ", " + (await cls("dk_sel")) + ")", (await E("tool")) === "SELECT" && /(^| )on( |$)/.test(await cls("dk_sel")));
 await E("window.confirm=()=>true;APP.doc.ents.length=0;APP.doc.push();APP.doc.line([0,0],[1000,0]);APP.doc.line([0,500],[1000,500]);view={s:0.2,ox:60,oy:400,init:1};sel.clear();sel.add(APP.doc.ents[0].id);draw();1"); await sleep(200);
 const n0 = await E("APP.doc.ents.length");
 await click("dk_erase"); await sleep(300);
 ok("tap Erase with one object selected deletes it (" + n0 + " -> " + (await E("APP.doc.ents.length")) + ")", (await E("APP.doc.ents.length")) === n0 - 1);
 ok("Erase is an action, never marked as a mode (" + (await cls("dk_erase")) + ")", !/(^| )on( |$)/.test(await cls("dk_erase")));
 ok("Select stays the active tool after erasing (" + (await E("tool")) + ")", (await E("tool")) === "SELECT" && /(^| )on( |$)/.test(await cls("dk_sel")));
 const o0 = await E("orthoOn");
 await click("dk_ortho"); await sleep(300);
 const o1 = await E("orthoOn");
 ok("tap Ortho flips the right-angle lock (" + o0 + " -> " + o1 + ") and shows it (" + (await cls("dk_ortho")) + ")", o0 !== o1 && /(^| )on( |$)/.test(await cls("dk_ortho")) === !!o1);
 await click("dk_ortho"); await sleep(300);
 ok("tap Ortho again flips it back (" + (await E("orthoOn")) + ")", (await E("orthoOn")) === o0);
 ok("no page error (" + (await E("window.__err")) + ")", (await E("window.__err")) === null);
 await shot("rc72k_rail_" + edition + ".png");
 ch.kill(); console.log(FAILS ? "FAIL " + FAILS : "ALL OK"); process.exit(FAILS ? 1 : 0);
}
(async () => { await run("full", 21092); await run("trial", 21093); })().catch(e => { console.log("FAIL " + e.message); process.exit(1); });
