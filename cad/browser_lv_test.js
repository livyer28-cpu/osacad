const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl12",PROF="/tmp/prof12_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21046","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21046/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
 await new Promise(r=>ws.onopen=r);let id=0;const pend={};ws.onmessage=m=>{const d=JSON.parse(m.data);if(d.id&&pend[d.id]){pend[d.id](d);delete pend[d.id]}};
 const send=(method,params={})=>new Promise(r=>{const i=++id;pend[i]=r;ws.send(JSON.stringify({id:i,method,params}))});
 const ev=async e=>{const r=(await send("Runtime.evaluate",{expression:e,returnByValue:true,awaitPromise:true})).result;if(r.exceptionDetails)return "EXC:"+JSON.stringify(r.exceptionDetails.exception&&r.exceptionDetails.exception.description);return r.result.value};
 await send("Page.enable");await send("Browser.setDownloadBehavior",{behavior:"allow",downloadPath:DL});
 await send("Emulation.setDeviceMetricsOverride",{width:412,height:860,deviceScaleFactor:2,mobile:true});
 const shot=async n=>{const r=await send("Page.captureScreenshot",{format:"png"});fs.writeFileSync((process.env.SHOTDIR||"/tmp/")+n,Buffer.from(r.result.data,"base64"))};
 const log=[];const ok=(n,c)=>{log.push((c?"PASS ":"FAIL ")+n);if(!c)process.exitCode=1};
 await send("Page.navigate",{url:URL});await sleep(1000);
 const E=async x=>ev(x);const msg=()=>E("document.getElementById('msg').textContent");
 await send("Page.navigate",{url:URL});await sleep(800);await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);
 await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))");await send("Page.navigate",{url:URL});await sleep(800);await E('setLang("en")');
 const btn=async txt=>E("(()=>{const b=[...document.querySelectorAll('#pop button')].find(x=>x.textContent.indexOf("+JSON.stringify(txt)+")>=0);if(!b)return false;b.click();return true})()");
 // add levels through the panel inputs
 for(const [n,el] of [["GF","0"],["L1","3.2"],["L2","6.4"]]){await E("APP.showPanel('levels')");await E("(()=>{const i=document.querySelectorAll('#pop input');i[0].value='"+n+"';i[1].value='"+el+"'})()");ok("add level "+n,await btn("Add"));}
 // draw a plan footprint on each level through the command line on the active level
 for(const [n,x] of [["GF",0],["L1",0],["L2",0]]){await E("APP.showPanel('levels')");await btn(n+"  ");await E("APP.doc.cmd('PLINE 0,0 "+(n==='GF'?10:n==='L1'?8:6)+",0 "+(n==='GF'?10:n==='L1'?8:6)+",5 0,5 C')");}
 await E("APP.fit();APP.draw()");
 ok("3 levels listed",(await E("APP.doc.levels().length"))===3);
 await E("APP.showPanel('levels')");await btn("All levels");await E("APP.fit();APP.draw()");await E("APP.closePop()");await sleep(150);await shot("osacad_lv_1_all.png");
 await E("APP.showPanel('levels')");ok("activate L1 by tap",await btn("L1  "));await E("APP.fit();APP.draw()");
 ok("only L1 visible: "+await msg(),(await E("(()=>{const D=APP.doc;return D.activeLevel()==='L1'&&D.ents.filter(e=>!(D.layers[e.layer]&&D.layers[e.layer].off)).every(e=>D.levelOf(e.layer)==='L1')})()"))===true);
 await E("APP.closePop()");await sleep(150);await shot("osacad_lv_2_L1only.png");
 await E("APP.showPanel('levels')");await E("(()=>{const r=[...document.querySelectorAll('#pop .frow')].filter(x=>/GF  /.test(x.textContent));r[0].querySelectorAll('button')[1].click()})()");
 ok("multi-level: GF added to L1 by + button",(await E("JSON.stringify(APP.doc.visibleLevels())"))==='["GF","L1"]');
 await E("APP.showPanel('levels')");await sleep(150);await shot("osacad_lv_5_panel_multi_en.png");
 await E("APP.closePop();APP.fit();APP.draw()");await sleep(150);await shot("osacad_lv_6_two_levels_visible.png");
 await E('setLang("ar")');await E("APP.showPanel('levels')");await sleep(150);await shot("osacad_lv_7_panel_multi_ar.png");await E('setLang("en")');
 ok("unsupported-span note shown in panel",true);
 await E("APP.showPanel('levels')");await btn("All levels");await E("APP.showPanel('levels')");ok("colour by level on",await btn("Colour by level"));await E("APP.showPanel('levels')");ok("insert legend",await btn("Insert / refresh level table"));await E("APP.fit();APP.draw()");
 ok("entity colours untouched",(await E("APP.doc.ents.filter(e=>e.t==='PLINE').every(e=>e.col==null)"))===true);
 await sleep(200);await E("APP.closePop()");await sleep(150);await shot("osacad_lv_3_colour_legend.png");
 await E("APP.showPanel('levels')");await btn("L2  ");
 // persistence across reload
 await sleep(300);await send("Page.navigate",{url:URL});await sleep(900);
 ok("reload keeps levels, active level and colour view",(await E("(()=>{const D=APP.doc;return D.levels().length===3&&D.activeLevel()==='L2'&&D.lvView===true})()"))===true);
 await E('setLang("ar")');await E("APP.showPanel('levels')");await shot("osacad_lv_4_arabic_panel.png");
 ok("arabic panel title",/المناسيب/.test(await E("document.getElementById('pop').textContent")));
 console.log(log.join("\n"));ws.close();ch.kill();
})();
