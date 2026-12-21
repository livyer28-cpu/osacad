const { spawn } = require("child_process"), fs = require("fs");
const DL="/tmp/dl33",PROF="/tmp/prof33_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21035","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21035/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const E=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.navigate",{url:URL});await sleep(1000); await E("window.__lispPickAll=1;1");
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800); await E("window.__lispPickAll=1;1");
 await E('setLang("en")');

 const pr=async()=>E("lispPend?lispPend.req.kind+'|'+document.getElementById('lispbarmsg').textContent:'none'");
 const add=async(name,src)=>E("lispFiles=lispFiles.filter(f=>f.name!=="+JSON.stringify(name)+");lispAdd("+JSON.stringify(name)+","+JSON.stringify(src)+");1");
 await add("pp.lsp",'(defun c:pp (/ p r) (setq p (getpoint "\\nPick centre: ")) (setq r (getreal "\\nRadius: ")) (command "CIRCLE" p r) (princ (strcat "r=" (rtos r 2 1))))');
 await E("doc.ents.length=0;doc.undoS=[];tool='SELECT';1");
 await E("lispRun('PP');1");await sleep(100);
 ok("getpoint shows the prompt bar with its message",(await pr())==="point|Pick centre: "&&(await E("!!document.getElementById('lispbarcancel')&&!!document.getElementById('lispbarenter')")));
 await shot("design_r9v_lisp_prompt_point.png");
 ok("a second run while one waits is refused",(await E("(async()=>{const r=await lispRun('PP');return r})()"))===false);
 const wTap=await E("JSON.stringify(S2W([200,400]))"),sTap=await E("view.s"); /* RC71: the view now zooms to the new drawing after a LISP command, so the tapped world point is read before the run ends */
 await E("tap([200,400]);1");await sleep(100);
 ok("tapping the canvas answers getpoint; next prompt is the radius",(await pr())==="real|Radius: ");
 await E("document.getElementById('cmd').value='abc';document.getElementById('run').click();1");await sleep(60);
 ok("invalid number is refused and asked again with a note",/Requires numeric value/.test(await pr()));
 await E("document.getElementById('cmd').value='3.5';document.getElementById('run').click();1");await sleep(150);
 ok("typed radius completes: one circle r=3.5, bar gone, one undo step",(await E("doc.ents.length"))===1&&(await E("doc.ents[0].r"))===3.5&&(await pr())==="none"&&(await E("doc.undoS.length"))===1&&/r=3\.5/.test(await E("document.body.innerText")));
 const c0=await E("JSON.stringify(doc.ents[0].c)");const w=wTap;ok("circle centre is the tapped point (snap may move it by a few units at most)",Math.hypot(...JSON.parse(c0).map((v,i)=>v-JSON.parse(w)[i]))<14/ sTap +1e-6);
 // cancel mid-way: rollback
 await E("doc.ents.length=0;doc.undoS=[];1");
 await add("cc.lsp",'(defun c:cc () (command "LINE" (list 0 0) (list 5 5) "") (getpoint "\\nPick: ") (command "LINE" (list 0 0) (list 9 9) ""))');
 await E("lispRun('CC');1");await sleep(100);ok("line drawn before the prompt (inside the open run)",(await E("doc.ents.length"))===1&&(await pr()).startsWith("point"));
 await E("document.getElementById('lispbarcancel').click();1");await sleep(150);
 ok("Cancel: drawing and undo history back as before, message says cancelled",(await E("doc.ents.length"))===0&&(await E("doc.undoS.length"))===0&&(await pr())==="none"&&/cancelled/.test(await E("document.body.innerText")));
 // Enter returns nil
 await add("en.lsp",'(defun c:en () (princ (if (getpoint "p") "got" "nil")))');
 await E("lispRun('EN');1");await sleep(80);await E("document.getElementById('lispbarenter').click();1");await sleep(120);
 ok("Enter answers nil",/nil/.test(await E("document.body.innerText")));
 // entsel by tapping an entity, then entdel
 await add("es.lsp",'(defun c:es (/ s) (setq s (entsel "\\nPick object: ")) (if s (progn (entdel (car s)) (princ "deleted")) (princ "none")))');
 await E("doc.ents.length=0;doc.undoS=[];doc.line([0,0],[10,0]);doc.undoS=[];view.s=view.s;1");
 await E("fit();1");await sleep(60);
 await E("lispRun('ES');1");await sleep(80);ok("entsel prompt",(await pr()).startsWith("entsel"));
 await E("tap([5,5]);1");await sleep(60);ok("tapping empty space keeps asking (Nothing selected)",(await pr()).startsWith("entsel"));
 const sp=await E("JSON.stringify(W2S([5,0]))");await E("tap("+sp+");1");await sleep(150);
 ok("tapping the line selects it; entdel removes it",(await E("doc.ents.length"))===0&&/deleted/.test(await E("document.body.innerText")));
 // keyword prompt through the command bar
 await add("kw.lsp",'(defun c:kw () (initget 1 "Yes No") (princ (getkword "\\nSure [Yes/No]? ")))');
 await E("lispRun('KW');1");await sleep(80);await E("document.getElementById('cmd').value='n';document.getElementById('run').click();1");await sleep(120);
 ok("keyword abbreviation typed in the command bar",/No/.test(await E("document.body.innerText"))&&(await pr())==="none");
 // RTL phone layout of the bar
 await E('setLang("ar")');await add("ar.lsp",'(defun c:ar () (getpoint "\\nحدد النقطة: "))');
 await E("lispRun('AR');1");await sleep(100);await shot("design_r9v_lisp_prompt_ar.png");
 const bb=JSON.parse(await E("JSON.stringify(document.getElementById('lispbar').getBoundingClientRect())"));ok("bar fits inside the phone width",bb.left>=0&&bb.right<=412&&bb.height<120);
 await E("document.getElementById('lispbarcancel').click();1");await sleep(100);
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
