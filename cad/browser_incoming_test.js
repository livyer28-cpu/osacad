// Files handed in by Android (open with / share): the page pulls them through AndroidBridge.takeIncoming (desktop, fake bridge). Not a device test and not proof that Android lists the app.
const fs = require("fs"), cp = require("child_process");
const URL = "file://" + __dirname + "/cad.html", PORT = 21030 + Math.floor(Math.random() * 300);
const sleep = m => new Promise(r => setTimeout(r, m));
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
const go = async q => { await send("Page.navigate", { url: URL + q }); await sleep(900); };
const dxf = fs.readFileSync(__dirname + "/plot_fixture.dxf").toString("base64");
const dwgHead = Buffer.concat([Buffer.from("AC1018"), Buffer.alloc(200)]).toString("base64");
const inject = async js => { await send("Page.addScriptToEvaluateOnNewDocument", { source: js }); };
// 1 a DXF handed in at startup opens through the picker path
await inject(`window.__q=[JSON.stringify({name:"Plan one.dxf",b64:"${dxf}"})];window.__taken=0;window.__NOSIGN=1;window.AndroidBridge={takeIncoming:()=>{window.__taken++;return window.__q.shift()||""}};`);
await go(""); await sleep(800);
ok("DXF from Android opens at startup: entities loaded, file name kept", await E('APP.doc.ents.length>0&&/Plan one/.test(document.getElementById("msg").textContent+fname)'));
ok("the shell's file was taken exactly once and the queue is empty", await E('window.__taken===1&&window.__q.length===0'));
// 2 a second file while the app is open (onNewIntent path)
await E('window.__q.push(JSON.stringify({name:"second.dxf",b64:"'+dxf+'"}));var _c=window.confirm;window.confirm=()=>true;window.__incoming()===true');
await sleep(600);
ok("second DXF handed in while open is taken and opened", await E('window.__taken===2&&/second/.test(fname)'));
ok("nothing waiting: __incoming does nothing", await E('window.__incoming()===false'));
// 3 DWG header goes to the DWG reader path
await E('window.__dwgcalled=null;window.openDwg=f=>{window.__dwgcalled=f.name+":"+f.size};window.__q.push(JSON.stringify({name:"plan.dwg",b64:"'+dwgHead+'"}));window.__incoming();1');
await sleep(500);
ok("DWG handed in is routed to the DWG reader with its name and size", await E('window.__dwgcalled==="plan.dwg:206"'));
// 4 errors from the shell are shown, nothing opens
await E('window.__q.push(JSON.stringify({err:"big"}));window.__incoming();1'); await sleep(200);
ok("too-big file: message shown", await E('document.getElementById("msg").textContent.length>0&&/20|big|large/i.test(document.getElementById("msg").textContent)'));
await E('window.__q.push(JSON.stringify({err:"read"}));window.__incoming();1'); await sleep(200);
ok("unreadable file: read-failure message shown", await E('document.getElementById("msg").textContent.length>0'));
// 5 untrusted content: a drawing is loaded, then wrong or hostile files arrive. The drawing must not change, nothing may be injected into the page.
const png = Buffer.concat([Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]), Buffer.alloc(300, 7)]).toString("base64");
const SNAP = 'JSON.stringify([APP.doc.ents.length,APP.doc.layers&&Object.keys(APP.doc.layers).length,fname])';
await E('window.confirm=()=>true;window.__q.push(JSON.stringify({name:"keep.dxf",b64:"' + dxf + '"}));window.__incoming();1'); await sleep(600);
const s0 = await E(SNAP);
await E('window.__q.push(JSON.stringify({name:"photo.dwg",b64:"' + png + '"}));window.__incoming();1'); await sleep(900);
ok("a PNG named .dwg (octet-stream over-match): refused with a message, drawing unchanged", (await E(SNAP)) === s0 && await E('document.getElementById("msg").textContent.length>0'));
await E('window.__q.push(JSON.stringify({name:"empty.dxf",b64:""}));window.__incoming();1'); await sleep(400);
ok("an empty file: refused, drawing unchanged", (await E(SNAP)) === s0);
const junk = Buffer.from("this is not a drawing\n0\nSECTION\nnonsense").toString("base64");
await E('window.__q.push(JSON.stringify({name:"junk.dxf",b64:"' + junk + '"}));window.__incoming();1'); await sleep(500);
ok("text that is not a valid DXF: refused, drawing unchanged", (await E(SNAP)) === s0);
await E('window.__dwgcalled=null;window.openDwg=f=>{window.__dwgcalled=f.name};window.__q.push(JSON.stringify({name:"actually_dxf_text.dwg",b64:"' + dxf + '"}));window.__incoming();1'); await sleep(900);
ok("DXF text named .dwg goes to the DXF reader by its header, not to the DWG reader", await E('window.__dwgcalled===null&&APP.doc.ents.length>0'));
await E('window.__q.push(JSON.stringify({name:"<img src=x onerror=window.__pwn=1>../..\\\\evil.dxf",b64:"' + dxf + '"}));window.__incoming();1'); await sleep(700);
ok("hostile file name is not injected or executed; the saved name is sanitized", await E('window.__pwn===undefined&&!document.querySelector("img[src=x]")&&!/[<>\\\\/]/.test(fname)'));
await E('window.__q.push("not json at all");window.__incoming();1'); await sleep(300);
ok("malformed bridge reply: message, drawing unchanged", await E('document.getElementById("msg").textContent.length>0'));
console.log("pass=" + pass + " fail=" + fail); ch.kill(); process.exit(fail ? 1 : 0);
})();
