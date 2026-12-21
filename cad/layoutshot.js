const { spawn } = require("child_process"); const fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 22100 + (process.pid % 700);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/proflay_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  await send("Page.enable"); await send("Runtime.enable");
  for (const [w, h, shot] of [[360, 740, "/downloads/sel-above-msg-360.png"], [411, 915, "/downloads/sel-above-msg-411.png"]]) {
    await send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 2, mobile: true });
    await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
    await send("Page.navigate", { url: "file:///tmp/osacad-new/cad/cad.html" }); await sleep(2600);
    const geo = await E(`(()=>{const f=document.getElementById('sel_fab'),m=document.getElementById('msg');
      const rf=f?f.getBoundingClientRect():null, rm=m?m.getBoundingClientRect():null;
      const cs=f?getComputedStyle(f):null;
      const others=['#dock','#strip','#tray'].map(s=>{const e=document.querySelector(s);if(!e)return null;const r=e.getBoundingClientRect();return {sel:s,top:+r.top.toFixed(1),bottom:+r.bottom.toFixed(1),vis:getComputedStyle(e).display!=='none'}}).filter(Boolean);
      return JSON.stringify({w:innerWidth,h:innerHeight,
        fab:rf?{top:+rf.top.toFixed(1),bottom:+rf.bottom.toFixed(1),right:+rf.right.toFixed(1),h:+rf.height.toFixed(1),radius:cs.borderRadius,bg:cs.backgroundColor,font:cs.fontWeight+' '+cs.fontSize,align:cs.alignSelf}:null,
        msg:rm?{top:+rm.top.toFixed(1),bottom:+rm.bottom.toFixed(1),text:(m.textContent||'').slice(0,40)}:null,
        fabAboveMsg: rf&&rm? rf.bottom <= rm.top + 0.5 : null,
        overlap: rf&&rm? Math.max(0, Math.min(rf.bottom,rm.bottom)-Math.max(rf.top,rm.top)) : null, others})})()`);
    console.log(w + "x" + h, geo);
    // draw a real box with touch events, hold it, and shoot while the rubber band is on screen
    await E("(function(){try{doc.ents.length=0;doc.pline([[0,0],[120,0]],false);doc.pline([[120,0],[120,80]],false);doc.pline([[120,80],[0,80]],false);doc.pline([[0,80],[0,0]],false);view={s:1.2,ox:70,oy:520};draw();ACT.boxsel();}catch(e){}return 1})()");
    await sleep(250);
    const t = (type, touches, changed) => E("(()=>{const cv=document.getElementById('cv');const r=cv.getBoundingClientRect();const mk=(p,i)=>new Touch({identifier:i,target:cv,clientX:r.left+p[0],clientY:r.top+p[1],pageX:r.left+p[0],pageY:r.top+p[1]});const tl=" + JSON.stringify(touches) + ".map(mk),cl=" + JSON.stringify(changed || touches) + ".map(mk);cv.dispatchEvent(new TouchEvent('" + type + "',{touches:tl,targetTouches:tl,changedTouches:cl,bubbles:true,cancelable:true}));return 1})()");
    await t("touchstart", [[40, Math.round(h * 0.30)]]);
    await t("touchmove", [[w - 40, Math.round(h * 0.66)]]);
    await sleep(300);
    const mid = await E("JSON.stringify({gesture:(g&&g.box?'box':'other'),boxRect:(g&&g.boxEnd)?'live':'na',sel:sel.size})");
    console.log("  mid-drag:", mid);
    const shotRes = await send("Page.captureScreenshot", { format: "png" });
    fs.writeFileSync(shot, Buffer.from(shotRes.result.data, "base64"));
    await t("touchend", [], [[w - 40, Math.round(h * 0.66)]]);
    await sleep(200);
    console.log("  saved", shot, "after-release sel:", await E("sel.size"));
  }
  ch.kill(); process.exit(0);
})().catch(e => { console.error(e); process.exit(1) });
