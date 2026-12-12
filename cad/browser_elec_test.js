const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl_el",PROF="/tmp/prof_el_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21021","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21021/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:DL});
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 const E=async x=>ev(x);
 const nav=async()=>{await send("Page.navigate",{url:URL});await sleep(900)};
 const setv=async(id,v)=>E(`(()=>{const i=document.getElementById(${JSON.stringify(id)});i.value=${JSON.stringify(v)};i.dispatchEvent(new Event("input"));return 1})()`);
 const click=async(sel,txt)=>E(`(()=>{const b=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>${JSON.stringify(txt)}===""||x.textContent.includes(${JSON.stringify(txt)}));if(!b)return 0;b.click();return 1})()`);
 const out=()=>E("document.getElementById('tout')?document.getElementById('tout').textContent:''");
 await nav();await E("localStorage.clear()");await nav();await E('setLang("en")');await sleep(700);
 await E("uiAct('profile');1");await sleep(100);ok("electrician role is offered",(await E("!!document.getElementById('role_electrician')"))===true);
 await E("document.getElementById('role_electrician').click()");await sleep(200);
 ok("electrician menu opens (no more 'not built yet')",(await E("!!document.getElementById('t_elec')"))===true);
 // drawing: 2 lines on layer ELEC (3 m and 4 m in metres), one open polyline 5 m (3+4 right angle), one circle (skipped), one line on another layer
 await E("doc.layers.ELEC={color:3};doc.add({t:'LINE',a:[0,0],b:[3,0],layer:'ELEC'});doc.add({t:'LINE',a:[0,1],b:[0,5],layer:'ELEC'});doc.add({t:'PLINE',pts:[[1,1],[4,1],[4,5]],closed:false,layer:'ELEC'});doc.add({t:'CIRCLE',c:[9,9],r:1,layer:'ELEC'});doc.add({t:'LINE',a:[0,0],b:[100,0],layer:'0'});doc.blocks=Object.assign({},doc.blocks,{SOCK:{base:[0,0],ents:[{t:'CIRCLE',c:[0,0],r:0.1,layer:'ELEC'}]},LAMP:{base:[0,0],ents:[{t:'CIRCLE',c:[0,0],r:0.2,layer:'ELEC'}]}});[[1,2,'SOCK'],[2,2,'SOCK'],[3,2,'SOCK'],[4,2,'LAMP'],[5,2,'LAMP']].forEach(q=>doc.add({t:'INSERT',name:q[2],p:[q[0],q[1]],s:1,rot:0,layer:'ELEC'}));doc.add({t:'INSERT',name:'SOCK',p:[7,7],s:1,rot:0,layer:'0'});draw();1");
 console.log("DRAW:"+await E("(()=>{doc.layers.ELEC={color:3};return doc.ents.length})()"));console.log("CLICK:"+await click("#wiz button","Electrician: cable"));await sleep(100);console.log("TT:"+await E("tt(\"e_cable\")+\"|\"+tt(\"bwall\")+\"|\"+LANG")+"WIZ:"+(await E("document.getElementById('wiz').innerText")).slice(0,200));
 // blocked when nothing typed
 await click("#wiz button","Calculate");let o=await out();ok("empty inputs: BLOCKED and the missing inputs are named, no numbers",/BLOCKED/.test(o)&&/MISSING/.test(o)&&!/Total length/.test(o));
 const F={mark:"E1",layer:"ELEC",unit:"m",drop:"0.5",waste:"10",items:"Socket,4\nSwitch,2\nSocket,1"};for(const k in F)await setv("f_elec_"+k,F[k]);
 await click("#wiz button","Calculate");o=await out();
 // runs: 3 + 4 + 7 = 14 m, 3 runs, drops 1.5, net 15.5, waste 1.55, total 17.05
 ok("hand calc: 3 runs, drawn 14 m, drops 1.5, total 17.05 m: "+o.replace(/\s+/g," ").slice(0,300),/Runs measured\s+3/.test(o)&&/Drawn length\s+14 m/.test(o)&&/Extra length for drops\s+1\.5 m/.test(o)&&/Total length\s+17\.05 m/.test(o));
 ok("items merged: Socket 5, Switch 2",/Socket\s+5/.test(o)&&/Switch\s+2/.test(o));
 ok("blocks drawn on the layer are counted by name: SOCK 3, LAMP 2 (the SOCK on another layer is not counted), not listed as skipped",/Block symbols drawn on the layer[^\n]*\s+LAMP\s+2/.test(o)&&/SOCK\s+3/.test(o)&&!/INSERT x/.test(o));
 ok("circle on the layer is reported as skipped, not silently ignored",/CIRCLE x1/.test(o));
 ok("the limits note is shown (no load, voltage drop or code compliance)",/not computed/.test(o));
 await setv("f_elec_unit","cm");await click("#wiz button","Calculate");o=await out();ok("unit cm: 14 cm drawn, not the same as m",/Drawn length\s+0\.14 m/.test(o));
 await setv("f_elec_unit","ft");await click("#wiz button","Calculate");o=await out();ok("unknown unit is BLOCKED",/BLOCKED/.test(o)&&!/Total length/.test(o));
 await setv("f_elec_unit","m");await setv("f_elec_waste","");await click("#wiz button","Calculate");o=await out();ok("waste not typed is BLOCKED (no default assumed)",/BLOCKED/.test(o)&&/MISSING/.test(o));
 await setv("f_elec_waste","10");await setv("f_elec_layer","NOPE");await click("#wiz button","Calculate");o=await out();ok("unknown layer is BLOCKED",/BLOCKED/.test(o));
 await setv("f_elec_layer","ELEC");
 for(const lang of ["ar","fr"]){await E("setLang('"+lang+"');1");await E("uiAct('profile');1");await E("document.getElementById('role_electrician').click()");await sleep(150);await click("#wiz button",lang==="ar"?"كهربائي: حصر":"Électricien");await sleep(100);
  await click("#wiz button",lang==="ar"?"احسب":"Calculer");o=await out();
  ok(lang+": result translated, 17.05 shown, no English labels: "+o.replace(/\s+/g," ").slice(0,200),/17\.05/.test(o)&&!/Total length|Drawn length|Runs measured|Quantities only/.test(o));
  ok(lang+": block symbols counted and labelled in the language (SOCK 3, LAMP 2, no English label)",(lang==="ar"?/رموز البلوكات/:/Symboles de blocs/).test(o)&&/SOCK\s+3/.test(o)&&/LAMP\s+2/.test(o)&&!/Block symbols/.test(o));
  ok(lang+": fittings textarea forced LTR and left aligned",(await E("(()=>{const e=document.getElementById('f_elec_items');return e.dir==='ltr'&&e.style.textAlign==='left'})()"))===true);
  if(lang==="ar"){await E("(()=>{const w=document.getElementById('wiz');w.scrollTop=w.scrollHeight;return 1})()");await sleep(150);await shot("osacad_elec_ar_blocks_scrolled.png");}
  if(lang==="ar")await shot("osacad_elec_ar.png");}
 await send("Browser.close").catch(()=>{});
 console.log(log.join("\n"));console.log("OUT:"+(await out()).slice(0,300));ch.kill();process.exit(process.exitCode||0);
})();
