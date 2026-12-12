// Measurement transparency: snapped/free/ambiguous points are reported with the DIST result (desktop only)
const fs=require("fs"),cp=require("child_process"),http=require("http");
const URL="file://"+__dirname+"/cad.html",PORT=21048+Math.floor(Math.random()*400);
const sleep=m=>new Promise(r=>setTimeout(r,m));
(async()=>{
const prof="/tmp/ws_prof_"+process.pid;
const ch=cp.spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port="+PORT,"--user-data-dir="+prof,"about:blank"],{stdio:"ignore"});
let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:"+PORT+"/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
const E=async x=>{const r=await send("Runtime.evaluate",{expression:x,awaitPromise:true,returnByValue:true});return r.result.result&&r.result.result.value};
let fail=0,pass=0;const ok=(n,c)=>{console.log((c?"PASS ":"FAIL ")+n);c?pass++:fail++};
setTimeout(()=>{console.log("FAIL timeout");process.exit(1)},60000);
await send("Page.enable");await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
const P="localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))";
await send("Page.navigate",{url:URL});await sleep(800);await E(P);await send("Page.navigate",{url:URL});await sleep(800);await E('setLang("en")');
await E('APP.doc.cmd("RECTANG 0,0 12,6");APP.doc.cmd("CIRCLE 6,3 1");APP.fit();1');
const m=async(off)=>{await E('APP.setTool("DIST");1');return E(`(function(){const a=APP.W2S?0:0;const A=W2S([0,0]),B=W2S([12,6]);APP.tap([A[0]+${off},A[1]-${off}]);APP.tap([B[0]-${off},B[1]+${off}]);return document.getElementById("msg").textContent})()`)};
let r=await m(4);
ok("coordinates are X first then Y, each inside an isolate so right-to-left text cannot swap them (the user read x=240620,y=14371 as swapped)",r.indexOf("\u2066(X 0, Y 0)\u2069")>0);
ok("snapped endpoints are named with coordinates, distance shows 3 decimals not 4",/P1 endpoint \u2066\(X 0, Y 0\)\u2069\nP2 endpoint \u2066\(X 12, Y 6\)\u2069/.test(r)&&/Distance: \u206613\.416\u2069/.test(r)&&!/Warning/.test(r)&&!/13\.4164/.test(r));
const L1=r.split("\n");
ok("readout is separate short lines: distance, dx/dy, angle, unit note, one line per point",L1.length===6&&/^Distance: /.test(L1[0])&&/^dx .*dy /.test(L1[1])&&/^Angle: /.test(L1[2])&&L1[3]==="unit not stated in the file"&&/^P1 /.test(L1[4])&&/^P2 /.test(L1[5]));
ok("every number is bidi-isolated and the \" | \" run-on is gone",!/ \| /.test(r)&&/\u2066[-\d.]+\u2069/.test(L1[1])&&/\u2066[\d.]+\u00b0\u2069/.test(L1[2]));
r=await m(20);
ok("free points are flagged as approximate",/free point/.test(r)&&/Warning: a point was not snapped/.test(r));
ok("warning sits on its own line",r.split("\n").some(l=>/^Warning: a point was not snapped/.test(l)));
await E("doc.insunits=6;1");r=await m(4);ok("stated unit shown with the distance, no unit-missing line",/Distance: \u2066[\d.]+ m\u2069/.test(r)&&!/not stated/.test(r));await E("doc.insunits=undefined;1");r=await m(20);
ok("measured segment overlay is kept",await E("Array.isArray(measLine)&&measLine.length===2"));

await E('setLang("en");fit();APP.setTool("DIST");1');await E(`(function(){const A=W2S([0,0]),B=W2S([12,6]);APP.tap([A[0]+4,A[1]-4]);APP.tap([B[0]-4,B[1]+4]);})()`);
ok("a drawn aligned dimension (yellow line parallel to the segment, offset from it) appears on the drawing after a measure",await E(`(function(){draw();const a=measLine[0],b=measLine[1],dx=b[0]-a[0],dy=b[1]-a[1],L=Math.hypot(dx,dy),o=measDimOff(),m=[(a[0]+b[0])/2-dy/L*o,(a[1]+b[1])/2+dx/L*o],S=W2S(m),d=cx.getImageData(Math.round(S[0]*(window.devicePixelRatio||1))-1,Math.round(S[1]*(window.devicePixelRatio||1))-1,3,3).data;let y=0;for(let i=0;i<d.length;i+=4)if(d[i]>200&&d[i+1]>170&&d[i+2]<140)y++;return y>0})()`));
ok("dimension text is the measured length, 3 decimals, no unit when none stated",await E("measDimTxt()")==="13.416");
ok("keep-as-dimension button is present",await E('!!document.getElementById("measKeep")'));
const n0=await E("doc.ents.length");await E('document.getElementById("measKeep").click();1');
ok("Keep adds exactly one real dimension on layer DIM, drawn only on the user's tap",await E('doc.ents.length')>n0&&await E('doc.ents.some(e=>e.layer==="DIM")')&&await E("measLine===null"));
await E("doc.undo();1");ok("undo removes it again",await E("doc.ents.length")===n0);
await E('setLang("en");fit();APP.setTool("DIST");1');await E(`(function(){const A=W2S([0,0]),B=W2S([12,6]);APP.tap([A[0]+4,A[1]-4]);APP.tap([B[0]-4,B[1]+4]);})()`);
await E("view.s=view.s/10;draw();1");r=await m(6);
ok("ambiguous snap at small zoom is flagged and the wrong pick is named",/midpoint/.test(r)&&/snap points are near your tap/.test(r));
await E("APP.setTool('LINE');1");ok("overlay cleared on tool change",await E("measLine===null"));
await E('setLang("ar");1');await E('APP.setTool("DIST");1');await E("fit();1");
r=await E(`(function(){const A=W2S([0,0]),B=W2S([12,6]);APP.tap([A[0]+25,A[1]-25]);APP.tap([B[0]-25,B[1]+25]);return document.getElementById("msg").textContent})()`);
ok("Arabic warning present",/نقطة حرة/.test(r)&&/تحذير/.test(r));
await E('setLang("en");fit();APP.setTool("MEASOBJ");1');
r=await E(`(function(){const A=W2S([0,3]);APP.tap([A[0]+3,A[1]]);return document.getElementById("msg").textContent})()`);
ok("Measure object reads exact polyline values",/PLINE/.test(r)&&/closed/.test(r)&&/length 36/.test(r)&&/area 72/.test(r));
ok("Measure object is in the measure tray",await E("dockList().find(x=>x[0]==='measure')[2].includes('MEASOBJ')"));
console.log("passed "+pass+" failed "+fail);ch.kill();process.exit(fail?1:0)})();
