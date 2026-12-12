/* RC34: snap bbox cache reuse, perf sections, docked cancel chip, compact status line, horizontal steep-measure text */
const { spawn } = require("child_process"), fs = require("fs");
const PROF="/tmp/prof_rc34_"+process.pid; fs.rmSync(PROF,{recursive:true,force:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21100","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21100/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(m2,p={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method:m2,params:p}))});
 const ev=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.enable");
 await send("Emulation.setDeviceMetricsOverride",{width:411,height:506,deviceScaleFactor:2.625,mobile:true});
 await send("Page.navigate",{url:URL});await sleep(1200);
 await ev("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));1");
 await send("Page.navigate",{url:URL});await sleep(1000);
 // 1: bootRestore section recorded at boot
 const pt0=await ev("perfText()");
 ok("perfText has a sections line with bootRestore timed", /sections \(n avg\/max ms\): [^\n]*bootRestore 1x [0-9]/.test(pt0));
 // drawing for snap work
 await ev(`(()=>{const d=APP.doc;for(let i=0;i<2000;i++){const x=(i%50)*25, y=Math.floor(i/50)*30;d.add({t:"LINE",a:[x,y],b:[x+18,y+12]})}APP.draw();1})()`);
 await ev("APP.fit();1");await sleep(300);
 // 2: second pick without an edit makes zero bbox calls (persistent cache)
 const r=await ev(`(()=>{
   const ob=APP.doc.bbox.bind(APP.doc); let n=0; APP.doc.bbox=(...a)=>{n++;return ob(...a)};
   pick([300,250]); const n1=n; n=0; pick([305,255]); const n2=n; n=0;
   APP.doc.add({t:"LINE",a:[0,0],b:[5,5]}); pick([310,260]); const n3=n;
   APP.doc.bbox=ob; return JSON.stringify({n1,n2,n3});})()`);
 const rr=JSON.parse(r);
 ok("first pick computes bboxes ("+rr.n1+")", rr.n1>0);
 ok("second pick reuses the cache, zero bbox calls", rr.n2===0);
 ok("an edit invalidates the cache ("+rr.n3+" recomputed)", rr.n3>0);
 // 3: pick section counted in perfText
 const pt1=await ev("perfText()");
 ok("pick timings appear in perfText", /pick 3x [0-9]/.test(pt1));
 // 4: (RC36: the RC34 docking was reverted at the owner's request) cancel chip back in its old place: bottom, start side, large
 await ev("APP.setTool('LINE');1");await sleep(200);
 const fr=JSON.parse(await ev("(()=>{const b=document.getElementById('fab_enter');if(!b)return 'null';const q=b.getBoundingClientRect();return JSON.stringify({top:q.top,left:q.left,right:innerWidth-q.right,h:q.height,disp:getComputedStyle(document.getElementById('fab')).display})})()"));
 ok("cancel chip visible in its old place (bottom, start side, 44+ px): "+JSON.stringify(fr), fr.disp==="flex" && fr.top>250 && Math.min(fr.left,fr.right)<30 && fr.h>=44);
 // 5: status line compact: 11px, single line, clipped
 const st=JSON.parse(await ev("(()=>{const s=document.getElementById('stat'),c=getComputedStyle(s);return JSON.stringify({fs:parseFloat(c.fontSize),h:s.clientHeight,nowrap:c.whiteSpace,ell:c.textOverflow,mw:c.maxWidth})})()"));
 ok("status line 11px single-line clipped: "+JSON.stringify(st), st.fs<=11.5 && st.nowrap==="nowrap" && st.ell==="ellipsis" && st.h<=16 && st.mw!=="none");
 // 6: steep (vertical) live-measure text drawn horizontal: no ~90deg rotate before its fillText
 await ev("APP.setTool('DIST');1");await sleep(150);
 const m=await ev(`(()=>{
   const rec=[],rots=[];
   const of=CanvasRenderingContext2D.prototype.fillText, orr=CanvasRenderingContext2D.prototype.rotate;
   CanvasRenderingContext2D.prototype.rotate=function(a){rots.push(a);return orr.call(this,a)};
   CanvasRenderingContext2D.prototype.fillText=function(s2,x,y){rec.push({t:String(s2),rot:rots.slice()});rots.length=0;return of.apply(this,arguments)};
   APP.doc.ents.length=0;
   APP.tap([200,300]); APP.tap([200,140]);  // vertical pair on screen
   rots.length=0; APP.draw();
   CanvasRenderingContext2D.prototype.fillText=of; CanvasRenderingContext2D.prototype.rotate=orr;
   const hit=rec.filter(q=>/^[0-9]+\\.[0-9]/.test(q.t)); const bad=hit.filter(q=>q.rot.some(a=>Math.abs(Math.abs(a)-Math.PI/2)<0.35));
   return JSON.stringify({hits:hit.length, steepRotated:bad.length, sample:hit.slice(-1)});})()`);
 const mm=JSON.parse(m);
 ok("live vertical measurement text drawn without a ~90deg rotation: "+m, mm.hits>0 && mm.steepRotated===0);
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})().catch(e=>{console.log("FAIL harness:",e.message);ch.kill();process.exit(1)});
