const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl_spl",PROF="/tmp/prof_spl_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21077","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21077/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:DL});
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.navigate",{url:URL});await sleep(1500);
 await ev("localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(1500);
 ok("page loads, SPLINEGUARD and CAD present",await ev("typeof SPLINEGUARD==='object'&&typeof SPLINE==='object'&&typeof CAD==='object'"));
 ok("guard refuses tiny tolerance in the page",await ev("(()=>{const r=SPLINEGUARD.flatten({degree:3,ctrl:[[0,0],[10,10],[-10,10],[0,0]],knots:[0,0,0,0,1,1,1,1],weights:null},1e-12);return r.over===true&&r.pts.length===0})()"));
 ok("guard flattens normally in the page",await ev("SPLINEGUARD.flatten({degree:3,ctrl:[[0,0],[10,10],[-10,10],[0,0]],knots:[0,0,0,0,1,1,1,1],weights:null},0.01).pts.length>8"));
 const dx="0\nSECTION\n2\nENTITIES\n0\nSPLINE\n8\nCV\n210\n0\n220\n0\n230\n1\n70\n8\n71\n3\n72\n8\n73\n4\n74\n0\n40\n0\n40\n0\n40\n0\n40\n0\n40\n1\n40\n1\n40\n1\n40\n1\n10\n0\n20\n0\n30\n0\n10\n10\n20\n10\n30\n0\n10\n-10\n20\n10\n30\n0\n10\n0\n20\n0\n30\n0\n0\nENDSEC\n0\nEOF\n";
 const res=await ev("(()=>{const d=CAD.loadDXF("+JSON.stringify(dx.replace(/\\n/g,"\n"))+");const u=JSON.stringify(d.unsupported);const n=d.cmd('SPLINEFLAT 0.01');return u+' '+(Array.isArray(n)&&/NOT a guaranteed/.test(n[1])?1:0)+' '+d.ents.length+' '+d.ents[0].approx.tol})()");
 ok("page: DXF SPLINE listed then converted at typed tol: "+res,/"SPLINE":1/.test(res)&&/ 1 1 0.01$/.test(res));
 console.log(log.join("\n"));try{ch.kill()}catch(e){}process.exit(process.exitCode||0)})();
