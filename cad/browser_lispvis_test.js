const { spawn } = require("child_process"), fs = require("fs");
const DL="/tmp/dl33",PROF="/tmp/prof33_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21037","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21037/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const E=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2.625,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.navigate",{url:URL});await sleep(1000);
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);
 await E('setLang("en")');
 const out=()=>E("document.getElementById('vn_out').textContent");
 await E("document.querySelector('#dock .dk[data-dk=\"file\"]').click();1");await sleep(250);

 for (const lg of ["ar","en","fr"]) {
  await E('setLang("'+lg+'")');
  // 1) the file ribbon: LISP is fully inside the visible width without scrolling
  await E("if(dockCat!=='file'){document.querySelector('#dock .dk[data-dk=\"file\"]').click()}1");await sleep(300);
 { const lb=JSON.parse(await E("JSON.stringify(['savedwg','convert'].map(i=>{const b=document.querySelector('#tray .tb[data-id=\"'+i+'\"]');return b?b.textContent.trim():null}))")); console.log("labels "+lg+": "+lb.join(" | ")); ok(lg+": ribbon has Save DWG and Convert labels",lb[0]&&lb[1]); if(lg==="fr") ok("fr: ribbon labels are exactly Enreg. DWG and Convertir DWG/DXF",lb[0]==="Enreg. DWG"&&lb[1]==="Convertir DWG/DXF"); if(lg==="ar") ok("ar: Save DWG / Convert labels are Arabic, not the English text",!/Save DWG|Convert DWG/.test(lb.join(" "))&&/[\u0600-\u06FF]/.test(lb[0])&&/[\u0600-\u06FF]/.test(lb[1])); }
  const r=JSON.parse(await E("(()=>{const b=document.querySelector('#tray .tb[data-id=\"lisp\"]');if(!b)return JSON.stringify(null);const q=b.getBoundingClientRect(),t=document.getElementById('tray').getBoundingClientRect();return JSON.stringify({l:q.left,r:q.right,tl:t.left,tr:t.right,vw:innerWidth})})()"));
  ok(lg+": LISP in the File ribbon is fully visible without scrolling",r&&r.r-r.l>20&&r.tr-r.tl>100&&r.l>=r.tl-0.5&&r.r<=r.tr+0.5&&r.l>=0&&r.r<=r.vw);
  if(lg==="ar") await shot("design_r9v_lisp_ribbon_ar.png");
  // 2) the main menu has a quick row with LISP, Convert, About, all visible at the top
  await E("document.getElementById('menubtn').click();1");await sleep(300);
  const q=JSON.parse(await E("JSON.stringify([...document.querySelectorAll('#quickrow .quick')].map(b=>{const x=b.getBoundingClientRect();return {id:b.dataset.q,l:x.left,r:x.right,t:x.top,b:x.bottom,vw:innerWidth,vh:innerHeight}}))"));
  ok(lg+": menu quick row shows Design, LISP, Convert, Sign, Profile, About, Guide inside the screen",q.length===7&&q.every(x=>x.l>=0&&x.r<=x.vw&&x.t>=0&&x.b<=x.vh)&&q.map(x=>x.id).join()==="design,lisp,convert,sign,profile,about,guide");
  if(lg==="ar") await shot("design_r9v_lisp_menu_ar.png"); else await shot("design_r9v_lisp_menu_en.png");
  await E("document.querySelector('#quickrow [data-q=\"lisp\"]').click();1");await sleep(200);
  ok(lg+": tapping the menu LISP button opens the LISP panel",(await E("!!document.getElementById('lispp')"))===true);
  await E("document.getElementById('lispclose').click();1");
 }
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
