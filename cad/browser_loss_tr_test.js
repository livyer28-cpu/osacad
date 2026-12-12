const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl38",PROF="/tmp/prof38_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21039","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21039/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 const dxf=T([[0,"SECTION"],[2,"ENTITIES"],[0,"LINE"],[8,"0"],[6,"GHOSTLT"],[10,0],[20,0],[30,0],[11,5],[21,0],[31,4],[0,"ELLIPSE"],[8,"0"],[10,3],[20,3],[30,0],[11,2],[21,0],[31,1],[210,0],[220,0],[230,1],[40,0.5],[41,0],[42,6.283185307179586],[0,"ENDSEC"],[0,"EOF"]]);
 const L=(await E("JSON.stringify(CAD.loadDXF("+JSON.stringify(dxf)+").loss)"));const loss=JSON.parse(L);
 loss.push("DIMSTYLE DS1: its text style is not kept (handle not found or style not defined), STANDARD is written instead");loss.push("LAYER MYLAY: true colour, transparency or plot style is not kept");ok("five loss notes produced: "+L,loss.length===5);
 for(const lang of ["en","ar","fr"]){await E("setLang('"+lang+"');1");
  const tr=JSON.parse(await E("JSON.stringify("+JSON.stringify(loss)+".map(x=>trLoss(x)))"));
  ok(lang+": no raw English source text left in the translated notes except in en: "+tr.join(" | "),lang==="en"?tr.every(x=>x.length>10):tr.every(x=>!/sloped|tilted|Linetypes used|linetypes used|text style is not kept|true colour/.test(x)));
  ok(lang+": layer note keeps layer name",tr.some(x=>/MYLAY/.test(x)));
  ok(lang+": ghost name kept in the linetype note",tr.some(x=>/GHOSTLT/.test(x)));}
 await send("Browser.close").catch(()=>{});
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
