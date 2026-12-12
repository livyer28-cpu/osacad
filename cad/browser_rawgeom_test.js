const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl_rg",PROF="/tmp/prof_rg_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21064","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21064/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 const dxf=T([[0,"SECTION"],[2,"ENTITIES"],
  [0,"HATCH"],[8,"0"],[62,1],[2,"SOLID"],[70,1],[71,0],[91,2],
  [92,7],[72,0],[73,1],[93,4],[10,0],[20,0],[10,10],[20,0],[10,10],[20,10],[10,0],[20,10],[97,0],
  [92,7],[72,0],[73,1],[93,4],[10,3],[20,3],[10,6],[20,3],[10,6],[20,6],[10,3],[20,6],[97,0],[75,0],[76,1],[98,0],
  [0,"MTEXT"],[8,"0"],[10,12],[20,2],[40,1.5],[41,10],[71,1],[1,"HELLO\\Pnote2"],
  [0,"ENDSEC"],[0,"EOF"]]);
 await E("window.confirm=()=>true;1");
 await E("(()=>{const f=new File(["+JSON.stringify(dxf)+"],'r.dxf');document.getElementById('file').onchange({target:{files:[f],value:''}})})()");await sleep(400);
 await E("document.getElementById('wiz')&&document.getElementById('wiz').remove();1");
 const view=async()=>E("APP.view().s=20;APP.view().ox=20;APP.view().oy=300;APP.draw();1");await view();
 // pixel probes in canvas CSS px: world (x,y) -> (20+20x, 300-20y)
 const lit=async(x0,y0,x1,y1)=>E("(()=>{const d=devicePixelRatio,img=cv.getContext('2d').getImageData(Math.round("+x0+"*d),Math.round("+y0+"*d),Math.round(("+x1+"-"+x0+")*d),Math.round(("+y1+"-"+y0+")*d));let n=0;for(let i=3;i<img.data.length;i+=4)if(img.data[i]>60)n++;return n})()");
 ok("the file lists MTEXT and HATCH as kept, ents=0",(await E("APP.doc.ents.length"))===0&&(await E("APP.doc.raw.length"))===2);
 const outerL=await lit(18,95,23,305), innerL=await lit(78,235,83,245), outsideNone=await lit(240,60,300,120), mtx=await lit(258,250,330,275);
 ok("hatch outer edge is drawn (lit pixels at world x=0): "+outerL,outerL>40);
 ok("hatch island edge is drawn (world x=3, y 3..6): "+innerL,innerL>5);
 const px=async(x,y)=>E("(()=>{const d=devicePixelRatio,i=cv.getContext('2d').getImageData(Math.round("+x+"*d),Math.round("+y+"*d),1,1).data;return i[0]+','+i[1]+','+i[2]})()");
 { const bg=await px(300,100), ring=await px(50,200), hole=await px(110,210); ok("solid hatch fills the ring between outer and island (differs from background): "+ring+" vs "+bg,ring!==bg); ok("the island is a hole, not filled (even-odd): "+hole+" vs "+bg,hole===bg); }
 ok("blank area stays empty: "+outsideNone,outsideNone===0);
 ok("MTEXT is drawn at its insertion point (lit pixels right of x=12): "+mtx,mtx>60);
 await E("resize();1");await view();await shot("osacad_mtext_hatch_view.png");
 await E("doc.layers['0'].off=true;APP.draw();1");const offN=await lit(18,95,23,305);ok("layer off hides them: "+offN,offN===0);await E("doc.layers['0'].off=false;APP.draw();1");
 await E("APP.doc.cmd('LINE 0,12 3,12');1");await sleep(200);
 await send("Page.navigate",{url:URL});await sleep(1000);await E("document.getElementById('wiz')&&document.getElementById('wiz').remove();1");await view();
 ok("after autosave and reload still drawn: "+(await lit(18,95,23,305)),(await lit(18,95,23,305))>40&&(await lit(258,250,330,275))>60);
 // Arabic notes view (separate file): UTF-8 and \U+ escaped, with digits, a mixed line and a Latin line
 { const AR="\u063a\u0631\u0641\u0629 \u0627\u0644\u0645\u0639\u064a\u0634\u0629", ESC="\\U+0645\\U+0644\\U+0627\\U+062D\\U+0638\\U+0627\\U+062A";
  const W=(t,y)=>[[0,"MTEXT"],[8,"0"],[10,1],[20,y],[40,1.2],[71,1],[1,t]];
  const dx=T([[0,"SECTION"],[2,"ENTITIES"],...W(AR+"\\P\u0627\u0644\u0645\u0633\u0627\u062d\u0629 12.5 \u0645\u00b2",12),...W(ESC,8),...W("Room 3 \u063a\u0631\u0641\u0629 4",5),...W("3.5",2),[0,"ENDSEC"],[0,"EOF"]]);
  await E("localStorage.clear();1");await send("Page.navigate",{url:URL});await sleep(900);await E("document.getElementById('wiz')&&document.getElementById('wiz').remove();1");
  await E("(()=>{const f=new File(["+JSON.stringify(dx)+"],'ar.dxf');document.getElementById('file').onchange({target:{files:[f],value:''}})})()");await sleep(400);
  await E("document.getElementById('wiz')&&document.getElementById('wiz').remove();1");await E("resize();1");await view();
  ok("Arabic notes: 4 MTEXT drawn with rtl flags on the Arabic lines",(await E("JSON.stringify(CAD.rawGeom(APP.doc).items.map(x=>x.rtl))"))==='[[true,true],[true],[false],[false]]');
  const n1=await lit(18,20,140,70),n2=await lit(18,125,140,160);ok("Arabic note lines paint pixels: "+n1+" and "+n2,n1>150&&n2>150);
  await shot("osacad_mtext_arabic_view.png"); }
 // width wrap (group 41): a long Arabic note with width 6 drawing units wraps into several visual lines instead of one long line
 { const L="\u0647\u0630\u0627 \u0646\u0635 \u0637\u0648\u064a\u0644 \u062c\u062f\u0627 \u064a\u062c\u0628 \u0623\u0646 \u064a\u0646\u0642\u0633\u0645 \u0625\u0644\u0649 \u0639\u062f\u0629 \u0633\u0637\u0648\u0631 \u0639\u0646\u062f \u0639\u0631\u0636 \u0627\u0644\u0645\u0646\u0637\u0642\u0629";
  const dw=T([[0,"SECTION"],[2,"ENTITIES"],[0,"MTEXT"],[8,"0"],[10,1],[20,12],[40,1],[41,6],[71,1],[1,L],[0,"ENDSEC"],[0,"EOF"]]);
  await E("localStorage.clear();1");await send("Page.navigate",{url:URL});await sleep(900);await E("document.getElementById('wiz')&&document.getElementById('wiz').remove();1");
  await E("(()=>{const f=new File(["+JSON.stringify(dw)+"],'w.dxf');document.getElementById('file').onchange({target:{files:[f],value:''}})})()");await sleep(400);
  await E("document.getElementById('wiz')&&document.getElementById('wiz').remove();1");await E("resize();1");await view();
  const right=await lit(20+20*7.2,40,380,300);ok("wrapped note does not run past its width (6 units = 120 px from x=1): lit pixels beyond x=7.2: "+right,right===0);
  const rows=await E("(()=>{const d=devicePixelRatio,img=cv.getContext('2d').getImageData(0,0,cv.width,cv.height);let rs=0,prev=false;for(let y=Math.round(40*d);y<Math.round(300*d);y++){let l=false;for(let x=Math.round(20*d);x<Math.round(160*d);x++)if(img.data[(y*cv.width+x)*4+3]>60){l=true;break}if(l&&!prev)rs++;prev=l}return rs})()");
  ok("wrapped into 3 or more visual lines: "+rows,rows>=3);
  await shot("osacad_mtext_arabic_wrap.png"); }

 await send("Browser.close").catch(()=>{});
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
