const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl_rc",PROF="/tmp/prof_rc_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21067","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21067/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 for(const L of ["en","ar","fr"]){
  await E('setLang("'+L+'")');await sleep(500);await E("uiAct('profile');1");await E("document.getElementById('role_carpenter').click()");await sleep(200);
  const T={en:"Round column quantities",ar:"كميات العمود الدائري",fr:"Quantités poteau rond"}[L];
  ok(L+": carpenter menu lists the round column entry",(await click("#wiz button",T))===1);await sleep(100);
  const F={mark:"C1",count:"2",d:"400",height:"3000"};for(const k in F)await setv("f_rcolumn_"+k,F[k]);
  await click("#wiz button",{en:"Calculate",ar:"",fr:""}[L]||"");
  if(L!=="en"){await E(`(()=>{const b=[...document.querySelectorAll('#wiz button')].find(x=>/calc|احسب|Calcul/i.test(x.textContent));b&&b.click();return 1})()`);}
  const o=await out();
  ok(L+": concrete 0.754 and form area 7.54 shown",/0\.754/.test(o)&&/7\.54/.test(o));
  ok(L+": circumference 1256.64 shown",/1256\.64/.test(o));
  ok(L+": boards not computed note shown",L==="en"?/not computed/i.test(o):L==="ar"?/مش محسوبة/.test(o):/non calculé/i.test(o));
  await shot("rcol_"+L+".png");
  if(L==="en"){await setv("f_rcolumn_d","");await click("#wiz button","Calculate");const b=await out();ok("en: missing diameter blocks, no concrete number",/BLOCKED/i.test(b)&&!/0\.754/.test(b));}
  await E("document.getElementById('wiz')&&document.getElementById('wiz').remove();1");await E("localStorage.removeItem('osacad_profile');1");await nav();
 }
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
