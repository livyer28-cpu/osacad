// Measurement transparency: snapped/free/ambiguous points are reported with the DIST result (desktop only)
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
// default (no query, nothing stored) = full: nothing removed from what the app showed before
await go("");await E('setLang("en");1');
let n=await E('document.querySelectorAll("#dock .dk").length');ok("default edition is full: 6 base + Project (RC70) + Trades + Engineer + More = 10 dock buttons + the side-flip and snap buttons (RC56) + Share (RC72e) = 13, plus the three fixed icons Select, Erase, Ortho (RC72k) = 16 ("+n+")",n===16&&await E('edGet()')==="full");
// URL query selects the edition
await go("?edition=simple");await E('setLang("en");1');
n=await E('document.querySelectorAll("#dock .dk").length');ok("?edition=simple: 6 base + Project (RC70) + More + flip + snap + Share (RC72e) = 11, plus Select, Erase, Ortho (RC72k) = 14 ("+n+")",n===14);
await shot("ed_simple.png");
// simple still reaches every engineer tool through All tools (no lock)
const miss=await E(`(function(){showMenu("file");const h=document.getElementById("pop").textContent;return ["wizard","rebar","formwork","trade","boq"].filter(k=>!h.includes(t(k)))})()`);
ok("simple edition: engineer tools are still listed in the All tools menu (missing: "+JSON.stringify(miss)+")",Array.isArray(miss)&&miss.length===0);
await E('closePop&&closePop();1');
await go("?edition=trades");await E('setLang("en");1');
n=await E('document.querySelectorAll("#dock .dk").length');ok("?edition=trades: 6 base + Project (RC70) + Trades + More + flip + snap + Share (RC72e) = 12, plus Select, Erase, Ortho (RC72k) = 15 ("+n+")",n===15);
await E('document.querySelector("#dock .dk[data-dk=trades]").click();1');await sleep(200);
let tray=await E('[...document.querySelectorAll("#tray .tb")].map(b=>b.dataset.id||"more").join(",")');
ok("Trades tray shows trade, profile, boq, All tools ("+tray+")",tray==="design,trade,profile,boq,more");
await shot("ed_trades_tray.png");
// full engineer tray
await go("?edition=full");await E('setLang("en");1');
await E('document.querySelector("#dock .dk[data-dk=eng]").click();1');await sleep(200);
tray=await E('[...document.querySelectorAll("#tray .tb")].map(b=>b.dataset.id||"more").join(",")');
ok("Engineer tray shows wizard, rebar, formwork, boq, All tools ("+tray+")",tray==="wizard,rebar,formwork,boq,more");
await shot("ed_full_eng_tray.png");
// in-app switch persists and beats the query default
await E('ACT.edition();1');await sleep(150);
ok("edition dialog lists three editions",await E('["ed_simple","ed_trades","ed_full"].every(i=>!!document.getElementById(i))'));
await shot("ed_dialog.png");
await E('document.getElementById("ed_simple").click();1');await sleep(150);
n=await E('document.querySelectorAll("#dock .dk").length');ok("choosing Simple in the dialog hides Trades/Engineer groups ("+n+") and is stored",n===14&&await E('localStorage.getItem("osacad_edition_user")')==="simple");
await go("?edition=full");await E('setLang("en");1');
ok("stored user choice wins over the build default after reload",await E('edGet()')==="simple");
ok("invalid edition value falls back to full",await(async()=>{await E('localStorage.removeItem("osacad_edition_user");1');await go("?edition=pro");return await E('edGet()')==="full"})());
// build default from the Android shell (AndroidBridge.edition), stand-in object injected before the page loads
await send("Page.addScriptToEvaluateOnNewDocument",{source:'window.__NOSIGN=1;window.AndroidBridge={edition:function(){return "trades"}}'});
await go("");await E('localStorage.removeItem("osacad_edition_user");1');await go("");
ok("shell build default (bridge says trades) selects Trades when nothing is stored",await E('edGet()')==="trades"&&await E('document.querySelectorAll("#dock .dk").length')===15);
await E('edSet("simple");1');await go("");
ok("user choice still wins over the shell build default",await E('edGet()')==="simple");
await E('localStorage.removeItem("osacad_edition_user");1');
// no licence/tier words in the edition code
const src=fs.readFileSync(__dirname+"/index.src.html","utf8");
ok("no pro/licence/tier gate words in edition code",!/edGet[\s\S]{0,2500}(licen[sc]e|premium|subscri|paywall)/i.test(src.slice(src.indexOf("const EDITIONS"),src.indexOf("let dockCat"))));
// Arabic labels
await go("?edition=full");await E('setLang("ar");1');
ok("Arabic dock labels exist",await E('["مهنتي","هندسة"].every(x=>document.getElementById("dock").textContent.includes(x))'));
ok("full edition rail (vertical since RC56) on a 412 px phone and the last button (More) can be reached",await E('(function(){window.railAutoHide&&window.railAutoHide(false);const d=document.getElementById("dock");const m=d.querySelector("[data-dk=more]");m.scrollIntoView();const r=m.getBoundingClientRect();return d.scrollHeight>=d.clientHeight&&r.top>=-1&&r.bottom<=window.innerHeight+1&&r.left>=-1&&r.right<=window.innerWidth+1})()'));
ok("dialog close button has a real label",await(async()=>{await E('ACT.edition();1');await sleep(100);const x=await E('document.getElementById("ed_close").textContent');await E('document.getElementById("ed_close").click();1');return x==="Close"||x==="إغلاق"||x==="Fermer"})());   /* 0.31.232: a dialog closes with «إغلاق», per the wording decision */

// startup text must not say "DXF only" now that DWG opens (read-only, partial)
for(const L of ["ar","en","fr"]){await E('setLang("'+L+'");1');const r=await E('t("ready")');ok("startup text ("+L+") states DWG is partial/read-only and not DXF only",/DWG/.test(r)&&!/DXF (only|فقط|seulement)/.test(r))}
await E('setLang("en");1');
// every dock button and every engineer-tray button is reachable at 360 and 412 px
for(const W of [360,412]){
 await send("Emulation.setDeviceMetricsOverride",{width:W,height:860,deviceScaleFactor:2,mobile:true});
 await go("?edition=full");await E(P);await go("?edition=full");await E('setLang("en");1');
 const r=await E('(function(){window.railAutoHide&&window.railAutoHide(false);const d=document.getElementById("dock");const bad=[];d.querySelectorAll(".dk").forEach(b=>{b.scrollIntoView({block:"center"});const q=b.getBoundingClientRect();if(q.left<-1||q.right>innerWidth+1||q.top<-1||q.bottom>innerHeight+1||q.width<30)bad.push(b.dataset.dk)});return bad.join(",")})()');
 ok(W+" px: all dock buttons can be scrolled fully into view ("+(r||"none clipped")+")",r==="");
 await E('document.querySelector("#dock [data-dk=eng]").click();1');await sleep(200);
 const r2=await E('(function(){const t=document.getElementById("tray");const bad=[];const n=t.querySelectorAll("button").length;t.querySelectorAll("button").forEach(b=>{b.scrollIntoView({block:"center"});const q=b.getBoundingClientRect();if(q.left<-1||q.right>innerWidth+1||q.top<-1||q.bottom>innerHeight+1||q.width<30)bad.push(b.textContent)});return n+"|"+bad.join(",")})()');
 ok(W+" px: engineer tray (4 tools + 1 more button), all reachable ("+r2+")",r2==="5|");
 if(W===360){await E('document.getElementById("dock").scrollLeft=9999;1');await shot("ed_full_360_eng.png")}
}
await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
await shot("ed_full_ar.png");
console.log(`done pass=${pass} fail=${fail}`);ch.kill();process.exit(fail?1:0);
})();
