// 0.31.333: the tablet module (tablet.js) already implements presentation mode, temporary ink, pen-vs-finger and
// palm rejection, and browser_tablet_test.js proves the module. What was missing was a way IN for a person: nothing
// in the interface called window.osacadPresent. This probe drives the shipped page and checks the entry point a
// person actually taps, plus the way out and the ink, so the feature is reachable and not just callable.
const { spawn } = require("child_process"), fs = require("fs");
const DL = "/tmp/presdl", PROF = "/tmp/presprof_" + process.pid;
fs.rmSync(DL, { recursive: true, force: true }); fs.rmSync(PROF, { recursive: true, force: true }); fs.mkdirSync(DL, { recursive: true });
const URL = "file://" + __dirname + "/../cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21177", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws;
  for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:21177/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(200); } }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || r.exceptionDetails.text); return r.result && r.result.value; };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 1024, height: 1600, deviceScaleFactor: 1, mobile: true });
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(DL + "/" + n, Buffer.from(r.result.data, "base64")); };
  let bad = 0, n = 0; const ok = (nm, c, extra) => { n++; if (!c) { bad++; console.log("FAIL " + nm + (extra ? " :: " + extra : "")); } };

  await send("Page.navigate", { url: URL }); await sleep(900);
  await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_coach_v1','done')");
  await send("Page.navigate", { url: URL }); await sleep(2600);
  /* the splash holds the page until the drawing is ready; skip it the way the app itself does, then wait for the
     boot overlay to be gone, because a screenshot of a spinner proves nothing about the feature */
  await E("try{window.__splashSkip&&window.__splashSkip()}catch(e){}");
  for (let i = 0; i < 20; i++) { const gone = await E("(function(){const e=document.getElementById('bootov');return !e||getComputedStyle(e).display==='none'||getComputedStyle(e).opacity==='0'})()"); if (gone === true) break; await sleep(300); }
  ok("the app is on the drawing", await E("!!document.getElementById('cv')") === true);
  ok("the boot overlay is gone, so a screenshot shows the drawing", await E("(function(){const e=document.getElementById('bootov');return !e||getComputedStyle(e).display==='none'||getComputedStyle(e).opacity==='0'})()") === true, await E("(function(){const e=document.getElementById('bootov');return e?getComputedStyle(e).display+'/'+getComputedStyle(e).opacity:'none'})()"));
  /* a drawing on the page, so the screenshots show the mode over real content and not over an empty canvas */
  const drew = await E("(function(){try{doc.line([0,0],[400,0]);doc.line([400,0],[400,250]);doc.line([400,250],[0,250]);doc.line([0,250],[0,0]);draw();fit();return 'ok:'+doc.ents.length;}catch(e){return 'EXC:'+e.message}})()");
  ok("a drawing is on the page", String(drew) === "ok:4", String(drew));
  await sleep(500);

  ok("presentation mode starts off", await E("document.body.classList.contains('present')") === false);
  await shot("1_normal.png");

  // the way in: the button a person taps in the menu
  await E("try{showMenu('basic')}catch(e){}"); await sleep(400);
  const found = await E("!!Array.from(document.querySelectorAll('#quickrow button')).find(b=>b.dataset.q==='present')");
  ok("the menu carries a presentation button", found === true, String(found));
  await shot("2_menu.png");
  await E("(function(){const b=Array.from(document.querySelectorAll('#quickrow button')).find(x=>x.dataset.q==='present'); if(b) b.click(); return 1})()"); await sleep(700);
  ok("tapping it enters presentation mode", await E("document.body.classList.contains('present')") === true);
  ok("the chrome is gone", await E("getComputedStyle(document.getElementById('dock')).display") === "none");
  ok("the drawing fills the screen", await E("document.getElementById('cvwrap').getBoundingClientRect().width") === 1024, String(await E("document.getElementById('cvwrap').getBoundingClientRect().width")));
  const leftovers = await E(`(function(){ const keep={cv:1,inkcv:1,presbar:1,app:1,cvwrap:1}; const out=[];
     document.querySelectorAll('body *').forEach(e=>{ if(keep[e.id]) return; if(e.closest('#presbar')||e.closest('#preshint')) return;
       const r=e.getBoundingClientRect(), st=getComputedStyle(e);
       if(st.display==='none'||st.visibility==='hidden'||r.width<6||r.height<6) return;
       if(r.bottom<0||r.top>innerHeight) return;
       out.push((e.id?'#'+e.id:'')+'.'+String(e.className||'').split(' ')[0]+'@'+Math.round(r.left)+','+Math.round(r.top)+' '+String(e.textContent||'').trim().slice(0,16)); });
     return out.slice(0,10).join(' | '); })()`);
  ok("nothing but the drawing and the floating bar is on screen", leftovers === "", String(leftovers));
  for (const sel of ["menubtn","rstrip","tourcard","botwrap","qbar","dock"]) {
    /* an element that is not in the page at all is not on screen either - on a page past first run the tour card
       does not exist, and that is the right state, not a failure */
    const d = await E("(function(){const e=document.getElementById('" + sel + "');return e?getComputedStyle(e).display:'absent'})()");
    ok("hidden in presentation: " + sel, d === "none" || d === "absent", String(d));
  }
  ok("exit, ink and wipe are on the floating bar", await E("document.querySelectorAll('#presbar button').length") === 3, String(await E("document.querySelectorAll('#presbar button').length")));
  await shot("3_present.png");

  // the ink, from the bar
  await E("document.getElementById('inkbtn').click()"); await sleep(300);
  const painted = await E(`(function(){ try { const l=document.getElementById('inkcv'); const mk=(t,x,y,p)=>{ l.dispatchEvent(new PointerEvent(t,{clientX:x,clientY:y,pointerId:3,pointerType:p||'pen',bubbles:true})); };
     mk('pointerdown',300,600); for(let i=1;i<=10;i++) mk('pointermove',300+i*14,600+i*9); mk('pointerup',440,690);
     const c=l.getContext('2d'); const d=c.getImageData(0,0,l.width,l.height).data; let p=0; for(let i=3;i<d.length;i+=4) if(d[i]>0) p++;
     return JSON.stringify({strokes:window.osacadPen.strokes(),painted:p}); } catch(e){ return 'EXC:'+e.message } })()`);
  const pj = JSON.parse(painted === "EXC" ? "{}" : painted);
  ok("a pen stroke lands on the ink layer", pj.strokes >= 1 && pj.painted > 100, painted);
  ok("the ink is not a drawing entity", (await E("doc.ents.length")) === 4, String(await E("doc.ents.length")));
  await shot("4_ink.png");

  // the way out
  await E("document.getElementById('presentexit').click()"); await sleep(500);
  ok("the exit button leaves the mode", await E("document.body.classList.contains('present')") === false);
  ok("the chrome comes back", await E("getComputedStyle(document.getElementById('dock')).display") !== "none");
  ok("the ink is wiped on leaving", await E("window.osacadPen.strokes()") === 0);
  await shot("5_back.png");

  console.log(bad ? bad + " of " + n + " checks failed" : "all presentation checks pass");
  console.log("screenshots in " + DL);
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(bad ? 1 : 0);
})();
