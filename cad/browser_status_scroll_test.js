// 0.31.343: the status chip row must not lose chips at the screen edge. Osama's screenshot on a 576 px phone showed
// «تمارين» half cut off: the row was overflow:hidden with pointer-events:none, so the chips past the edge were gone and
// could not even be dragged into view. It scrolls now, like the top bar, and the row takes touch.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/profss_" + process.pid, DL = "/tmp/dlss"; fs.rmSync(PROF, { recursive: true, force: true }); fs.mkdirSync(DL, { recursive: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21277", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21277/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  await send("Page.enable");
  /* a 576 px wide phone, which is the width his screenshot came from */
  await send("Emulation.setDeviceMetricsOverride", { width: 576, height: 900, deviceScaleFactor: 2, mobile: true });
  let bad = 0, n = 0; const ok = (nm, c, extra) => { n++; if (!c) { bad++; console.log("FAIL " + nm + (extra ? " :: " + extra : "")); } };
  await send("Page.navigate", { url: URL }); await sleep(900);
  await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_coach_v1','done')");
  await send("Page.navigate", { url: URL }); await sleep(6000);
  await E("setLang('ar')");
  /* a real drawing with a long level name and a long tool name, so the row is as wide as it is in his screenshot */
  await E("(()=>{doc.add({t:'LINE',a:[0,0],b:[1000,0],layer:'0'});doc.add({t:'LINE',a:[0,0],b:[0,800],layer:'0'});doc.layers['EXTERNAL-WALLS-LVL-01']={color:7,name:'EXTERNAL-WALLS-LVL-01'};doc.cur='EXTERNAL-WALLS-LVL-01';renderTop();draw();return doc.ents.length})()");
  await sleep(400);
  const st = "document.getElementById('stat')";
  ok("the status row exists", (await E("!!" + st)) === true);
  const ox = await E("getComputedStyle(" + st + ").overflowX");
  ok("the row scrolls horizontally instead of clipping", ox === "auto" || ox === "scroll", String(ox));
  /* force more chips than fit, the way a long drawing with a long layer name does on a narrow phone */
  await E("(()=>{const s=document.getElementById('stat');for(let i=0;i<10;i++){const e=document.createElement('span');e.className='chip';e.textContent='CHIP-'+(i+1);s.appendChild(e);}return s.children.length})()");
  await sleep(200);
  const m = await E("(()=>{const s=document.getElementById('stat');return {sw:s.scrollWidth,cw:s.clientWidth,h:Math.round(s.getBoundingClientRect().height),right:Math.round(s.getBoundingClientRect().right),vw:innerWidth}})()");
  ok("the row really overflows at 576 px", m && m.sw > m.cw + 1, JSON.stringify(m));
  ok("the row stays one line", m && m.h < 48, JSON.stringify(m));
  ok("the row does not run past the screen edge", m && m.right <= m.vw, JSON.stringify(m));
  const sc = await E("(()=>{const s=document.getElementById('stat');s.scrollLeft=40;const a=s.scrollLeft;s.scrollLeft=0;return a})()");
  ok("the row can be scrolled to its last chips", typeof sc === "number" && sc > 0, String(sc));
  /* the chips are reachable by finger: a hit test on a chip must land inside the row, not on the canvas behind it */
  /* the row must take touch, or a chip at the edge can be seen and still not be reachable */
  const pe = await E("getComputedStyle(document.getElementById('stat')).pointerEvents");
  ok("the row takes touch instead of letting it fall through to the canvas", pe === "auto", String(pe));
  const hit = await E("(()=>{const s=document.getElementById('stat');const b=s.getBoundingClientRect();const el=document.elementFromPoint(Math.round(b.left+b.width/2),Math.round(b.top+b.height/2));if(!el)return 'none';return s.contains(el)?'inside':('outside:'+(el.id||el.tagName))})()");
  ok("a touch on the row lands on the row", String(hit) === "inside", String(hit));
  /* and the drawing still pans when the drag starts on the canvas, away from the row */
  const pan = await E("(()=>{const el=document.elementFromPoint(Math.round(innerWidth/2),Math.round(innerHeight*0.6));return el?(el.id||el.tagName):'none'})()");
  ok("the canvas is still the target below the row", String(pan) === "cv" || String(pan) === "CANVAS", String(pan));
  const shot = await send("Page.captureScreenshot", { format: "png" });
  fs.writeFileSync("/downloads/status_row_576.png", Buffer.from(shot.result.data, "base64"));
  console.log(bad ? "FAILED " + bad + " of " + n : "PASS " + n + " checks");
  process.exit(bad ? 1 : 0);
})();
