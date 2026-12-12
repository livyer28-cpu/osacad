const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl_na",PROF="/tmp/prof_na_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21051","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21051/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:DL});
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 const E=async x=>ev(x);const msg=()=>E("document.getElementById('msg').textContent");
 await send("Page.navigate",{url:URL});await sleep(800);await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);
 await E('setLang("en")');
 await send("Page.navigate",{url:URL});await sleep(800);await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);await E('setLang("en")');
 const tapAt=async(x,y)=>{await E("APP.tap(["+x+","+y+"]);1");await sleep(60)};

 const T=p=>p.map(([a,b])=>a+"\n"+b).join("\n")+"\n";



 await E('setLang("ar")');await sleep(100);
 const LN="\u0643\u0647\u0631\u0628\u0627\u0621";
 await E("window.__c=0;window.confirm=m=>{window.__c++;return true};1");
 await E("APP.doc.layers['"+LN+"']={color:3};APP.doc.cur='"+LN+"';APP.doc.cmd('LINE 0,0 5,5');APP.doc.cmd('TEXT 1,1 1 \u063a\u0631\u0641\u0629');1");
 await E("window.saveDXF(false);1");await sleep(800);
 ok("no dialog and no native confirm: "+(await E("window.__c")),(await E("window.__c"))===0&&(await E("!!document.getElementById('naDlg')"))===false);
 const files=fs.readdirSync(DL).filter(f=>/\.dxf$/.test(f));ok("a DXF was downloaded: "+files.join(","),files.length===1);
 const txt=fs.readFileSync(DL+"/"+files[0],"utf8");
 ok("downloaded file is pure ASCII and carries the escaped Arabic layer name and text",!/[^\x00-\x7f]/.test(txt)&&/\\U\+0643\\U\+0647/.test(txt)&&/\\U\+063A/.test(txt));
 await E("(()=>{const f=new File(["+JSON.stringify(txt)+"],'back.dxf');document.getElementById('file').onchange({target:{files:[f],value:''}})})()");await sleep(500);
 await E("document.getElementById('wiz')&&document.getElementById('wiz').remove();1");
 const back=JSON.parse(await E("JSON.stringify({layers:Object.keys(APP.doc.layers),ents:APP.doc.ents.map(e=>[e.t,e.layer,e.s||null])})"));
 ok("reopened in the app: exact Arabic layer name and text, no escape text: "+JSON.stringify(back.layers),back.layers.includes(LN)&&back.ents.some(e=>e[0]==="TEXT"&&e[2]==="\u063a\u0631\u0641\u0629"&&e[1]===LN)&&!back.layers.some(k=>/\\U\+/.test(k)));
 await E("APP.fit();1");await sleep(150);await shot("osacad_0.28.0_arabic_names_saved_ar.png");
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
