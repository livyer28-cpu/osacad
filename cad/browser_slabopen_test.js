const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl_so",PROF="/tmp/prof_so_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21075","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21075/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:DL});
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 const E=async x=>ev(x);
 const nav=async()=>{await send("Page.navigate",{url:URL});await sleep(900)};
 const setv=async(id,v)=>E(`(()=>{const i=document.getElementById(${JSON.stringify(id)});i.value=${JSON.stringify(v)};i.dispatchEvent(new Event("input"));return 1})()`);
 const click=async(sel,txt)=>E(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>${JSON.stringify(txt)}===""||x.textContent.includes(${JSON.stringify(txt)}));if(!b)return 0;b.click();return 1})()`);
 const out=()=>E("document.getElementById('tout')?document.getElementById('tout').textContent:''");
 await nav();await E("localStorage.clear()");await nav();await E('setLang("en")');await sleep(700);
 ok("first run shows the role choice",(await E("!!document.getElementById('role_carpenter')"))===true);
 ok("role choice has 7 roles and Not now",(await E("document.querySelectorAll('#wiz button').length"))===8);
 await shot("trade_role_choice.png");
 await E("document.getElementById('role_later').click()");await sleep(200);
 await nav();await E("localStorage.clear()");await nav();
 await nav();await E("localStorage.clear()");await nav();
 for(const L of ["en","ar","fr"]){
  await E('setLang("'+L+'")');await sleep(500);await E("uiAct('profile');1");await E("document.getElementById('role_carpenter').click()");await sleep(200);
  const T={en:"Slab shuttering layout",ar:"تخطيط شدة السقف",fr:""}[L];
  const opened=await E(`(()=>{const b=[...document.querySelectorAll('#wiz button')].find(x=>/Slab shuttering|شدة السقف|dalle/i.test(x.textContent));if(!b)return 0;b.click();return 1})()`);
  ok(L+": slab screen opens",opened===1);await sleep(100);
  const F={mark:"S1",L:"6000",W:"4000",thk:"150",openings:"500,500,1000,500\n3000,1000,800,800"};for(const k in F)await setv("f_slab_"+k,F[k]);
  await E(`(()=>{const b=[...document.querySelectorAll('#wiz button')].find(x=>/Calculate|احسب|Calcul/i.test(x.textContent));b&&b.click();return 1})()`);
  const o=await out();
  ok(L+": concrete 3.429 and openings area 1.14 shown",/3\.429/.test(o)&&/1\.14/.test(o));
  ok(L+": board and prop counts stated as not computed",L==="en"?/not computed/i.test(o):L==="ar"?/مش محسوبة/.test(o):/non calculé/i.test(o));
  await shot("slabopen_"+L+".png");
  await setv("f_slab_openings","0,0,100,100\n\n\n5900,0,500,100");await E(`(()=>{const b=[...document.querySelectorAll('#wiz button')].find(x=>/Calculate|احسب|Calcul/i.test(x.textContent));b.click();return 1})()`);const eb=await out();
  ok(L+": validation error is translated and names original line 4",L==="en"?/opening line 4:/.test(eb):L==="ar"?/سطر الفتحة 4/.test(eb)&&!/opening line/.test(eb):/ligne de trémie 4/.test(eb)&&!/opening line/.test(eb));
  await setv("f_slab_openings","0,0,1000,1000\n500,500,1000,1000");await E(`(()=>{const b=[...document.querySelectorAll('#wiz button')].find(x=>/Calculate|احسب|Calcul/i.test(x.textContent));b.click();return 1})()`);const ob=await out();
  ok(L+": overlap error translated",L==="en"?/overlap/.test(ob):L==="ar"?/متداخلين/.test(ob)&&!/overlap/.test(ob):/chevauchent/.test(ob)&&!/overlap/.test(ob));
  if(L==="en"){await setv("f_slab_openings","5500,0,1000,500");await E(`(()=>{const b=[...document.querySelectorAll('#wiz button')].find(x=>/Calculate/.test(x.textContent));b.click();return 1})()`);const b=await out();ok("en: opening outside slab is BLOCKED with no concrete figure",/BLOCKED/i.test(b)&&!/3\.429|3\.6\b/.test(b));}
  await E("localStorage.removeItem('osacad_profile');1");await nav();
 }
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
