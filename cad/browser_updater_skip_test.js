// 0.31.346: the update bar must arrive by itself at launch, carry «تخطي» beside «تحديث», skip for this session only,
// and never appear on top of a command that is waiting for input.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/profu_" + process.pid, PORT = 21700 + (process.pid % 250); fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
  if (!ws) { console.log("chrome did not come up"); process.exit(2); }
  if (ws.readyState !== 1) await new Promise(r => { ws.onopen = r; setTimeout(r, 3000); });
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (me, pa = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: me, params: pa })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; return r.exceptionDetails ? ("EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description)) : (r.result && r.result.value) };
  await send("Page.enable");
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 900, deviceScaleFactor: 2, mobile: true });
  let bad = 0, n = 0; const ok = (nm, c, extra) => { n++; if (!c) { bad++; console.log("FAIL " + nm + (extra ? " :: " + extra : "")); } };
  const stub = `window.AndroidBridge={versionCode:function(){return 387;},versionName:function(){return "0.31.345";},
    updateInstall:function(u,h,n){window.__installed=[u,h,n];return "installing";}};
    window.fetch=function(){return Promise.resolve({ok:true,json:function(){return Promise.resolve({versionCode:999,versionName:"9.9.9",
      apk:"https://example.com/osacad.apk",sha256:"${"a".repeat(64)}",notes_ar:"ملاحظات النسخة الجديدة"});}});};`;
  await send("Page.addScriptToEvaluateOnNewDocument", { source: stub });
  await send("Page.navigate", { url: URL }); await sleep(900);
  await E("localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_coach_v1','done')");
  await send("Page.navigate", { url: URL }); await sleep(9000);   /* the check runs 5 s after load */
  const bar = () => E("(()=>{const b=document.getElementById('updbar');if(!b)return null;const r=b.getBoundingClientRect();return {shown:r.width>0,text:b.textContent.replace(/\\s+/g,' ').trim(),bottom:Math.round(r.bottom),h:Math.round(innerHeight)}})()");
  const b1 = await bar();
  ok("the bar appears by itself at launch", b1 && b1.shown === true, JSON.stringify(b1));
  ok("it names the published version", b1 && /9\.9\.9/.test(b1.text), JSON.stringify(b1 && b1.text));
  ok("it carries «تخطي» beside «تحديث»", b1 && /تخطي/.test(b1.text) && /تحديث/.test(b1.text), JSON.stringify(b1 && b1.text));
  ok("it does not sit over the bottom of the screen", b1 && b1.bottom < b1.h - 60, JSON.stringify(b1));

  /* a manifest with no notes must not leave a label with nothing under it */
  { await E("(()=>{const b=document.getElementById('updbar');if(b)b.remove();updBar({versionCode:999,versionName:'9.9.9',apk:'https://example.com/x.apk',sha256:'" + "a".repeat(64) + "'});return 1})()");
    const lines = await E("(()=>{const b=document.getElementById('updbar');return b?b.children.length:-1})()");
    const txt = await E("(()=>{const b=document.getElementById('updbar');return b?b.textContent.replace(/\\s+/g,' ').trim():''})()");
    ok("a manifest with no notes renders no empty notes line", lines === 3 && !/ملاحظات/.test(String(txt)), JSON.stringify({ lines, txt })); }

  /* skip is for this session only: no stored key, and the bar is back on the next launch */
  await E("(()=>{const b=[...document.querySelectorAll('#updbar button')].find(x=>/تخطي/.test(x.textContent));if(b)b.click();return 1})()"); await sleep(300);
  ok("«تخطي» dismisses the bar", (await bar()) === null, JSON.stringify(await bar()));
  const stored = await E("JSON.stringify(Object.keys(localStorage).filter(k=>/upd|skip|update/i.test(k)))");
  ok("the skip is not remembered on the device", String(stored) === "[]", String(stored));
  await send("Page.navigate", { url: URL }); await sleep(9000);
  ok("the bar is back at the next launch", (await bar()) !== null, JSON.stringify(await bar()));

  /* a skip must not be tappable while an install is running */
  await E("updBusy=true;1"); await sleep(500);   /* the button follows the install state on a 300 ms poll */
  const dis = await E("(()=>{const b=[...document.querySelectorAll('#updbar button')].find(x=>/تخطي/.test(x.textContent));return b?!!b.disabled:'no button'})()");
  ok("«تخطي» cannot be tapped while an install is running", dis === true, String(dis));
  await E("updBusy=false;1");

  /* and the automatic check must not land on top of a command that is waiting for input */
  await E("(()=>{const b=document.getElementById('updbar');if(b)b.remove();return 1})()"); await sleep(100);
  await E("setTool('LINE');1"); await sleep(150);
  await E("updCheck(false);1"); await sleep(800);
  ok("no bar while a command is waiting for input", (await bar()) === null, JSON.stringify(await bar()));
  await E("cmdCancel();1"); await sleep(900);
  ok("the bar arrives once the command is cancelled", (await bar()) !== null, JSON.stringify(await bar()));

  console.log(bad ? "FAILED " + bad + " of " + n : "PASS " + n + " checks");
  process.exit(bad ? 1 : 0);
})();
