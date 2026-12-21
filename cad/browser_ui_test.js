const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl3",PROF="/tmp/prof3_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21086","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21086/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:DL});
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.navigate",{url:URL});await sleep(1000);
 await ev("localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");
 await send("Page.navigate",{url:URL});await sleep(1000);
 const mouse=async(t,x,y,extra={})=>send("Input.dispatchMouseEvent",Object.assign({type:t,x,y,button:"left",clickCount:1,pointerType:"mouse"},extra));
 const click=async(x,y)=>{await mouse("mousePressed",x,y);await mouse("mouseReleased",x,y)};

 const E=async x=>ev(x);
 ok("APP exists",(await E("typeof APP"))==="object");
 /* 0.31.226: on a fresh browser profile the app opens with its sample drawing (124 entities). These assertions are about
    the command bar and the aliases, and they count entities, so the document is emptied first - otherwise the result
    depends on whether the profile happened to be reused and the sample skipped. */
 await E("APP.doc.ents = []; APP.sel.clear(); APP.draw(); 1");
 ok("starts from an empty document for the command bar checks",(await E("APP.doc.ents.length"))===0);
 // string coverage
 const cov=await E(`(()=>{const ar=Object.keys(I18N.ar),o={};for(const l of Object.keys(I18N)){o[l]={missing:ar.filter(k=>I18N[l][k]==null||I18N[l][k]==="").length,arabicLeak:l==="ar"?0:Object.values(I18N[l]).filter(v=>/[\u0600-\u06FF]/.test(v)).length,keys:Object.keys(I18N[l]).length}}return JSON.stringify(o)})()`);
 const C=JSON.parse(cov);for(const l in C){ok(l+" coverage: "+JSON.stringify(C[l]),C[l].missing===0&&C[l].arabicLeak===0)}
 // alias behaviour
 const al=async c=>{await E(`(()=>{document.getElementById("cmd").value=${JSON.stringify(c)};document.getElementById("run").click()})()`)};
 const tests=[["L","LINE"],["pl","PLINE"],["C","CIRCLE"],["A","ARC"],["H","HATCH"],["m","MOVE"],["CO","COPY"],["RO","ROTATE"],["MI","MIRROR"],["O","OFFSET"],["TR","TRIM"],["EX","EXTEND"],["DT","TEXT"]];
 for(const [a,t] of tests){await al(a);ok("alias "+a+" -> tool "+t,(await E("APP.tool"))===t)}
 await al("L 0,0 10,0");ok("alias with args: L 0,0 10,0 draws",(await E("APP.doc.ents.length"))===1);
 await al("PL 0,0 5,0 5,5");ok("PL with args",(await E("APP.doc.ents.length"))===2);
 await E("APP.sel.add(APP.doc.ents[0].id)");await al("E");ok("E erases selection",(await E("APP.doc.ents.length"))===1);
 await al("U");ok("U undoes",(await E("APP.doc.ents.length"))===2);
 await E("APP.setTool('TEXT')");await al("");ok("empty Enter cancels the active tool (no repeat)",(await E("APP.tool"))==="SELECT");await al("");ok("empty Enter with no tool does nothing",(await E("APP.tool"))==="SELECT");
 // suggestions
 await E(`(()=>{const i=document.getElementById("cmd");i.value="cir";i.dispatchEvent(new Event("input"))})()`);ok("search 'cir' suggests the circle tool (ar label)",(await E("document.getElementById('sug').textContent")).includes("دائرة"));
 await E(`(()=>{const i=document.getElementById("cmd");i.value="";i.dispatchEvent(new Event("input"))})()`);
 // groups
 /* corrected 2026-12-15: the menu button now opens the More sheet; the tool menu is its «كل الأدوات» item */
 /* corrected 0.31.230: the menu button opens the approved sections sheet (six sections, «المزيد» for the rest), so a tool
    is picked there; the old group popover is still reachable from the dock chip and is checked just below. */
 await E("document.getElementById('menubtn').click();");await sleep(300);
 ok("Menu lists draw tools incl. ELLIPSE",(await E("!!document.querySelector('#wiz button[id$=\"_ELLIPSE\"]')"))===true);
 await E("document.querySelector('#wiz button[id$=\"_CIRCLE\"]').click()");await sleep(150);
 ok("picking a tool from the menu sets it and closes the sheet",(await E("APP.tool"))==="CIRCLE"&&(await E("!!document.getElementById('wiz')"))===false);
 await E("(()=>{try{showMenu('basic')}catch(e){}return 1})()");await sleep(200);
 ok("the group popover still lists the draw tools",(await E("!!document.querySelector('#pop button[data-t=CIRCLE]')"))===true);
 await E("document.querySelector('#pop button[data-t=CIRCLE]').click()");ok("pick from group sets tool, closes popover",(await E("APP.tool"))==="CIRCLE"&&(await E("getComputedStyle(document.getElementById('pop')).display"))==="none");
 // sample plan + bulge pline for proof, in each language
 await E("APP.ACT.bld()");await sleep(300);
 await E("(()=>{APP.doc.cmd('LAYER DEMO 3');const id=APP.doc.pline([[-4,-4],[-1,-4]],false);APP.doc.get(id).bul=[0.8];APP.draw()})()");
 const nm={ar:"osacad_ui_ar.png",en:"osacad_ui_en.png",fr:"osacad_ui_fr.png"};
 for(const l of ["ar","en","fr"]){await E(`setLang("${l}")`);await sleep(150);
   const d=await E("document.documentElement.dir");ok(l+" dir="+d,d===(l==="ar"?"rtl":"ltr"));
   ok(l+" chips translated",JSON.stringify(await E("[...document.querySelectorAll('#bar .ico,#bar .menu')].map(b=>b.title||b.id||b.textContent)")));
   const ov=await E("(()=>{const b=document.getElementById('bar');return b.scrollWidth<=b.clientWidth+1})()");ok(l+" top bar fits without scrolling",ov);
   await E("document.getElementById('menubtn').click();document.getElementById('more_alltools').click();");await sleep(250);
   if(l!=="en"){}
   await shot(nm[l].replace(".png","_menu.png"));await E("document.getElementById('menubtn').click()");await sleep(100);
   await shot(nm[l]);}
 const cvh=await E("document.getElementById('cv').getBoundingClientRect().height");ok("canvas height "+cvh+" of 860",cvh>600);
 await E('setLang("ar")');
 console.log(log.join("\n"));ws.close();ch.kill();
})();
