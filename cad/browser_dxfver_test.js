const { spawn } = require("child_process"), fs = require("fs");
const DL="/tmp/dl_ver",PROF="/tmp/prof_ver_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21033","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21033/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.method==="Page.javascriptDialogOpening"){console.log("DIALOG",d.params.message.slice(0,90));ws.send(JSON.stringify({id:99999,method:"Page.handleJavaScriptDialog",params:{accept:false}}));return}if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const E=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.navigate",{url:URL});await sleep(1200);
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_coach_v1','1')");await send("Page.navigate",{url:URL});await sleep(1000);
 await E('setLang("en")');

 /* --- 1. one entry from the File tab, and it opens the version picker --- */
 await E("document.querySelector('#dock .dk[data-dk=\"file\"]').click();1");await sleep(250);
 ok("File ribbon has the Convert tile",(await E("!!document.querySelector('#tray .tb[data-id=\"convert\"]')"))===true);
 await E("APP.ACT.convert();1");await sleep(80);
 ok("converter screen offers DXF version conversion",(await E("!!document.getElementById('conv_ver')"))===true);
 await E("document.getElementById('conv_ver').click();1");await sleep(80);
 ok("version picker lists the five targets",(await E("['R12','2000','2004','2007','2010'].every(v=>!!document.getElementById('ver_t_'+v))"))===true);
 ok("picker says the original file is not touched",/is not modified/.test(await E("document.getElementById('ver_nt').textContent")));
 ok("picker says a batch is allowed",/More than one file can be picked/.test(await E("document.getElementById('ver_nt').textContent")));
 await shot("ver-1-pick.png");

 /* --- 2. a real 2000 drawing -> R12, through the UI path, and saved --- */
 const built = await E(`(function(){
   const d=new CAD.Doc();
   d.line([0,0],[10,0]); d.line([10,0],[10,6]); d.line([10,6],[0,6]); d.line([0,6],[0,0]);
   d.add({t:"CIRCLE",c:[5,3],r:1.5,layer:"0"});
   d.add({t:"ARC",c:[2,2],r:1,a0:0,a1:120,layer:"0"});
   d.add({t:"TEXT",p:[0,7],h:0.6,s:"\\u063a\\u0631\\u0641\\u0629 1",layer:"0"});
   d.add({t:"TEXT",p:[0,8],h:0.6,s:"VER TEST",layer:"0"});
   d.add({t:"PLINE",pts:[[1,1],[3,1],[3,2],[1,2]],closed:true,layer:"0"});
   d.add({t:"ELLIPSE",c:[6,1],m:[1,0],ratio:0.5,p0:0,p1:Math.PI*2,layer:"0"});
   d.add({t:"HATCH",pts:[[7,4],[9,4],[9,6],[7,6]],layer:"0"});
   d.line([0,0],[10,0]); d.dimAligned([0,0],[10,0],-1.5);
   window.__src2000 = CAD.toDXF(d,{allowLoss:true});
   return {n:d.ents.length, len:window.__src2000.length, ver:/AC1015/.test(window.__src2000)};
 })()`);
 ok("a 2000 drawing was built in the page ("+built.n+" entities, AC1015="+built.ver+")",built.ver===true);
 await E("window.__saved=[];window.__dl0=window.dl;window.dl=function(n,t,m,q){__saved.push({n:n,len:t.length,txt:t});return true}");
 const r1 = await E(`(async function(){
   const f=new File([new Blob([window.__src2000])],"plan.dxf");
   verRun([f],"R12");
   for(let i=0;i<80;i++){ if(document.getElementById('ver_row_0')) break; await new Promise(r=>setTimeout(r,100)); }
   const row=document.getElementById('ver_row_0');
   return {row:!!row, txt:row?row.textContent.slice(0,400):"", hd:document.getElementById('ver_hd').textContent,
           chk:!!document.getElementById('ver_chk_0'), saves:__saved.length};
 })()`);
 ok("report row appears for the converted file",r1.row===true);
 ok("report says source version 2000 and target R12 (RC179: label: value, not from/to)",/Source version: 2000/.test(r1.txt)&&/Target version: R12/.test(r1.txt));
 ok("report ran the pre-save check on the converted text",r1.chk===true);
 ok("nothing was saved before the user pressed save",r1.saves===0);
 ok("report lists the warnings the conversion produced, split into drawing changes and technical ones",/Changes that affect the drawing: \d+/.test(r1.txt)||/Technical changes in the file structure: \d+/.test(r1.txt));
 await shot("ver-2-report.png");
 await E("document.getElementById('ver_saveall').click();1");await sleep(150);
 const sv = await E("({n:__saved.length, name:__saved.length?__saved[0].n:'', ver:__saved.length?(/AC1009/.test(__saved[0].txt)?'AC1009':'other'):'', hasArabic:__saved.length?(/[^\\x00-\\x7f]/.test(__saved[0].txt)):null, sameAsSrc:__saved.length?(__saved[0].txt===__src2000):null})");
 ok("saved one file with the target version in its name (got '"+sv.name+"')",sv.n===1&&/^plan-r12\.dxf$/i.test(sv.name));
 ok("the saved file is a real R12 file (AC1009)",sv.ver==="AC1009");
 ok("R12 output is ASCII-only (Arabic escaped as \\U+)",sv.hasArabic===false);
 ok("the saved file is not the source text",sv.sameAsSrc===false);
 const back = await E(`(function(){const d=CAD.loadDXF(__saved[0].txt);return {n:d.ents.length, raw:d.raw.length, types:d.ents.map(e=>e.t).join(",")};})()`);
 ok("the app reopens the R12 output ("+back.n+" entities, "+back.raw+" raw)",back.n>0);
 ok("R12 output kept the circle, arc and texts",/CIRCLE/.test(back.types)&&/ARC/.test(back.types)&&/TEXT/.test(back.types));
 const rawT = await E("CAD.loadDXF(__saved[0].txt).raw.map(r=>r.type).join(',')");
 ok("R12 output kept the closed polyline as POLYLINE+VERTEX",/POLYLINE/.test(rawT)&&/VERTEX/.test(rawT));
 const orig = await E("({n:__src2000.length, same:/AC1015/.test(__src2000)})");
 ok("the original file text was not modified in memory",orig.same===true);
 fs.writeFileSync("/tmp/ver-out-R12.dxf", (await E("__saved[0].txt")));
 fs.writeFileSync("/tmp/ver-src-2000.dxf", await E("__src2000"));

 /* --- 3. already at the target: no duplicate copy --- */
 const r3 = await E(`(async function(){
   document.getElementById('ver_close2').click();
   const f=new File([new Blob([__saved[0].txt])],"already.dxf");
   __saved=[]; verRun([f],"R12");
   for(let i=0;i<60;i++){ if(document.getElementById('ver_row_0')) break; await new Promise(r=>setTimeout(r,100)); }
   const row=document.getElementById('ver_row_0');
   return {txt:row?row.textContent:'', saveBtn:!!document.getElementById('ver_save_0'), allBtn:document.getElementById('ver_saveall')?document.getElementById('ver_saveall').style.display:null};
 })()`);
 ok("a file already at the target is reported as not needing conversion",/Already R12/.test(r3.txt));
 ok("no save button on a file that needs no conversion",r3.saveBtn===false);
 ok("save-all is hidden when there is nothing to save",r3.allBtn==="none");

 /* --- 4. a broken file: clear message, no crash, no output --- */
 const r4 = await E(`(async function(){
   document.getElementById('ver_close2').click();
   const f=new File([new Blob(["0\\nSECTION\\n2\\nENTITIES\\n0\\nLINE\\n10\\n5\\n"])],"broken.dxf");
   __saved=[]; verRun([f],"R12");
   for(let i=0;i<60;i++){ if(document.getElementById('ver_row_0')) break; await new Promise(r=>setTimeout(r,100)); }
   const row=document.getElementById('ver_row_0');
   return {txt:row?row.textContent:'', saved:__saved.length};
 })()`);
 ok("broken file: the row says it failed and why",/Conversion failed/.test(r4.txt)&&/NOT_A_DXF/.test(r4.txt));
 ok("broken file: nothing was saved",r4.saved===0);

 /* --- 5. batch: two good + one broken, and a report file --- */
 const r5 = await E(`(async function(){
   document.getElementById('ver_close2').click();
   const f1=new File([new Blob([__src2000])],"a.dxf");
   const f2=new File([new Blob([__src2000])],"b.dxf");
   const f3=new File([new Blob(["nope"])],"c.dxf");
   __saved=[]; verRun([f1,f2,f3],"2010");
   for(let i=0;i<80;i++){ if(document.getElementById('ver_row_2')) break; await new Promise(r=>setTimeout(r,100)); }
   return {hd:document.getElementById('ver_hd').textContent+' | '+document.getElementById('ver_cnt').textContent, rows:document.querySelectorAll('[id^=ver_row_]').length,
           all:document.getElementById('ver_saveall').textContent};
 })()`);
 ok("batch: report header counts 3 files, 2 done, 1 failed",/Target version: 2010/.test(r5.hd)&&/Files: 3/.test(r5.hd)&&/Done: 2/.test(r5.hd)&&/Failed: 1/.test(r5.hd)&&/Conversion report/.test(r5.hd));
 ok("batch: one row per file",r5.rows===3);
 ok("batch: save-all says how many",/\(2\)/.test(r5.all));
 await shot("ver-3-batch.png");
 await E("document.getElementById('ver_saveall').click();1");await sleep(200);
 const r5b = await E("({n:__saved.length,names:__saved.map(x=>x.n),vers:__saved.map(x=>/AC1024/.test(x.txt)?'AC1024':'other')})");
 ok("batch: both good files saved with -2010 in the name",r5b.n===2&&r5b.names.every(n=>/-2010\.dxf$/i.test(n)));
 ok("batch: both are AC1024 files",r5b.vers.every(v=>v==="AC1024"));
 await E("document.getElementById('ver_saverep').click();1");await sleep(150);
 const r5c = await E("({n:__saved.length,names:__saved.map(x=>x.n),rep:__saved.length?__saved[__saved.length-1].txt.slice(0,120):''})");
 ok("the batch report is saved as a text file",r5c.n===4&&r5c.names.includes("conversion-report.txt"));
 const repTxt = await E("(__saved.find(x=>x.n==='conversion-report.txt')||{}).txt||''");
 ok("the saved report is the Arabic per-file report",/تقرير تحويل دفعة/.test(repTxt)&&/a\.dxf/.test(repTxt));
 const repCsv = await E("(__saved.find(x=>x.n==='conversion-report.csv')||{}).txt||''");
 ok("the saved CSV has a header and one row per file",/^file,from,to,result/.test(repCsv)&&repCsv.split("\n").length===4);

 /* --- 6. every new label comes from the dictionary in all three languages --- */
 await E("document.getElementById('ver_close2').click();window.dl=__dl0");
 const keys = await E("['verConv','verPick','verNote','verBatch','verNoFiles','verNoLib','verReport','verHead','verFromTo','verGrpDraw','verGrpTech','verCheckOk','verCheckBad','verSaveOne','verSaveAll','verSaveRep','verSavedN','verSkipped','verAlready','verFailed','verRepSaved','verSkipN'].filter(k=>['ar','en','fr'].some(l=>I18N[l][k]==null))");
 ok("all 21 new keys exist in ar, en and fr (missing: "+JSON.stringify(keys)+")",keys.length===0);
 for(const lg of ["ar","fr"]){
   await E('setLang("'+lg+'")');
   await E("APP.ACT.convert();document.getElementById('conv_ver').click();1");await sleep(80);
   const txt = await E("document.getElementById('ver_hd').textContent+'|'+document.getElementById('ver_nt').textContent+'|'+document.getElementById('ver_t_R12').textContent");
   const leak = lg==="ar" ? /[\u0041-\u007a]{4,}/.test(txt.replace(/DXF|R12/g,"")) : /[\u0600-\u06FF]/.test(txt);
   ok(lg+": the picker text is in the right language",!leak);
   await shot("ver-4-pick-"+lg+".png");
   await E("document.getElementById('ver_close').click();1");
 }
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
