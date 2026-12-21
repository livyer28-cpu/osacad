const { spawn } = require("child_process"), fs = require("fs");
const PROF="/tmp/prof37a_"+process.pid; fs.rmSync(PROF,{recursive:true,force:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21098","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21098/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const E=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.enable");
 await send("Page.navigate",{url:URL});await sleep(1200);
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(900);
 // ar locale default; open menu
 await E("document.getElementById('menubtn').click();document.getElementById('more_alltools').click();");await sleep(250);
 ok("ar: assistant button in menu",(await E("!!document.getElementById('assistbtn')"))===true);
 ok("ar: button label mentions assistant",(await E("document.getElementById('assistbtn').textContent")).indexOf("المساعد")>=0);
 await E("document.getElementById('assistbtn').click();1");await sleep(150);
 ok("panel opens",(await E("!!document.getElementById('assistp')"))===true);
 ok("20 ready topics listed",(await E("document.querySelectorAll('#assistlist .assisttopic').length"))===20);
 // search: measure
 await E("var q=document.getElementById('assistq');q.value='قياس';q.dispatchEvent(new Event('input'));1");await sleep(50);
 ok("search finds the measure topic",(await E("[...document.querySelectorAll('#assistlist .assisttopic')].some(b=>b.textContent.indexOf('أقيس')>=0)"))===true);
 await E("[...document.querySelectorAll('#assistlist .assisttopic')].find(b=>b.textContent.indexOf('أقيس')>=0).click();1");await sleep(50);
 ok("answer shows for measure topic",(await E("document.getElementById('assistans').style.display"))==="block" && (await E("document.getElementById('assistans').textContent")).indexOf("قياس")>=0);
 ok("no banner on a non-engineering answer",(await E("document.getElementById('assistbanner').style.display"))==="none");
 // engineering guard via topic
 await E("var q=document.getElementById('assistq');q.value='';q.dispatchEvent(new Event('input'));1");await sleep(50);
 await E("[...document.querySelectorAll('#assistlist .assisttopic')].find(b=>b.textContent.indexOf('الحديد')>=0).click();1");await sleep(50);
 ok("engineering topic shows PRELIMINARY banner",(await E("document.getElementById('assistbanner').style.display"))==="block" && (await E("document.getElementById('assistbanner').textContent")).indexOf("مهندس")>=0);
 // engineering guard via search words
 await E("var q=document.getElementById('assistq');q.value='حديد';q.dispatchEvent(new Event('input'));1");await sleep(50);
 ok("searching an engineering word raises the banner",(await E("document.getElementById('assistbanner').style.display"))==="block");
 // XSS: markup in the search box must never become elements
 await E("var q=document.getElementById('assistq');q.value='<img src=x onerror=window.__xss=1>';q.dispatchEvent(new Event('input'));1");await sleep(50);
 ok("markup in search creates no img element",(await E("!document.querySelector('#assistp img')"))===true);
 ok("no injected handler ran",(await E("window.__xss===undefined"))===true);
 ok("gibberish query shows the fallback note",(await E("!!document.getElementById('assistnone')"))===true);
 ok("assistant states it is offline",(await E("document.getElementById('assistp').textContent")).indexOf("اوفلاين")>=0);
 await E("document.getElementById('assistclose').click();1");ok("closes",(await E("!document.getElementById('assistp')"))===true);
 // en locale
 await E('setLang("en")');await E("document.getElementById('menubtn').click();document.getElementById('more_alltools').click();");await sleep(250);
 ok("en: button label",(await E("document.getElementById('assistbtn').textContent"))==="Assistant (Egyptian Arabic, offline)");
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
