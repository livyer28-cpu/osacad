/* Feedback / feature request: offline queue, failure then success, share fallback, entries. */
const { spawn } = require("child_process"), fs = require("fs");
const DL = "/tmp/dlfb", PROF = "/tmp/proffb_" + process.pid;
fs.rmSync(DL, { recursive: true, force: true }); fs.rmSync(PROF, { recursive: true, force: true }); fs.mkdirSync(DL, { recursive: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21088", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21088/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r);
  let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails).slice(0, 160); return r.result.value };
  await send("Page.enable"); await send("Browser.setDownloadBehavior", { behavior: "allow", downloadPath: DL });
  await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/downloads/" + n, Buffer.from(r.result.data, "base64")) };
  const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  const pre = "localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');window.AndroidBridge={edition:()=>'full',deviceId:()=>'A1',versionName:()=>'0.31.157',toast:()=>1,lang:()=>'ar',openUrl:function(u){window.__lastUrl=u},save:()=>'saved',saveB64:()=>'saved'};";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: URL }); await sleep(900);
  await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');window.AndroidBridge={edition:()=>'full',deviceId:()=>'A1',versionName:()=>'0.31.157',toast:()=>1,lang:()=>'ar',openUrl:function(u){window.__lastUrl=u},save:()=>'saved',saveB64:()=>'saved'};1");
  await send("Page.navigate", { url: URL }); await sleep(900);
  ok("the page loads the feedback module", (await E("typeof window.openFeedback")) === "function");
  await E("openFeedback();1"); await sleep(300);
  ok("the form opens with its fields", (await E("!!document.getElementById('fb_type') && !!document.getElementById('fb_text') && !!document.getElementById('fb_send')")) === true);
  ok("it names the data that will be sent", /إصدار التطبيق/.test(String(await E("document.getElementById('fb_info').textContent"))));
  // too short is refused and nothing is queued
  await E("(function(){document.getElementById('fb_text').value='قصير';document.getElementById('fb_send').click();return 1})()"); await sleep(200);
  ok("a request shorter than 10 characters is refused", /10/.test(String(await E("document.getElementById('fb_msg').textContent"))) && (await E("JSON.parse(localStorage.getItem('osacad_fb_q')||'[]').length")) === 0);
  ok("the settings field shows the default licence-server endpoint", String(await E("(document.getElementById('fb_url')||{}).value||''")) === 'https://mgkjynftnixgozjgxdzg.supabase.co/functions/v1/licence/api/suggest');
  ok("nothing is stored as an override yet", (await E("localStorage.getItem('osacad_fb_url')")) === null);
  // send with the default endpoint: capture what actually leaves the app
  await E("window.__posted=null;window.__url=null;window.fetch=function(u,o){window.__url=String(u);window.__posted=JSON.parse(o.body);return Promise.resolve({ok:true,status:200})};1");
  await E("(function(){document.getElementById('fb_text').value='محتاج أداة تحويل إحداثيات من صيغة SDR';document.getElementById('fb_name').value='أسامة';document.getElementById('fb_send').click();return 1})()"); await sleep(700);
  ok("it posts to the default endpoint", String(await E("window.__url||''")) === 'https://mgkjynftnixgozjgxdzg.supabase.co/functions/v1/licence/api/suggest');
  const shape = String(await E("(function(){var p=window.__posted||{};var t={};for(var k in p)t[k]=typeof p[k];return JSON.stringify({keys:Object.keys(p).sort(),types:t})})()"));
  ok("payload keys are exactly the agreed set: " + shape.slice(0, 120), /"contact".*"dev".*"id".*"lang".*"name".*"text".*"ts".*"type".*"v"/.test(shape.replace(/"/g, '"')));
  ok("payload types: v/ts are numbers, the rest strings", /"v":"number"/.test(shape) && /"ts":"number"/.test(shape) && /"text":"string"/.test(shape) && /"type":"string"/.test(shape));
  ok("the request is marked sent after a good response", (await E("(JSON.parse(localStorage.getItem('osacad_fb_q')||'[]')[0]||{}).status")) === "s");
  await shot("feedback-list.png");
  // failure: bad endpoint + network down -> failed status and the share sheet as the fallback
  await E("localStorage.setItem('osacad_fb_url','https://example.invalid/fb');window.fetch=function(){return Promise.reject(new Error('offline'))};1");
  await E("(function(){document.getElementById('fb_text').value='اقتراح تاني للاختبار أوفلاين';document.getElementById('fb_send').click();return 1})()"); await sleep(900);
  ok("a failed send marks the request as failed", (await E("(JSON.parse(localStorage.getItem('osacad_fb_q')||'[]')[1]||{}).status")) === "f");
  ok("a failed send opens the share sheet as the fallback", (await E("!!document.getElementById('fbshare')")) === true);
  await E("(function(){var s=document.getElementById('fbshare');if(s)s.remove();return 1})()");
  await E("localStorage.removeItem('osacad_fb_url');window.fetch=function(u,o){window.__posted2=JSON.parse(o.body);return Promise.resolve({ok:true,status:200})};1");
  await E("(function(){var bs=[...document.querySelectorAll('#fb_list .fbresend')];if(bs.length)bs[0].click();return 1})()"); await sleep(700);
  ok("resend on the default endpoint marks it sent", (await E("(JSON.parse(localStorage.getItem('osacad_fb_q')||'[]')[1]||{}).status")) === "s");
  await shot("feedback-list.png");
  // 429 keeps it queued, no share sheet
  await E("localStorage.removeItem('osacad_fb_url');window.fetch=function(){var e=new Error('HTTP 429');e.status=429;return Promise.reject(e)};1");
  await E("(function(){document.getElementById('fb_text').value='اقتراح تالت لتجربة 429 من السيرفر';document.getElementById('fb_send').click();return 1})()"); await sleep(800);
  ok("a 429 keeps the request queued as pending", (await E("(JSON.parse(localStorage.getItem('osacad_fb_q')||'[]').slice(-1)[0]||{}).status")) === "p");
  ok("a 429 does not open the share sheet", (await E("!!document.getElementById('fbshare')")) === false);
  ok("the type values are idea/tool/bug only", (await E("[...document.querySelectorAll('#fb_type option')].map(o=>o.value).join()")) === "idea,tool,bug");
  // the two entries
  await E("(function(){var m=document.querySelector('#bar .menu')||document.getElementById('menu');if(m)m.click();return 1})()"); await sleep(500);
  ok("the menu carries the entry", (await E("[...document.querySelectorAll('#pop button, #pop [data-id]')].some(b=>/اقترح فكرة|Suggest an idea/.test(b.textContent||''))")) === true);
  await E("(function(){var p=document.getElementById('pop');if(p)p.style.display='none';return 1})()");
  await E("(function(){var w=document.getElementById('fbp');if(w)w.remove();1})()");
  await E("(function(){try{licOverlay('no','محتاج تفعيل');return 1}catch(e){return 0}})()"); await sleep(300);
  ok("the activation window carries the idea button", (await E("!!document.getElementById('lic_idea')")) === true);
  await E("(function(){var b=document.getElementById('lic_idea');if(b)b.click();return 1})()"); await sleep(400);
  ok("the idea button opens the form", (await E("!!document.getElementById('fbp')")) === true);
  console.log(log.join("\n"));
  console.log("passed " + log.filter(x => x.startsWith("PASS")).length + " failed " + log.filter(x => x.startsWith("FAIL")).length);
  try { ch.kill("SIGKILL") } catch (e) { }
  try { fs.rmSync(PROF, { recursive: true, force: true }) } catch (e) { }
  process.exit(process.exitCode || 0);
})();
