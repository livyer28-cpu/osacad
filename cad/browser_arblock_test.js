const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const PORT=21001+(process.pid%20000),DL="/tmp/dl_ab"+PORT,PROF="/tmp/prof_ab_"+process.pid+PORT; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port="+PORT+"","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:"+PORT+"/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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




 await E('setLang("ar")');await sleep(100);
 const run=async c=>{await E("(()=>{const i=document.getElementById('cmd');i.value="+JSON.stringify(c)+";document.getElementById('run').click()})()");await sleep(150);return msg()};
 const LN="\u0643\u0647\u0631\u0628\u0627\u0621",BN="\u0628\u0627\u0628_\u062e\u0634\u0628";
 await E("APP.doc.layers['"+LN+"']={color:3};APP.doc.cur='"+LN+"';1");
 await run("LINE 0,0 4,0");await run("LINE 4,0 4,6");await run("LINE 4,6 0,6");await run("LINE 0,6 0,0");
 const ids=await E("APP.doc.ents.map(e=>e.id).join(',')");
 const mb=await run("BLOCK "+BN+" 0,0 "+ids);
 ok("BLOCK with an Arabic name typed in the command bar works: "+mb,(await E("!!APP.doc.blocks['"+BN+"']")));
 
 await run("INSERT "+BN+" 2,2 1 0");await run("INSERT "+BN+" 8,2 1 30");await run("INSERT "+BN+" 14,2 2 0");
 const n=await E("APP.doc.ents.filter(e=>e.t==='INSERT'&&e.name==='"+BN+"').length");ok("the block was replaced by one INSERT at its base and three more were inserted: "+n,n===4);
 await E("window.__c=0;window.confirm=m=>{window.__c++;return true};1");
 await E("window.saveDXF(false);1");await sleep(800);
 ok("saved with no warning dialog: confirm calls "+(await E("window.__c")),(await E("window.__c"))===0);
 const files=fs.readdirSync(DL).filter(f=>/\.dxf$/.test(f));const txt=fs.readFileSync(DL+"/"+files[0],"utf8");
 ok("file is pure ASCII and holds the escaped block and layer names",!/[^\x00-\x7f]/.test(txt)&&/\\U\+0628\\U\+0627\\U\+0628/.test(txt)&&/\\U\+0643\\U\+0647/.test(txt));
 await send("Page.navigate",{url:URL});await sleep(900);await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_lang','ar')");await send("Page.navigate",{url:URL});await sleep(900);await E('setLang("ar")');
 await E("window.confirm=()=>true;(()=>{const f=new File(["+JSON.stringify(txt)+"],'back.dxf');document.getElementById('file').onchange({target:{files:[f],value:''}})})()");await sleep(600);
 await E("document.getElementById('wiz')&&document.getElementById('wiz').remove();1");
 const back=JSON.parse(await E("JSON.stringify({blocks:Object.keys(APP.doc.blocks),layers:Object.keys(APP.doc.layers),ins:APP.doc.ents.filter(e=>e.t==='INSERT').map(e=>[e.name,e.layer,e.p,e.rot||0,e.s||1]),loss:APP.doc.loss.length,raw:APP.doc.raw.length})"));
 ok("fresh app reopens it: block, layer and 4 inserts exact, no loss, nothing kept raw: "+JSON.stringify(back),back.blocks.includes(BN)&&back.layers.includes(LN)&&back.ins.length===4&&back.ins.every(x=>x[0]===BN&&x[1]===LN)&&back.loss===0&&back.raw===0);
 ok("insert positions, rotation and scale kept",JSON.stringify(back.ins.map(x=>[x[2],x[3],x[4]]))===JSON.stringify([[[0,0],0,1],[[2,2],0,1],[[8,2],30,1],[[14,2],0,2]]));
 await E("APP.fit();1");await sleep(150);await shot("osacad_0.28.0_arabic_block_reopened_ar.png");
 await E("APP.showPanel('layers');1");await sleep(200);await shot("osacad_0.28.0_arabic_layer_panel_ar.png");
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
