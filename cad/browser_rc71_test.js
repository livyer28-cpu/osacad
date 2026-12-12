// RC71: Measure group offers Select by layer instead of Explain the number; Explain stays reachable under All tools
const fs=require("fs"),cp=require("child_process"),http=require("http");
const URL="file://"+__dirname+"/cad.html",PORT=21020+Math.floor(Math.random()*400);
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
const SH=process.env.SHOTDIR||"/tmp/";const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync(SH+n,Buffer.from(r.result.data,"base64"))};
const go=async(q)=>{await send("Page.navigate",{url:URL+q});await sleep(900)};
await go("");await E(P);
await go("");await E('setLang("en");1');
const m=JSON.parse(await E('JSON.stringify(DOCK_BASE.find(g=>g[0]==="measure")[2])'));
ok("measure group has selbylayer",m.includes("selbylayer"));
ok("measure group no longer has explain",!m.includes("explain"));
ok("selbylayer still in Edit group",JSON.parse(await E('JSON.stringify(DOCK_BASE.find(g=>g[0]==="edit")[2])')).includes("selbylayer"));
ok("explain reachable in All tools list",(await E('FILEIDS.includes("explain")'))===true);
await E('showMenu("file");1');await sleep(300);
ok("All tools menu has an Explain button",(await E('[...document.querySelectorAll("#pop button, #pop .tb, #pop *")].some(x=>x.textContent&&x.textContent.trim()==="Explain the number")'))===true);
await E('uiAct("explain");1');await sleep(300);
ok("explain panel still opens",(await E('!!document.getElementById("expp")'))===true);
await E('document.getElementById("exp_close").click();uiAct("selbylayer");1');await sleep(200);
ok("selbylayer action sets the tool",(await E('tool==="SELBYLAYER"'))===true);
await E('doc.ents=[];const a=doc.arc([0,0],10,0,180);const c=doc.circle([30,0],5);window.__a=a;window.__c=c;1');
const A=async(k,id,x)=>JSON.stringify(await E('(()=>{const e=doc.get('+id+');hover={k:"'+k+'",id:'+id+',p:'+x+'};return pickedDimensionAnchor()})()'));
ok("arc mid snap gives arc-mid anchor",/"arc-mid"/.test(await A("mid","__a","[0,10]")));
ok("arc quadrant snap gives arc-quadrant 90",/"arc-quadrant".*90/.test(await A("qua","__a","[0,10]")));
ok("arc quadrant outside the arc gives null",(await A("qua","__a","[0,-10]"))==="null");
ok("circle quadrant snap gives circle-quadrant 180",/"circle-quadrant".*180/.test(await A("qua","__c","[25,0]")));
ok("circle mid snap gives null",(await A("mid","__c","[30,5]"))==="null");
console.log("PASS "+pass+" FAIL "+fail);ch.kill();process.exit(fail?1:0);
})();
