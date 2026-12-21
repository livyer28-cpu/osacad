const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl_sv",PROF="/tmp/prof_sv_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21080","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21080/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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

 const btn=async re=>E(`(()=>{const b=[...document.querySelectorAll('#wiz button')].find(x=>new RegExp(${JSON.stringify(re)},"i").test(x.textContent));if(!b)return 0;b.click();return 1})()`);
 const feed=async(content,name,bytes,u16)=>E(`(()=>{const fi=document.getElementById("ptsfile");if(!fi)return "nofi";const dt=new DataTransfer();const u16=(s,le)=>{const b=new Uint8Array(2+s.length*2);b[0]=le?255:254;b[1]=le?254:255;for(let i=0;i<s.length;i++){const c=s.charCodeAt(i);b[2+i*2+(le?0:1)]=c&255;b[2+i*2+(le?1:0)]=c>>8}return b};dt.items.add(new File([${u16?"u16("+JSON.stringify(content)+","+(u16==="le")+")":bytes?"new Uint8Array(["+bytes+"])":JSON.stringify(content)}],${JSON.stringify(name)}));fi.files=dt.files;fi.dispatchEvent(new Event("change"));return 1})()`);
 await nav();await E("localStorage.clear()");await nav();
 for(const L of ["en","ar","fr"]){
  await E('setLang("'+L+'")');await sleep(500);await E("uiAct('profile');1");await E("document.getElementById('role_surveyor').click()");await sleep(200);
  ok(L+": points screen opens",(await btn("Points and units|النقط والوحدات|Points et unités"))===1);await sleep(100);
  ok(L+": load file button present",(await E(`[...document.querySelectorAll('#wiz button')].some(x=>/Load points file|حمّل ملف النقط|Charger un fichier/.test(x.textContent))`))===true);
  await btn("Load points file|حمّل ملف النقط|Charger un fichier");
  ok(L+": file input created, csv with header, 3 points loaded and counted",(await feed("ID,E,N,Z\nP1,1000.5,2000.25,10\nP2,1010,2000,11\nP3,1010,2010,12\n","pts.csv"))===1);await sleep(300);
  const ta=await E("document.getElementById('f_points_text').value");ok(L+": textarea holds the file text",/P3,1010,2010,12/.test(ta));
  const o=await out();ok(L+": result reports 3 points and the header warning, no errors",/^3 /.test(o.trim())&&!/BLOCKED|متوقف|BLOQU/i.test(o));
  await feed("",null,"0,1,2,0,255,254,0,0");await sleep(300);
  const b2=await out();ok(L+": binary file refused, nothing loaded, text unchanged",/not a text file|مش ملف نصي|pas un fichier texte/.test(b2)&&/P3,1010,2010,12/.test(await E("document.getElementById('f_points_text').value")));
  for(const e of ["le","be"]){await feed("ID,E,N\nQ1,5,6\nQ2,7,8\n","u16.txt",null,e);await sleep(300);ok(L+": UTF-16"+e.toUpperCase()+" BOM text file loads (2 points)",/^2 /.test((await out()).trim())&&/Q2,7,8/.test(await E("document.getElementById('f_points_text').value")));}
  await feed("ID,E,N,Z\nP1,1000.5,2000.25,10\nP2,1010,2000,11\nP3,1010,2010,12\n","pts.csv");await sleep(300);
  ok(L+": calc button has its own id",(await E("!!document.getElementById('a_points_calc')"))===true);
  if(L==="en"){await shot("pts_file_en.png");}
  await btn("^(Back|Close|رجوع|إغلاق|Retour|Fermer)$");await sleep(100);
  ok(L+": levelling screen opens",(await btn("Levelling closure|قفل الميزانية|Fermeture de nivellement"))===1);await sleep(100);
  const F={text:"1.500,0.800\n1.200,1.700\n0.900,1.100",s:"100",e:"100.030",tol:"0.05",corr:"yes"};for(const k in F)await setv("f_lev_"+k,F[k]);
  await btn("Calculate|احسب|Calcul");const lo=await out();
  ok(L+": adjusted levels 100.7100 100.2200 100.0300 shown",/100\.7100/.test(lo)&&/100\.2200/.test(lo)&&/100\.0300/.test(lo));
  ok(L+": raw RL and correction shown (100.7000 +0.0100)",/100\.7000/.test(lo)&&/\+0\.0100/.test(lo));
  await setv("f_lev_corr","");await btn("Calculate|احسب|Calcul");const l2=await out();ok(L+": blank request: no adjusted levels",!/100\.7100/.test(l2));
  await setv("f_lev_corr","maybe");await btn("Calculate|احسب|Calcul");const l3=await out();ok(L+": other word refused with a message, no adjusted levels",!/100\.7100/.test(l3)&&/yes/.test(l3));
  if(L==="en")await shot("lev_corr_en.png");
  await E("localStorage.removeItem('osacad_profile');1");await nav();
 }
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
