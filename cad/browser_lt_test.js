const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl36",PROF="/tmp/prof36_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21044","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21044/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 await E("APP.view().s=20;APP.view().ox=100;APP.view().oy=600;APP.draw();1");
 const W=(x,y)=>[100+x*20,600-y*20];



 await E("APP.doc.layer('L1',1);APP.doc.cmd('LINE 0,0 18,0');APP.doc.cmd('LINE 0,2 18,2');APP.doc.cmd('LINE 0,4 18,4');APP.doc.cmd('LINE 0,6 18,6');APP.view().s=20;APP.view().ox=20;APP.view().oy=300;APP.draw();1");
 const ids=JSON.parse(await E("JSON.stringify(APP.doc.ents.map(e=>e.id))"));
 const apply=async(i,o)=>E("APP.doc.setProps(["+ids[i]+"],"+JSON.stringify(o)+");APP.draw();1");
 await apply(1,{lt:"DASHED"});await apply(2,{lt:"HIDDEN"});await apply(3,{lt:"CENTER",lw:1});
 // sample the canvas along each line's row: count runs of lit pixels and the line thickness
 const probe=async(wy)=>JSON.parse(await E("JSON.stringify((()=>{const d=devicePixelRatio,y=Math.round((300-"+wy+"*20)*d),x0=Math.round(30*d),x1=Math.round(370*d),img=cv.getContext('2d').getImageData(0,0,cv.width,cv.height);const lit=(x,yy)=>img.data[(yy*cv.width+x)*4+3]>60;let runs=0,prev=false,on=0;for(let x=x0;x<x1;x++){const l=lit(x,y)||lit(x,y-1)||lit(x,y+1)||lit(x,y-2)||lit(x,y+2);if(l&&!prev)runs++;prev=l;if(l)on++}let th=0;const xm=Math.round(40*d);for(let yy=y-12;yy<=y+12;yy++){let any=false;for(let x=x0;x<x1;x++){if(lit(x,yy)){any=true;break}}if(any)th++}return {runs,on,total:x1-x0}})())"));
 const R=[];for(let i=0;i<4;i++)R.push(await probe(i*2));
 ok("CONTINUOUS line is one unbroken run: "+JSON.stringify(R[0]),R[0].runs===1&&R[0].on>=R[0].total-3);
 ok("DASHED shows several dashes: "+JSON.stringify(R[1]),R[1].runs>=8&&R[1].on<R[1].total*0.8);
 ok("HIDDEN has shorter dashes than DASHED (more runs): "+JSON.stringify(R[2]),R[2].runs>R[1].runs);
 ok("CENTER pattern runs differ from DASHED: "+JSON.stringify(R[3]),R[3].runs>=4&&R[3].runs!==R[1].runs);
 // thickness: line 3 has lw 1.0 -> 4 px; line 0 is 1 px
 const th=async(wy)=>E("(()=>{const d=devicePixelRatio,y=Math.round((300-"+wy+"*20)*d),img=cv.getContext('2d').getImageData(0,0,cv.width,cv.height);let c=0;const x=Math.round(60*d);for(let k=-10;k<=10;k++){let any=false;for(let xx=Math.round(30*d);xx<Math.round(370*d);xx++){if(img.data[((y+k)*cv.width+xx)*4+3]>60){any=true;break}}if(any)c++}return c})()");
 const t0=await th(0),t3=await th(6);ok("lineweight 1.0 mm draws thicker than the default: "+t0+" vs "+t3+" device rows",t3>=t0*2);
 await shot("osacad_linetypes.png");
 // panels: entity buttons
 await E("sel.clear();sel.add("+ids[0]+");APP.showPanel('props');1");await sleep(150);
 const labs=JSON.parse(await E("JSON.stringify(Array.from(document.querySelectorAll('#pop button')).map(b=>b.textContent))"));ok("entity panel offers 4 linetypes and 5 lineweights: "+labs.join("|"),["Continuous","Dashed","Hidden","Center","ByLayer","0.25"].every(x=>labs.includes(x)));
 await E("Array.from(document.querySelectorAll('#pop button')).find(b=>b.textContent==='Center').click();1");await sleep(80);ok("panel button sets CENTER",(await E("APP.doc.get("+ids[0]+").lt"))==="CENTER");
 await E("Array.from(document.querySelectorAll('#pop button')).find(b=>b.textContent==='0.5').click();1");await sleep(80);ok("panel button sets 0.5 mm",(await E("APP.doc.get("+ids[0]+").lw"))===0.5);
 // layer panel cycles
 await E("APP.showPanel('layers');1");await sleep(150);
 const row=JSON.parse(await E("JSON.stringify(Array.from(document.querySelectorAll('#pop .frow')).map(r=>Array.from(r.querySelectorAll('button')).map(b=>b.textContent)))"));ok("layer row has linetype and lineweight buttons: "+JSON.stringify(row[1]),row[1].includes("Continuous"));
 await E("Array.from(document.querySelectorAll('#pop .frow')[1].querySelectorAll('button')).find(b=>b.textContent==='Continuous').click();1");await sleep(80);ok("layer linetype cycles to DASHED",(await E("APP.doc.layers.L1.lt"))==="DASHED");
 await E("APP.closePop();setLang('ar');APP.showPanel('layers');1");await sleep(100);ok("Arabic layer panel shows متقطع",(await E("document.getElementById('pop').textContent")).includes("متقطع"));
 await send("Browser.close").catch(()=>{});
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
