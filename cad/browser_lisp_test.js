const { spawn } = require("child_process"), fs = require("fs");
const DL="/tmp/dl31",PROF="/tmp/prof31_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21034","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21034/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const E=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 // a LISP run is allowed three times per session on the free edition: a test that runs a routine several times has to
 // start from a clean counter, and a 300-object run needs longer than a fixed 300 ms (measured 5 s here).
 const clearTrial = () => E("(function(){try{localStorage.removeItem('osacad_lisp_uses');localStorage.removeItem('osacad_lisp_runs');return 1}catch(e){return 0}})()");
 const waitRun = async (want, ms) => { const t0 = Date.now(); let last = -1, stable = 0; while (Date.now() - t0 < (ms || 15000)) { await sleep(200); const n = await E("doc.ents.length"); if (n === last) stable++; else { stable = 0; last = n; } if (want != null ? n === want : stable >= 2) return true; } return false; };
 await send("Page.navigate",{url:URL});await sleep(1000); await E("window.__lispPickAll=1;1");
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800); await E("window.__lispPickAll=1;1");
 await E('setLang("en")');
 const out=()=>E("document.getElementById('vn_out').textContent");
 await E("document.querySelector('#dock .dk[data-dk=\"file\"]').click();1");await sleep(250);
 await E('setLang("en")');await E("document.querySelector('#dock .dk[data-dk=\"file\"]').click();1");await sleep(250);
 ok("File ribbon has LISP",(await E("!!document.querySelector('#tray .tb[data-id=\"lisp\"]')"))===true);
 await E("APP.ACT.lisp();1");await sleep(80);
 ok("panel states the subset limits",/NOT full AutoLISP/.test(await E("document.getElementById('lispp').textContent")));
 const code1='(defun c:wall (/ w) (setq w 4.0) (command "RECTANG" (list 0 0) (list w 3)) (command "CIRCLE" (list 2 1.5) 0.5) (command "LINE" (list 0 0) (list 4 3) ""))';
 await E("doc.ents.length=0;doc.undoS=[];document.getElementById('lisp_ta').value="+JSON.stringify(code1)+";document.getElementById('lisp_paste').click();1");await sleep(80);
 ok("loaded: Run WALL button listed among the programs",(await E("[...document.querySelectorAll('.lisp_run')].map(b=>b.dataset.cmd).join()")).split(",").indexOf("WALL")>=0);
 await E("[...document.querySelectorAll('.lisp_run')].find(b=>b.dataset.cmd==='WALL').click();1");await sleep(100);
 ok("Run draws 3 objects (pline, circle, line)",(await E("doc.ents.map(e=>e.t).join()"))==="PLINE,CIRCLE,LINE");
 ok("the whole run is ONE undo step",(await E("doc.undoS.length"))===1);
 await E("doc.undo();1");ok("one undo removes everything",(await E("doc.ents.length"))===0);
 // RC75 changed this case: WALL is also an app tool, so the bare name now runs the tool and says the LISP
 // name is taken; the LISP command is reachable from the bar as LISP:WALL (browser_cmdlisp_test.js holds both).
 await E("document.getElementById('cmd').value='LISP:WALL';document.getElementById('run').click();1");await sleep(100);
 ok("typing LISP:NAME in the command bar runs the LISP command",(await E("doc.ents.length"))===3);
 await E("doc.ents.length=0;doc.undoS=[];1");
 await E("document.getElementById('cmd').value='wall';document.getElementById('run').click();1");await sleep(100);
 ok("the bare name of a LISP command that is also an app tool runs the tool and says the name is taken",(await E("doc.ents.length"))===0&&/LISP:WALL/.test(await E("document.getElementById('msg').textContent")));
 // failing program: draws then fails; nothing must remain
 await E("doc.ents.length=0;doc.undoS=[];APP.ACT.lisp();document.getElementById('lisp_ta').value='(defun c:bad () (command \"LINE\" (list 0 0) (list 1 1) \"\") (/ 1 0))';document.getElementById('lisp_paste').click();1");await sleep(80);
 await E("lispRun('BAD');1");await sleep(150);
 ok("failing run: rolled back completely, message shown",(await E("doc.ents.length"))===0&&(await E("doc.undoS.length"))===0&&/divide by zero/.test(await E("document.body.innerText")));
 // load-time drawing is refused
 await E("{const w=document.getElementById('lispp');if(w)w.remove()};APP.ACT.lisp();document.getElementById('lisp_ta').value='(command \"LINE\" (list 0 0) (list 5 5) \"\")';document.getElementById('lisp_paste').click();1");await sleep(80);
 ok("drawing at load time is refused, nothing drawn, not stored",(await E("doc.ents.length"))===0&&/not allowed/.test(await E("document.body.innerText"))&&(await E("lispFiles.every(f=>f.src.indexOf('(list 5 5)')<0)"))===true);
 // built-in commands win over a LISP command with the same name
 await E("doc.ents.length=0;doc.undoS=[];window.__er=0;{const w=document.getElementById('lispp');if(w)w.remove()};APP.ACT.lisp();document.getElementById('lisp_ta').value='(defun c:erase () (command \"LINE\" (list 0 0) (list 9 9) \"\") (princ \"hijacked\"))';document.getElementById('lisp_paste').click();document.getElementById('lispclose').click();1");await sleep(80);
 await E("document.getElementById('cmd').value='erase';document.getElementById('run').click();1");await sleep(100);
 ok("a LISP c:ERASE does not hijack the built-in ERASE",(await E("doc.ents.length"))===0);
 // princ output stays visible together with the result message
 await E("{const w=document.getElementById('lispp');if(w)w.remove()};APP.ACT.lisp();document.getElementById('lisp_ta').value='(defun c:hello () (princ \"hello-out\") (command \"LINE\" (list 0 0) (list 1 1) \"\"))';document.getElementById('lisp_paste').click();document.getElementById('lispclose').click();lispRun('HELLO');1");await sleep(80);
 ok("princ text and the done message are both shown",/hello-out/.test(await E("document.getElementById('msg')?document.getElementById('msg').textContent:document.body.innerText"))&&/1 object/.test(await E("document.body.innerText")));
 // rollback does not depend on the undo history length
 await E("doc.ents.length=0;doc.undoS=[];lispFiles=lispFiles.filter(f=>false);lispRebuild();lispAdd('cap.lsp','(defun c:capfail () (repeat 300 (command \"LINE\" (list 0 0) (list 1 1) \"\")) (/ 1 0))');doc.ents.length=0;doc.undoS=[];1");
 await clearTrial(); await E("lispRun('CAPFAIL');1"); await waitRun(0, 15000);ok("failed run with many pushes: drawing and undo history unchanged",(await E("doc.ents.length"))===0&&(await E("doc.undoS.length"))===0);
 await clearTrial(); await E("lispFiles=[];lispAdd('cap2.lsp','(defun c:capok () (repeat 300 (command \"LINE\" (list 0 0) (list 1 1) \"\")))');lispRun('CAPOK');1"); await waitRun(300, 20000);
 ok("successful run of 300 objects is one undo step",(await E("doc.ents.length"))===300&&(await E("doc.undoS.length"))===1);
 // persistence
 await send("Page.navigate",{url:URL});await sleep(900); await E("window.__lispPickAll=1;1");
 ok("sources persist across reload",(await E("lispFiles.length>=1&&(lispRebuild(),lispI.commands().includes(\"CAPOK\"))"))===true);
 await clearTrial(); await E("doc.ents.length=0;document.getElementById('cmd').value='capok';document.getElementById('run').click();1"); await waitRun(300, 20000);ok("runs after reload",(await E("doc.ents.length===300"))===true);
 await E("APP.ACT.lisp();1");await sleep(60);await shot("design_r9v_lisp_en.png");
 for(const lg of ["ar","fr"]){await E('setLang("'+lg+'")');await E("{const w=document.getElementById('lispp');if(w)w.remove()};APP.ACT.lisp();1");ok(lg+" panel",(await E("document.getElementById('lispp').textContent.length>200"))===true);await sleep(200);await shot("design_r9v_lisp_panel_"+lg+".png");}
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
