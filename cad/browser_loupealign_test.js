// Pixel check of the touch loupe: the magnified picture must show the drawing at 2.5x around the finger, so a line 6 px right of the finger appears 15 px right of the crosshair (and one 8 px above appears 20 px above).
const { spawn } = require("child_process"), fs = require("fs");
const PROF="/tmp/prof_la_"+process.pid; fs.rmSync(PROF,{recursive:true,force:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21041","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21041/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const E=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.enable");
 for (const dpr of [1,2,2.625,3]) {
  await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:dpr,mobile:true});
  await send("Page.navigate",{url:URL});await sleep(800);
  await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);
  await E('setLang("en")');
  // big mm-style coordinates: line at x=231770, y=80739; view maps them onto the screen
  await E("snapOn=false;doc.line([231770,80000],[231770,81500]);doc.line([231000,80739],[232500,80739]);APP.setTool('LINE');view.s=0.2;view.ox=300-231770*0.2;view.oy=400+80739*0.2;draw();1");
  const RT=await E("(()=>{const r=document.getElementById('cv').getBoundingClientRect();return [r.left,r.top]})()");
  const touch=async(type,x,y)=>send("Input.dispatchTouchEvent",{type,touchPoints:type==="touchEnd"?[]:[{x:x+RT[0],y:y+RT[1],id:1}]});
  // finger 6 px right of the vertical line and 8 px below the horizontal line (screen y grows down)
  const fx=300+6, fy=400+8;
  await E(`(()=>{const w=S2W([${fx},${fy}]);doc.arc(w,50,0,180);draw()})()`);
  await touch("touchStart",fx,fy);await sleep(400);
  const o=await E(`(()=>{if(!(g&&g.prec))return null;const f=g.prec,lq=g.loupe,d=devicePixelRatio,im=cx.getImageData(0,0,cv.width,cv.height),W=cv.width;
    const isLine=(x,y)=>{const i=(Math.round(y*d)*W+Math.round(x*d))*4;const a=im.data[i],b=im.data[i+1],c=im.data[i+2];return a+b+c>200&&Math.abs(a-b)<60};
    let vx=null,hy=null;const R=56; for(let x=lq[0]-R+6;x<lq[0]+R-6;x++){ if(isLine(x,lq[1]-30)&&isLine(x+1,lq[1]-30)||isLine(x,lq[1]-30)){ vx=x;break;} }
    for(let y=lq[1]-R+6;y<lq[1]+R-6;y++){ if(isLine(lq[0]+30,y)){ hy=y;break;} }
    return {f,lq,vx,hy,pick:cursor,w:S2W(f)}})()`);
  ok("dpr "+dpr+": loupe is open on hold", !!o);
  if(o){
   const dx=o.vx==null?null:o.vx-o.lq[0], dy=o.hy==null?null:o.hy-o.lq[1];
   ok("dpr "+dpr+": picked point equals the finger point (no snap): "+JSON.stringify(o.pick)+" vs "+JSON.stringify(o.w), Math.abs(o.pick[0]-o.w[0])<1e-6&&Math.abs(o.pick[1]-o.w[1])<1e-6);
   const ap=await E(`(()=>{const lq=g.loupe,d=devicePixelRatio,im=cx.getImageData(0,0,cv.width,cv.height),W=cv.width;const lit=(x,y)=>{let m=0;for(let yy=-2;yy<=2;yy++){const i=((Math.round(y*d)+yy)*W+Math.round(x*d))*4;m=Math.max(m,im.data[i]+im.data[i+1]+im.data[i+2])}return m>200};return [lit(lq[0],lq[1]-25),lit(lq[0],lq[1]+25)]})()`);
   ok("dpr "+dpr+": ARC (r=10 px, upper half) shows its crown 25 px above the crosshair at 2.5x and not below", ap&&ap[0]===true&&ap[1]===false);
   ok("dpr "+dpr+": vertical line 6 px left of the finger appears about 15 px left of the crosshair (saw "+dx+")", dx!=null&&Math.abs(dx+15)<=(dpr<2?3.5:2));
   ok("dpr "+dpr+": horizontal line 8 px above the finger appears about 20 px above the crosshair (saw "+dy+")", dy!=null&&Math.abs(dy+20)<=(dpr<2?3.5:2));
  }
  await touch("touchEnd");await sleep(100);
 }
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
