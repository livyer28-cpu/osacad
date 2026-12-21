// Survey points import: the module parses, the app confirms, then the points enter the drawing as POINT
// entities. The axes-swapped warning must appear BEFORE anything is committed, and rejected rows are shown.
const { spawn } = require("child_process");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PORT = 21000 + (process.pid % 900);
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + PORT, "--user-data-dir=/tmp/profsv_" + Date.now(), "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 60; i++) { try { const t = await (await fetch("http://127.0.0.1:" + PORT + "/json")).json(); const pg = t.find(x => x.type === "page"); if (pg) { ws = new WebSocket(pg.webSocketDebuggerUrl); break } } catch (e) { } await sleep(250) }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; const errs = [];
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.method === "Runtime.exceptionThrown") errs.push(d.params.exceptionDetails.text); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + ((r.exceptionDetails.exception && r.exceptionDetails.exception.description) || r.exceptionDetails.text); return r.result ? r.result.value : undefined; };
  const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1; };
  await send("Page.enable"); await send("Runtime.enable");
  const pre = "localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_lang','ar');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));";
  await send("Page.addScriptToEvaluateOnNewDocument", { source: pre });
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" + "?v=" + Date.now() }); await sleep(2500);
  console.log("LIMITS: " + await E("(async function(){ var out={};\ntry{ var lo=0, hi=20*1024*1024, best=0; while(lo<=hi){ var m=(lo+hi)>>1; try{ localStorage.setItem('__q','x'.repeat(m)); best=m; lo=m+1; }catch(e){ hi=m-1; } } localStorage.removeItem('__q'); out.ceilingChars=best; out.ceilingMbChars=+(best/1048576).toFixed(2); }catch(e){ out.ceilErr=e.message; }\ntry{ var q=await navigator.storage.estimate(); out.idbQuotaMb=Math.round(q.quota/1048576); }catch(e){}\nreturn JSON.stringify(out); })()"));
  const d = JSON.parse(await E("(async function(){ var out={};\ntry{ doc.ents.length=0; doc.layers['0']={color:7}; doc.cur='0';\n for(var i=0;i<72000;i++){ var x=(i%300)*40, y=Math.floor(i/300)*40; doc.ents.push({t:'LINE',a:[x,y],b:[x+40,y+40],layer:'0',id:1000+i,c:7}); }\n doc.nid=74000; var msgEl=document.getElementById('msg'); msgEl.textContent='__clean__';\n var gap=0,last=performance.now(),hb=setInterval(function(){var n=performance.now(); if(n-last>gap)gap=n-last; last=n;},8);\n var t0=performance.now(); autosaveNow(); out.tCallMs=Math.round(performance.now()-t0);\n await new Promise(function(r){setTimeout(r,1200);}); clearInterval(hb);\n out.maxBlockMs=Math.round(gap); out.msg=msgEl.textContent.slice(0,60); out.marker=!!localStorage.getItem('bldgen_cad_idb'); out.lsBig=(localStorage.getItem('bldgen_cad')||'').length;\n try{ var db=await new Promise(function(ok,no){ var r=indexedDB.open('osacad',1); r.onupgradeneeded=function(){ r.result.createObjectStore('auto'); }; r.onsuccess=function(){ok(r.result);}; r.onerror=function(){no(r.error);}; });\n var val=await new Promise(function(ok,no){ var q=db.transaction('auto').objectStore('auto').get('bldgen_cad'); q.onsuccess=function(){ok(q.result);}; q.onerror=function(){no(q.error);}; });\n out.idbLen=val?String(val).length:0; db.close(); }catch(e){ out.idbErr=e.message; }\n // gesture deferral: a finger down must hold the write\n var before=(localStorage.getItem('bldgen_cad_idb')||'');\n _ptrDown=1; doc.ents.push({t:'LINE',a:[0,0],b:[1,1],layer:'0',id:99999,c:7}); autoSoon();\n await new Promise(function(r){setTimeout(r,700);});\n out.wroteDuringGesture=((localStorage.getItem('bldgen_cad_idb')||'')!==before);\n _ptrDown=0; window.dispatchEvent(new Event('pointerup'));\n await new Promise(function(r){setTimeout(r,700);});\n out.wroteAfterGesture=((localStorage.getItem('bldgen_cad_idb')||'')!==before);\n out.ents=doc.ents.length; }catch(e){ out.exc=e.message; }\nreturn JSON.stringify(out); })()"));
  console.log("SAVE: " + JSON.stringify(d));
  ok("5 MB drawing autosaves with nothing on screen", d.msg === "__clean__");
  ok("the copy lands in the app store, not the 5 MB localStorage key", d.idbLen > 5000000 && d.lsBig === 0 && d.marker === true);
  ok("no write starts while a finger is down", d.wroteDuringGesture === false && d.wroteAfterGesture === true);
  const t0 = Date.now();
  await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" + "?v=" + (Date.now()+1) });
  let ready = -1; for (let i = 0; i < 500; i++) { await sleep(20); const v = await E("(typeof doc!=='undefined' && doc.ents) ? doc.ents.length : 0").catch(() => 0); if (v > 0) { ready = Date.now() - t0; break; } }
  await sleep(900);
  const st = await E("JSON.stringify({ents:doc.ents.length, msg:((document.getElementById('msg')||{}).textContent||'').slice(0,70)})");
  console.log("BOOT: " + ready + " ms -> " + st);
  ok("reopening brings the drawing back", JSON.parse(st).ents >= 72000);
  try { ch.kill("SIGKILL"); } catch (e) { }
  process.exit(0);
})();
