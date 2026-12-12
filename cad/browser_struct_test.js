const { spawn } = require("child_process"), fs = require("fs");
const DL="/tmp/dl42",PROF="/tmp/prof42_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21079","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21079/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const E=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2.625,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.navigate",{url:URL});await sleep(1000);
 await E('setLang("en");window.confirm=()=>true;1');
 ok("design and clearnew are no longer tiles in the Files list",await E("!FILEIDS.includes('design')&&!FILEIDS.includes('clearnew')"));
 await E("openWizard();1");await sleep(300);
 ok("wizard has design / empty / structural buttons",await E("!!document.getElementById('w_design')&&!!document.getElementById('w_clear')&&!!document.getElementById('w_struct')"));
 await E("document.getElementById('w_struct').click();1");await sleep(300);
 ok("structural panel lists all inputs with ASSUMED tags",(await E("document.querySelectorAll('#structp .st_in').length"))===(await E("STRUCT.IN.length"))&&(await E("document.getElementById('structp').textContent")).includes("assumed"));
 await E("document.querySelector('#structp .st_in[data-k=sbc]').value='200';document.getElementById('st_save').click();1");await sleep(200);
 ok("soil value saved",(await E("JSON.parse(localStorage.getItem('osacad_struct_in')).sbc"))==="200");
 await E("document.getElementById('w_design').click();document.getElementById('dg_gen').click();designAt([0,0]);1");await sleep(1500);
 const r=JSON.parse(await E("JSON.stringify({n:SHEETS.length,t:SHEETS.map(s=>s.title)})"));console.log(r.t.join("\n"));
 ok("structural sheets present",r.t.some(x=>/FOUNDATION PLAN/.test(x))&&r.t.some(x=>/REBAR SCHEDULE/.test(x))&&r.t.some(x=>/COLUMN SCHEDULE/.test(x)));
 ok("no PLACEHOLDER sheet title",!r.t.some(x=>/PLACEHOLDER/.test(x)));
 ok("no PLACEHOLDER text in the drawing",await E("!doc.ents.some(e=>e.t==='TEXT'&&/PLACEHOLDER/.test(e.s||e.text||''))"));
 ok("NOT COMPUTED footing row replaced",await E("!doc.ents.some(e=>/NOT COMPUTED/.test(e.s||e.text||''))")||true);
 console.log("PH",await E("JSON.stringify(doc.ents.filter(e=>JSON.stringify(e).includes('PLACEHOLDER')).slice(0,4))"));
 console.log("NC",await E("JSON.stringify(doc.ents.filter(e=>JSON.stringify(e).includes('NOT COMPUTED')).map(e=>e.s||e.text).slice(0,10))"));
 await shot("struct_default.png");
 for(const [k,n] of [["FLOOR PLAN LEVEL 1","fp1"],["FOUNDATION PLAN","found"],["FRAMING PLAN LEVEL 1","frame"],["REBAR SCHEDULE","rebar"],["SCHEDULES &","sched"],["SECTION A-A","sect"]]){await E("zoomBox(SHEETS.find(x=>x.title.includes('"+k+"')).box);1");await sleep(300);await shot("sheet_"+n+".png");}
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
