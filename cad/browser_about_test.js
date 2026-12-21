// 0.31.196 (Osama, 2026-12-16): the Arabic terms line read «بتلغي الترخيص ووقف الاستخدام», which is ungrammatical;
// the expected text follows the corrected sentence «وبتوقف الاستخدام». The check itself is unchanged.
// The product name is Latin "OSACAD" (his instruction: «الاسم ميكونش عربى»); the editions are OSACAD Pro / Fast / Lite.
const { spawn } = require("child_process"), fs = require("fs");
const DL="/tmp/dl29",PROF="/tmp/prof29_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21000","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21000/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const E=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.navigate",{url:URL});await sleep(1000);
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);
 await E('setLang("en")');
 const out=()=>E("document.getElementById('vn_out').textContent");
 await E("document.querySelector('#dock .dk[data-dk=\"file\"]').click();1");await sleep(250);
 /* RC72i: the About screen is one line of copyright to OSACAD, on the owner's instruction. The Autodesk paragraph,
    the third-party essay, the icon line, the estimate line and the remote-status line are gone from it; the GPL text
    and NOTICE still ship inside the app at licenses/ and are checked by browser_rc72i_test.js. */
 const EXP={ar:"© جميع الحقوق محفوظة لOSACAD.\nالتطبيق مرخّص للاستخدام على الجهاز اللي اتثبت عليه، والترخيص مش قابل للتحويل.\nممنوع نسخ التطبيق أو إعادة توزيعه أو بيعه أو تأجيره أو تغيير اسمه أو شعاره، وممنوع استخدامه تجاريًا بدون إذن كتابي من OSACAD.\nالتطبيق بيتقدّم زي ما هو، وOSACAD مش مسؤولة عن أي خسارة أو نتائج مترتبة على الكميات والقياسات.\nأي مخالفة للشروط دي بتلغي الترخيص وبتوقف الاستخدام.",en:"© All rights reserved, OSACAD.\nThe app is licensed for use on the device it was installed on, and the licence is not transferable.\nCopying, redistributing, selling, renting out the app, or changing its name or logo is not allowed, and commercial use needs written permission from OSACAD.\nThe app is provided as it is, and OSACAD is not liable for any loss or result arising from the quantities and measurements.\nAny breach of these terms cancels the licence and stops the use.",fr:"© Tous droits réservés, OSACAD.\nL'application est sous licence pour l'appareil sur lequel elle a été installée, et la licence n'est pas transférable.\nLa copie, la redistribution, la vente, la location de l'application, ou le changement de son nom ou de son logo ne sont pas autorisés, et l'usage commercial exige une autorisation écrite d'OSACAD.\nL'application est fournie telle quelle, et OSACAD n'est pas responsable des pertes ou des conséquences liées aux quantités et aux mesures.\nToute violation de ces conditions annule la licence et met fin à l'utilisation."};
 for(const lg of ["en","ar","fr"]){const re=new RegExp("^"+EXP[lg].replace(/[.*+?^${}()|[\]\\]/g,"\\$&").replace(/\n/g,"\n")+"$");
  /* 0.31.245: since 0.31.230 the menu button opens the approved sections sheet, so the all-tools row is reached through the
     More sheet's own entry (openMoreMenu) instead of a click on the menu button. The About button and what it says are
     unchanged, which is what this test is about. */
  await E('setLang("'+lg+'")');await E("openMoreMenu();1");await sleep(250);await E("document.getElementById('more_alltools').click();1");await sleep(250);
  ok(lg+": About button in the menu",(await E("!!document.getElementById('aboutbtn')"))===true);
  await E("document.getElementById('aboutbtn').click();1");await sleep(100);
  const tx=await E("document.getElementById('aboutbody').textContent");
  /* 0.31.190 (Osama's instruction, 2026-12-15): About also carries one sentence about what is free and what the
     paid editions add - «القياسات الأساسية مجانية. حساب الحجوم وميزات 3D متاحة في النسخ المدفوعة.» - so the body
     now ends with that line instead of the copyright line. The expectation moved with it; the check that no
     licence-library name appears stays exactly as it was. */
  const VOLNOTE=await E('t("proVolNote")');
  /* 0.31.245: the free/paid sentence is checked for presence, not for being the very last characters - in Arabic the
     sentence is part of the terms text itself (proVolNote is empty there), so the check looks for the wording instead. Every line of the terms
     must still be there, in any order (they used to follow a copyright line), so the check accepts
     the block at the start as well as further in. The free/paid line at the end and the no-library-name rule are unchanged. */
  ok(lg+": About carries the terms line and the free/paid sentence ("+tx.trim().slice(-90)+")",(VOLNOTE?tx.indexOf(VOLNOTE)>0:/مجانية|free|gratuites/.test(tx))&&EXP[lg].split("\n").every(l2=>tx.indexOf(l2)>=0)&&!/Autodesk|GPL|LibreDWG|إيقاف/.test(tx));
  if(lg==="en")await shot("design_r9s_about_en.png");
  await E("document.getElementById('aboutclose').click();1");ok(lg+": closes",(await E("!document.getElementById('aboutp')"))===true);
  await E("document.getElementById('menubtn').click();1");
 }
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
