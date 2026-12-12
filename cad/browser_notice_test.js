const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl40",PROF="/tmp/prof40_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21052","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21052/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 const ln=(y,extra)=>[[0,"LINE"],[8,"0"],...(extra||[]),[10,0],[20,y],[11,5],[21,y]];
 const dxf=T([[0,"SECTION"],[2,"TABLES"],[0,"TABLE"],[2,"STYLE"],[70,0],[0,"ENDTAB"],[0,"ENDSEC"],[0,"SECTION"],[2,"ENTITIES"],
  ...ln(0,[[6,"GHOSTA"]]),...ln(1,[[6,"GHOSTB"]]),...ln(2,[[6,"GHOSTC"]]),...ln(3,[[6,"GHOSTD"]]),
  [0,"LINE"],[8,"0"],[10,0],[20,5],[30,0],[11,5],[21,5],[31,4],
  [0,"ELLIPSE"],[8,"0"],[10,3],[20,3],[30,0],[11,2],[21,0],[31,1],[210,0],[220,0],[230,1],[40,0.5],[41,0],[42,6.283185307179586],
  [0,"TEXT"],[8,"0"],[10,1],[20,1],[30,0],[40,2],[1,"hello"],[7,"NOSUCH"],
  [0,"HELIX"],[8,"0"],[0,"MESH"],[8,"0"],[0,"LEADER"],[8,"0"],[0,"WIPEOUT"],[8,"0"],
  [0,"ENDSEC"],[0,"EOF"]]);
 await E("window.confirm=()=>true;1");
 const info=async()=>JSON.parse(await E("JSON.stringify((()=>{const r=e=>{const b=e.getBoundingClientRect();return {t:Math.round(b.top),b:Math.round(b.bottom),h:Math.round(b.height)}};const w=document.getElementById('wiz');const kids=w?Array.from(w.querySelectorAll('fieldset div')):[];return {vh:innerHeight,msg:r(document.getElementById('msg')),cmd:r(document.getElementById('cmdrow')),btn:!!document.getElementById('dxfdet'),wiz:w?{sh:w.scrollHeight,ch:w.clientHeight,pos:getComputedStyle(w).position}:null,last:kids.length?r(kids[kids.length-1]):null,close:w?r(w.querySelector('.wbar button')):null,n:kids.length}})())"));
 for(const [W,H] of [[412,860],[360,640]]){
  await send("Emulation.setDeviceMetricsOverride",{width:W,height:H,deviceScaleFactor:2,mobile:true});
  for(const lang of ["ar","fr","en"]){
   await E("document.getElementById('wiz')&&document.getElementById('wiz').remove();setLang('"+lang+"');1");
   await E("(()=>{const f=new File(["+JSON.stringify(dxf)+"],'n.dxf');document.getElementById('file').onchange({target:{files:[f],value:''}})})()");await sleep(500);
   let a=await info(); const tag=lang+" "+W+"x"+H;
   ok(tag+": details panel opens by itself because the file has losses (fullscreen, scrollable)",a.wiz&&a.wiz.pos==="fixed"&&a.n>=6);
   ok(tag+": strip does not overlap the command bar ("+JSON.stringify(a.msg)+" vs "+JSON.stringify(a.cmd)+")",a.msg.b<=a.cmd.t+1);
   if(lang==="ar"&&W===412)await shot("osacad_0.24.1_notice_ar_top.png");
   await E("(()=>{const w=document.getElementById('wiz');w.scrollTop=w.scrollHeight;1})()");await sleep(150);a=await info();
   ok(tag+": scrolled to the end the LAST note is fully inside the screen and not behind the close button ("+JSON.stringify(a.last)+" close "+JSON.stringify(a.close)+")",a.last.b<=a.vh&&a.last.t>=0&&(a.close.t>=a.last.b-1||a.close.b<=a.last.t));
   const txt=await E("document.getElementById('wiz').textContent");
   ok(tag+": all loss notes and the fixed note are in the panel text",/GHOSTA/.test(txt)&&/GHOSTD/.test(txt)&&/HEADER/.test(txt)&&(/NOSUCH/.test(txt))&&/HELIX|MESH|LEADER|WIPEOUT/.test(txt));
   if(lang==="ar"&&W===412)await shot("osacad_0.24.1_notice_ar_bottom.png");
   await E("document.querySelector('#wiz .wbar button').click();1");await sleep(100);
   a=await info();ok(tag+": close returns to the drawing and the strip shows the Details button again",a.wiz===null&&a.btn);
   await E("document.getElementById('dxfdet').click();1");await sleep(100);a=await info();ok(tag+": Details button reopens the panel",a.wiz!==null);
   await E("document.getElementById('wiz').remove();1");
  }}
 // stress: a list far longer than the screen must be reachable to its last line
 await send("Emulation.setDeviceMetricsOverride",{width:360,height:640,deviceScaleFactor:2,mobile:true});
 await E("setLang('ar');document.getElementById('wiz')&&document.getElementById('wiz').remove();for(let i=0;i<40;i++)APP.doc.loss.push('LINE with different start and end Z (sloped line, drawn flat)');APP.doc.loss.push('linetypes used but not kept (shown and saved as continuous, complex definitions or not defined in the file): LASTONE');openDxfDetails();1");await sleep(200);
 let st=await info();ok("stress: the panel is longer than the screen ("+JSON.stringify(st.wiz)+")",st.wiz.sh>st.wiz.ch*2);
 await E("(()=>{const w=document.getElementById('wiz');w.scrollTop=w.scrollHeight;1})()");await sleep(200);st=await info();
 ok("stress: after scrolling the LAST note is inside the screen and clear of the close button ("+JSON.stringify(st.last)+" "+JSON.stringify(st.close)+")",st.last.b<=st.vh&&st.last.t>=0&&st.close.t>=st.last.b-1&&/LASTONE/.test(await E("document.querySelector('#wiz fieldset:nth-of-type(1)').lastChild.textContent")));
 await shot("osacad_0.24.1_notice_stress_bottom.png");
 // blocking confirmation kept: with losses, plain save is refused, reduced copy asks
 const blocked=await E("(()=>{try{CAD.toDXF(APP.doc);return false}catch(e){return !!e.loss}})()");ok("save with listed losses is still blocked until a reduced copy is accepted",blocked===true);
 await send("Browser.close").catch(()=>{});
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
