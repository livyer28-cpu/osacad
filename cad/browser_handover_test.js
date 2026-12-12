const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl16",PROF="/tmp/prof16_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21026","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21026/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:DL});
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.navigate",{url:URL});await sleep(1000);
 const E=async x=>ev(x);const msg=()=>E("document.getElementById('msg').textContent");
 await send("Page.navigate",{url:URL});await sleep(800);await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);
 await E('setLang("en")');
 const setv=async(id,v)=>{await E("(()=>{const i=document.getElementById('"+id+"');i.value="+JSON.stringify(v)+";return 1})()")};
 const out=()=>E("document.getElementById('ho_out').textContent");
 const sign=async id=>{await E("(()=>{const c=document.getElementById('"+id+"');const r=c.getBoundingClientRect();const ev=(t,x,y)=>c.dispatchEvent(new PointerEvent(t,{clientX:r.left+x,clientY:r.top+y,pointerId:1,bubbles:true,cancelable:true}));ev('pointerdown',20,20);ev('pointermove',80,60);ev('pointermove',150,30);ev('pointerup',150,30);return 1})()")};
 await E("window.__saved=null;window.dl=function(n,x,m){window.__saved={n,x,m};return true};1");
 await E("document.querySelector('#dock .dk[data-dk=\"file\"]').click();1");await sleep(250);
 ok("File ribbon has the handover record",(await E("!!document.querySelector('#tray .tb[data-id=\"handover\"]')"))===true);
 await E("document.querySelector('#tray .tb[data-id=\"handover\"]').click();1");await sleep(200);
 ok("form opens with a prefilled editable date",/^\d{4}-\d\d-\d\d \d\d:\d\d$/.test(await E("document.getElementById('ho_date').value")));
 await E("document.getElementById('ho_save').click();1");let o=await out();ok("empty form is refused and lists what is missing: "+o,/Missing/.test(o)&&/Project name/.test(o)&&/signature/i.test(o)&&(await E("window.__saved"))===null);
 await setv("ho_project","Tower A <b>&");await setv("ho_work","Plaster, floor 3");await setv("ho_inspector","Osama");await setv("ho_contractor","Ali");
 await E("document.querySelector('#hop [data-res=notes]').click();1");await sign("ho_sigA");
 await E("document.getElementById('ho_save').click();1");o=await out();ok("one signature missing is still refused: "+o,/Contractor signature/.test(o)&&!/Supervisor signature/.test(o)&&(await E("window.__saved"))===null);
 await sign("ho_sigB");await E("document.getElementById('ho_save').click();1");o=await out();
 const sv=JSON.parse(await E("JSON.stringify(window.__saved)"));ok("saved as html with a dated name: "+(sv&&sv.n),sv&&/^handover-\d{12}\.html$/.test(sv.n)&&sv.m==="text/html");
 ok("record carries the fields, escaped",sv&&sv.x.includes("Tower A &lt;b&gt;&amp;")&&!sv.x.includes("<b>&")&&sv.x.includes("Plaster, floor 3")&&sv.x.includes("Accepted with notes"));
 ok("both signatures are in the record as drawn strokes",sv&&(sv.x.match(/<polyline/g)||[]).length===2);
 ok("English page is left-to-right",sv&&/dir="ltr"/.test(sv.x));
 await E("document.querySelector('#hop [data-clear=ho_sigA]').click();1");await E("document.getElementById('ho_save').click();1");o=await out();ok("clearing a signature makes the form refuse again: "+o,/Supervisor signature/.test(o));
 await E("document.getElementById('ho_close').click();1");ok("form closes",(await E("!document.getElementById('hop')"))===true);
 await E('setLang("ar")');await E("APP.ACT.handover();1");await sleep(150);ok("Arabic form title",(await E("document.querySelector('#hop h2').textContent"))==="محضر استلام شغل");
 await E("(()=>{const c=document.getElementById('ho_sigA');const r=c.getBoundingClientRect();const ev=(t,x,y,id)=>c.dispatchEvent(new PointerEvent(t,{clientX:r.left+x*r.width/300,clientY:r.top+y*r.height/120,pointerId:id,bubbles:true,cancelable:true}));ev('pointerdown',20,20,1);ev('pointerdown',250,100,2);ev('pointermove',260,100,2);ev('pointerup',260,100,2);ev('pointermove',120,60,1);ev('pointerup',120,60,1);return 1})()");
 ok("palm/second finger on the signature pad is ignored",(await E("(()=>{const d=document.getElementById('ho_sigA').getContext('2d');return d.getImageData(250,100,12,2).data.some((v,i)=>i%4===3&&v>0)})()"))===false&&(await E("(()=>{const d=document.getElementById('ho_sigA').getContext('2d');return d.getImageData(60,30,60,40).data.some((v,i)=>i%4===3&&v>0)})()"))===true);
 await setv("ho_project","م");await setv("ho_work","و");await setv("ho_inspector","أ");await setv("ho_contractor","ب");await E("document.querySelector('#hop [data-res=ok]').click();1");await sign("ho_sigA");await sign("ho_sigB");await E("window.__saved=null;document.getElementById('ho_save').click();1");
 const sa=JSON.parse(await E("JSON.stringify(window.__saved)"));ok("Arabic record is right-to-left",sa&&/dir="rtl"/.test(sa.x)&&sa.x.includes("تم الاستلام"));


 console.log(log.join("\n"));console.log(process.exitCode?"FAILED":"ALL PASS "+log.length);ch.kill();process.exit(process.exitCode||0);
})();
