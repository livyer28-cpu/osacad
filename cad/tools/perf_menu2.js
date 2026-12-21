
const { spawn } = require("child_process"), fs=require("fs");
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const pre = [
 "localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_wiz','{\"done\":true}');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach','0');",
 "window.__lt=[];try{new PerformanceObserver(function(l){l.getEntries().forEach(function(e){window.__lt.push(Math.round(e.duration));});}).observe({entryTypes:['longtask']});}catch(e){}",
 "window.__frames=[];(function tick(t){window.__frames.push(t);requestAnimationFrame(tick);})(performance.now());",
 "window.AndroidBridge={deviceId:function(){return 'AD9NZQHT4B7G';},licRead:function(){return '';},licWrite:function(){},openLink:function(){},openBot:function(){},openTraining:function(){},selfTest:function(){return 'ok';},versionName:function(){return 'x';},edition:function(){return 'full';},listSaved:function(){return 'OK[]';},takeIncoming:function(){return '';},voiceInfo:function(){return '';},saveFile:function(){return 'OK';},licenceFetch:function(){},splashSoundMs:function(){return 0;}};"
].join("\n");
async function measure(PAGE, label){
 const PROF="/tmp/evpm_"+Math.random().toString(36).slice(2); fs.rmSync(PROF,{recursive:true,force:true});
 const PORT=31000+(global.__pc=(global.__pc||0)+1);
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--window-size=412,915","--remote-debugging-port="+PORT,"--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<80;i++){try{const t=await (await fetch("http://127.0.0.1:"+PORT+"/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break;}catch(e){await sleep(200);}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};
 ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d.result);delete pend[d.id];}};
 const send=(m,p={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method:m,params:p}));});
 const E=async e=>{const r=await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true});if(r.exceptionDetails)return {__err:(r.exceptionDetails.exception&&r.exceptionDetails.exception.description)||"err"};return r.result&&r.result.value;};
 await send("Page.enable");await send("Runtime.enable");
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:915,deviceScaleFactor:2,mobile:true});
 await send("Page.addScriptToEvaluateOnNewDocument",{source:pre});
 await send("Page.navigate",{url:"file://"+PAGE+"?v="+Date.now()});
 for(let i=0;i<120;i++){ const ok=await E("typeof openSettings==='function' && !!document.body"); if(ok) break; await sleep(100); }
 await sleep(800);
 // count joyPanelSync calls without changing what it does
 await E("(function(){window.__js=0; if(typeof joyPanelSync==='function'){ var o=joyPanelSync; window.__jt=0; window.joyPanelSync=function(){window.__js++;var a=performance.now();var r=o.apply(null,arguments);window.__jt+=performance.now()-a;return r;}; } return typeof joyPanelSync;})()");
 await E("window.__lt.length=0;window.__frames.length=0;1");
 const res = await E(`(async function(){
   var t0=performance.now();
   for(var i=0;i<40;i++){ openSettings(); await new Promise(function(r){requestAnimationFrame(r);}); var e=document.getElementById('setp'); if(e) e.remove(); await new Promise(function(r){requestAnimationFrame(r);}); }
   var total=Math.round(performance.now()-t0);
   return {cyclesMs: total, perCycle: Math.round(total/40), joyCalls: window.__js, joyMs: Math.round((window.__jt||0)*10)/10};
 })()`);
 const stats = await E("(function(){var f=window.__frames.slice();var d=[];for(var i=1;i<f.length;i++)d.push(Math.round(f[i]-f[i-1]));d.sort(function(a,b){return a-b;});var lt=window.__lt.slice();return {ltCount:lt.length, ltMax: lt.length?Math.max.apply(null,lt):0, ltSum: lt.reduce(function(a,b){return a+b;},0), frames:d.length, p50:d.length?d[Math.floor(d.length*0.5)]:null, p95:d.length?d[Math.floor(d.length*0.95)]:null, worst:d.length?d[d.length-1]:null};})()");
 ws.close();try{ch.kill("SIGKILL")}catch(e){}
 return Object.assign({label:label}, res||{}, stats);
}
(async()=>{
 const pages=[["/tmp/perf305.html","0.31.305"],["/tmp/perf306.html","0.31.306"],["/tmp/perf307.html","0.31.307"],["/tmp/perf308.html","0.31.308"]];
 const runs=[];
 for(let r=0;r<3;r++){ runs.push(...await Promise.all(pages.map(p=>measure(p[0],p[1])))); }
 const med=a=>{const b=a.slice().sort((x,y)=>x-y);return b[Math.floor(b.length/2)];};
 const by={}; for(const r of runs){(by[r.label]=by[r.label]||[]).push(r);}
 console.log("label     cyclesMs perCycle joyCalls joyMs ltCount ltSum p95 worst");
 for(const p of pages){const a=by[p[1]];
  console.log([p[1].padEnd(9), String(med(a.map(x=>x.cyclesMs))).padStart(8), String(med(a.map(x=>x.perCycle))).padStart(8), String(med(a.map(x=>x.joyCalls))).padStart(8), String(med(a.map(x=>x.joyMs))).padStart(5), String(med(a.map(x=>x.ltCount))).padStart(7), String(med(a.map(x=>x.ltSum))).padStart(5), String(med(a.map(x=>x.ltMax))).padStart(5), String(med(a.map(x=>x.p95))).padStart(3), String(med(a.map(x=>x.worst))).padStart(5)].join(" "));}
 for(const p of pages){const a=by[p[1]]; const cs=a.map(x=>x.cyclesMs).sort((x,y)=>x-y); console.log("   "+p[1]+" cyclesMs min/med/max: "+cs[0]+" / "+cs[Math.floor(cs.length/2)]+" / "+cs[cs.length-1]);}
 console.log(JSON.stringify(runs));
})();
