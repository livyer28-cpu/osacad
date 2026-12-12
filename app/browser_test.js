// Drives real headless Chrome through CDP. Usage: node browser_test.js
const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL = "/tmp/dl", PROF = "/tmp/prof_"+process.pid; fs.rmSync(DL, { recursive: true, force: true }); fs.rmSync(PROF, { recursive: true, force: true }); fs.mkdirSync(DL, { recursive: true });
const URL = "file://" + __dirname + "/bldgen.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21096", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21096/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const ev = async e => (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result.result.value;
  await send("Page.enable"); await send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: DL });
  const go = async u => { await send("Page.navigate", { url: u }); await sleep(1200); };
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1; };
  await go(URL);
  ok("page renders svg", await ev('document.querySelector("#sheet svg")!==null'));
  ok("10 tabs for 2 floors (8 sheets)", (await ev('document.querySelectorAll("#tabs button").length')) === 8);
  // per-sheet DXF
  await ev('document.getElementById("dxf").click()'); await sleep(800);
  // all DXF
  await ev('document.getElementById("dxfall").click()'); await sleep(3500);
  // CSV
  await ev('document.getElementById("csv").click()'); await sleep(1200);
  let files = fs.readdirSync(DL); const dxf = files.filter(f => f.endsWith(".dxf")), csv = files.filter(f => f.endsWith(".csv"));
  ok(`per-sheet+all DXF downloaded (${dxf.length} files, expect >=8)`, dxf.length >= 8);
  ok(`CSV downloaded (${csv.join(",")})`, csv.length === 2);
  ok("DXF content valid header", dxf.every(f => fs.readFileSync(DL + "/" + f, "utf8").startsWith("0\nSECTION")));
  // change inputs, save, reload persistence
  await ev('document.getElementById("floors").value=3;document.getElementById("hmode").value="m";document.getElementById("hmode").dispatchEvent(new Event("change"));document.querySelectorAll(".hv")[0].value=3.5;document.querySelectorAll(".hv")[2].value=2.8;document.getElementById("area").value=200;document.getElementById("country").value="Egypt";document.getElementById("f").dispatchEvent(new Event("change"));document.getElementById("gen").click();');
  await sleep(500); ok("3 floors -> 9 tabs", (await ev('document.querySelectorAll("#tabs button").length')) === 9);
  await ev('document.getElementById("save").click()'); await sleep(800);
  ok("project JSON saved", fs.existsSync(DL + "/bldgen_project.json"));
  const pj = JSON.parse(fs.readFileSync(DL + "/bldgen_project.json", "utf8")); ok("JSON holds params (floors 3, heights [3.5,3.2,2.8], Egypt)", pj.params.floors === 3 && pj.params.heights[0] === 3.5 && pj.params.heights[2] === 2.8 && pj.params.country === "Egypt");
  await go(URL); // reload: localStorage
  ok("autosave survives reload", (await ev('document.getElementById("floors").value')) === "3" && (await ev('document.getElementById("area").value')) === "200" && (await ev('document.getElementById("country").value')) === "Egypt");
  ok("per-floor heights restored", (await ev('[...document.querySelectorAll(".hv")].map(x=>x.value).join(",")')) === "3.5,3.2,2.8");
  // open from file after clearing storage
  await ev('localStorage.clear()'); await go(URL); ok("fresh state floors=2", (await ev('document.getElementById("floors").value')) === "2");
  const doc = await send("DOM.getDocument"); const q = await send("DOM.querySelector", { nodeId: doc.result.root.nodeId, selector: "#file" });
  await send("DOM.setFileInputFiles", { files: [DL + "/bldgen_project.json"], nodeId: q.result.nodeId }); await sleep(800);
  ok("open project from file restores", (await ev('document.getElementById("floors").value')) === "3" && (await ev('document.querySelectorAll("#tabs button").length')) === 9);
  // editor
  const w0 = await ev('G.quantities.find(q=>q[0]=="Windows (count)")[1]'); const wd0 = await ev('(()=>{const r=B.layout(P,0).rooms[0];return r.w})()');
  await ev('(()=>{const n=document.querySelectorAll(".en");n[0].value="Majlis";n[0].dispatchEvent(new Event("change"))})()'); await sleep(300);
  await ev('(()=>{const w=document.querySelectorAll(".ew");w[0].value=2;w[0].dispatchEvent(new Event("change"))})()'); await sleep(300);
  await ev('(()=>{const c=document.querySelectorAll(".ewin");c[1].checked=false;c[1].dispatchEvent(new Event("change"))})()'); await sleep(300);
  await ev('document.querySelectorAll("#tabs button")[2].click()'); await sleep(200);
  ok("editor: renamed room appears in plan SVG", (await ev('document.querySelector("#sheet svg").innerHTML.includes("Majlis")')));
  ok("editor: widened room (weight 2) is wider", (await ev('B.layout(P,0).rooms[0].w')) > wd0 * 1.2);
  ok("editor: window off reduces window count by 1", (await ev('G.quantities.find(q=>q[0]=="Windows (count)")[1]')) === w0 - 1);
  ok("editor edits survive reload (autosave)", (await (async () => { await go(URL); return ev('JSON.stringify(window.OV).includes("Majlis")'); })()));
  await ev('localStorage.clear()'); await go(URL);
  // door position + move room
  const n0 = await ev('document.querySelectorAll(".en")[0].value'), n1 = await ev('document.querySelectorAll(".en")[1].value');
  await ev('document.querySelectorAll(".mv")[1].click()'); await sleep(300);
  ok("editor: swap moves room right", (await ev('document.querySelectorAll(".en")[0].value')) === n1 && (await ev('document.querySelectorAll(".en")[1].value')) === n0);
  await ev('(()=>{const s=document.querySelectorAll(".edoor")[2];s.value="end";s.dispatchEvent(new Event("change"))})()'); await sleep(300);
  ok("editor: door position stored", (await ev('B.layout(P,0).rooms[2].door')) === "end");
  // zoom / pan / pinch
  await ev('document.querySelectorAll("#tabs button")[2].click()'); await sleep(200);
  const vb0 = await ev('document.querySelector("#sheet svg").getAttribute("viewBox")'); await ev('document.getElementById("zin").click()'); const vb1 = await ev('document.querySelector("#sheet svg").getAttribute("viewBox")');
  ok("zoom button zooms in", +vb1.split(" ")[2] < +vb0.split(" ")[2]);
  const r = await ev('(()=>{const r=document.getElementById("sheet").getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()');
  await send("Input.dispatchMouseEvent", { type: "mouseWheel", x: r[0], y: r[1], deltaX: 0, deltaY: -120 }); await sleep(150);
  const vb2 = await ev('document.querySelector("#sheet svg").getAttribute("viewBox")'); ok("wheel zooms in further", +vb2.split(" ")[2] < +vb1.split(" ")[2]);
  await send("Input.dispatchMouseEvent", { type: "mousePressed", x: r[0], y: r[1], button: "left", clickCount: 1 }); await send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r[0] + 80, y: r[1] + 40, button: "left" }); await send("Input.dispatchMouseEvent", { type: "mouseReleased", x: r[0] + 80, y: r[1] + 40, button: "left", clickCount: 1 }); await sleep(150);
  const vb3 = await ev('document.querySelector("#sheet svg").getAttribute("viewBox")'); ok("drag pans", vb3.split(" ")[0] !== vb2.split(" ")[0]);
  await ev('document.getElementById("zreset").click()'); const vbr = (await ev('document.querySelector("#sheet svg").getAttribute("viewBox")')).split(" ").map(Number), vbo = vb0.split(" ").map(Number); ok("reset restores view", vbr.every((x, i) => Math.abs(x - vbo[i]) < 0.01));
  await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: r[0] - 40, y: r[1], id: 1 }, { x: r[0] + 40, y: r[1], id: 2 }] });
  await send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: r[0] - 120, y: r[1], id: 1 }, { x: r[0] + 120, y: r[1], id: 2 }] }); await sleep(150);
  await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
  const vb4 = await ev('document.querySelector("#sheet svg").getAttribute("viewBox")'); ok("two-finger pinch zooms (CDP touch)", +vb4.split(" ")[2] < +vb0.split(" ")[2]);
  await ev('document.getElementById("zreset").click()');
  ok("Arabic tab labels", (await ev('document.querySelector("#tabs button").textContent')).includes("الحفر"));
  // invalid input
  await ev('document.getElementById("area").value=-5;document.getElementById("gen").click()'); ok("invalid input shows error", (await ev('document.getElementById("msg").textContent.length')) > 0);
  await ev('localStorage.clear()'); await go(URL);
  // print to pdf
  const pdf = await send("Page.printToPDF", { landscape: true, printBackground: true }); fs.writeFileSync("/tmp/print.pdf", Buffer.from(pdf.result.data, "base64")); ok("print-to-PDF produced", fs.statSync("/tmp/print.pdf").size > 1000);
  // mobile
  await ev('localStorage.clear()'); await go(URL); await send("Emulation.setDeviceMetricsOverride", { width: 390, height: 844, deviceScaleFactor: 2, mobile: true }); await sleep(600);
  const ow = await ev("document.documentElement.scrollWidth"); ok(`mobile no horizontal overflow (scrollWidth ${ow} <= 390)`, ow <= 392);
  const shot = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/mobile.png", Buffer.from(shot.result.data, "base64"));
  await ev('document.getElementById("ed").scrollIntoView()'); await sleep(300); const shot2 = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/mobile_editor.png", Buffer.from(shot2.result.data, "base64"));
  console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
