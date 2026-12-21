const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_tp_" + process.pid + Date.now(), URL = "file://" + (process.env.TEST_PAGE || __dirname + "/cad.html"), sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21200 + process.pid % 700;
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
 ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || "").slice(0, 160); return r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable"); await send("Runtime.enable"); await send("Emulation.setTouchEmulationEnabled",{enabled:true,maxTouchPoints:2});
 await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 915, deviceScaleFactor: 2, mobile: true });
 const pre = (process.env.EDITION === "fast" ? `window.__NOSIGN=1;window.AndroidBridge={edition:()=>"fast",trialIntegrity:()=>"1",trialSync:()=>{}};` : "") + "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('bldgen_joy','0');";
 await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
 await send("Page.navigate", { url: URL+"?"+(process.env.EDITION||"")+"=1" }); await sleep(2600);
 if(process.env.EDITION==="fast"){await E("window.__trialNet(Date.now());1"); await sleep(300);await E("document.getElementById('trialnoteok')?.click();1");}


 const hit = async (type, x, y) => send("Input.dispatchTouchEvent", {type,touchPoints:type==='touchEnd'||type==='touchCancel'?[]:[{x,y,id:0}]});
 const drag = async (a,b) => { await hit('touchStart', ...a); await hit('touchMove',...b); await sleep(125); const state=await E("!!(g&&g.box&&g.boxEnd)"); if(state && process.env.SHOT) fs.writeFileSync(process.env.SHOT,Buffer.from((await send('Page.captureScreenshot',{format:'png'})).result.data,'base64')); await hit('touchEnd'); await sleep(110); return state; };
 const fixture = "(()=>{doc.ents=[];sel.clear();APP.setTool('SELECT');Object.assign(view,{ox:0,oy:800,s:1});const a=doc.line([140,450],[200,450]);const b=doc.line([210,375],[360,375]);window.__ids=[a,b];APP.draw();return [a,b]})()";
 const ids=await E(fixture);
 /* the stick is back by his request: one switch in the snap bar, one in the quick row, one confirm mode in Settings.
    this test keeps the stick OFF so the plain-touch assertions below stay about fingers, not the stick. */
 ok('the drawing stick is back: snap bar chip, quick row entry and a saved state', (await E("typeof APP.ACT.joy==='function' && !!document.querySelector('[data-sb=joy]') && typeof joyConfirmMode!=='undefined' && APP.joy.on===false"))===true);
 await E("showGroup('more');1");ok('the stick is in the quick row too',(await E("!!document.querySelector('[data-q=joy]')"))===true); await E('closePop();1');
 await E("openSettings();1");ok('the stick confirm mode is in Settings',(await E("!!document.getElementById('set_joyc')"))===true);await E('window.__back();1');
 await E("APP.ACT.boxsel();1");
 ok('empty-canvas finger drag displays the crossing rectangle',await drag([100,280],[285,500]));
 ok('rightward crossing selects enclosed and intersecting lines', (await E("[...sel].sort().join(',')"))===String(Array.isArray(ids)?ids.sort():ids));
 await E("APP.ACT.boxsel();1");
 ok('leftward drag displays the window rectangle',await drag([285,500],[100,280]));
 ok('leftward window selects enclosed line only',(await E("[...sel].join(',')"))===String(Array.isArray(ids)?ids[0]:ids));
 await E("APP.ACT.boxsel();1"); await hit('touchStart',100,280); await sleep(210); await hit('touchMove',285,500); await hit('touchEnd');
 ok('holding before dragging Box Select does not activate the loupe',(await E("sel.size===2"))===true);
 await E("doc.ents=[];sel.clear();setTool('SELECT');1");const v=await E("[view.ox,view.oy]");await drag([110,300],[150,340]);
 ok('with Box Select off, a finger drag pans instead',(await E("[view.ox,view.oy]" )).every((x,i)=>Math.abs(x-v[i]-40)<2));
 await E("doc.ents=[];sel.clear();setTool('LINE');1");await hit('touchStart',145,340);await hit('touchEnd');await hit('touchStart',285,450);await hit('touchEnd');
 const ln=await E("(()=>{const e=doc.ents[0];return e?.t==='LINE'?[W2S(e.a),W2S(e.b)].flat():null})()");
 ok('two plain finger taps place the line under the finger',ln&&ln.every((x,i)=>Math.abs(x-[145,340,285,450][i])<2));
 await E(fixture);
 const clickAt = async (x,y)=>{await hit('touchStart',x,y);await hit('touchEnd');};
 await clickAt(165,350);
 ok('SELECT picks the visible object by finger tap',(await E('sel.size===1 && sel.has(doc.ents[0].id)'))===true);
 await E("dockRun('MOVE');1"); await clickAt(140,350); await clickAt(170,390);
 ok('MOVE base and destination taps shift the selected line only',(await E("JSON.stringify([doc.ents[0].a,doc.ents[0].b,doc.ents[1].a,pts.length])"))==='[[170,410],[230,410],[210,375],0]');
 await E("dockRun('COPY');1");await clickAt(170,390); await clickAt(195,440);
 ok('COPY base and destination taps add one translated line and retain the original',(await E("JSON.stringify([doc.ents.length,doc.ents[0].a,doc.ents[2]?.a,doc.ents[2]?.b,pts.length])"))==='[3,[170,410],[195,360],[255,360],0]');
 await E("doc.ents=[];setTool('LINE');snapOn=false;angInc=0;polarOn=false;Object.assign(view,{ox:0,oy:800,s:1});1"); await clickAt(145,340); await E("document.getElementById('cmd').value='50 30';1"); await clickAt(285,450);
 ok('exact length and angle from command box still control a finger-placed line',(await E("(()=>{const e=doc.ents[0];return e?.t==='LINE' && Math.abs(e.b[0]-e.a[0]-50*Math.cos(Math.PI/6))<1e-7 && Math.abs(e.b[1]-e.a[1]-25)<1e-7})()"))===true);
 ok('no page errors',errs.length===0);
 console.log(log.join('\n'));ws.close();ch.kill();process.exit(process.exitCode||0);
})().catch(e=>{console.error(e);process.exit(1)});
