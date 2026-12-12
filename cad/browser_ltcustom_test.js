const { spawn } = require("child_process"), fs = require("fs"), assert = require("assert");
const DL="/tmp/dl37",PROF="/tmp/prof37_"+process.pid; fs.rmSync(DL,{recursive:true,force:true}); fs.rmSync(PROF,{recursive:true,force:true}); fs.mkdirSync(DL,{recursive:true});
const URL="file://"+__dirname+"/cad.html",sleep=ms=>new Promise(r=>setTimeout(r,ms));
(async()=>{
 const ch=spawn("google-chrome",["--headless=new","--no-sandbox","--disable-gpu","--remote-debugging-port=21045","--user-data-dir="+PROF,"about:blank"],{stdio:"ignore"});
 let ws;for(let i=0;i<40;i++){try{const t=await(await fetch("http://127.0.0.1:21045/json")).json();ws=new WebSocket(t.find(x=>x.type==="page").webSocketDebuggerUrl);break}catch(e){await sleep(250)}}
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
 const dxf=T([[0,"SECTION"],[2,"TABLES"],[0,"TABLE"],[2,"LTYPE"],[70,2],[0,"LTYPE"],[2,"CONTINUOUS"],[70,0],[3,"Solid"],[72,65],[73,0],[40,0],[0,"LTYPE"],[2,"MYLT"],[70,0],[3,"my dash"],[72,65],[73,2],[40,3],[49,2],[74,0],[49,-1],[74,0],[0,"ENDTAB"],[0,"TABLE"],[2,"LAYER"],[70,2],[0,"LAYER"],[2,"0"],[70,0],[62,7],[6,"CONTINUOUS"],[0,"LAYER"],[2,"WALLS"],[70,0],[62,1],[6,"MYLT"],[0,"ENDTAB"],[0,"ENDSEC"],[0,"SECTION"],[2,"ENTITIES"],[0,"LINE"],[8,"WALLS"],[10,0],[20,0],[11,18],[21,0],[0,"LINE"],[8,"0"],[10,0],[20,2],[11,18],[21,2],[0,"ENDSEC"],[0,"EOF"]]);
 await E("window.confirm=()=>true;1");
 await E("(()=>{const f=new File(["+JSON.stringify(dxf)+"],'c.dxf');document.getElementById('file').onchange({target:{files:[f],value:''}})})()");await sleep(400);
 const view=async()=>E("APP.view().s=20;APP.view().ox=20;APP.view().oy=300;APP.draw();1");
 await view();
 const probe=async(wy)=>JSON.parse(await E("JSON.stringify((()=>{const d=devicePixelRatio,y=Math.round((300-"+wy+"*20)*d),x0=Math.round(30*d),x1=Math.round(370*d),img=cv.getContext('2d').getImageData(0,0,cv.width,cv.height);const lit=(x,yy)=>img.data[(yy*cv.width+x)*4+3]>60;let runs=0,prev=false,on=0;for(let x=x0;x<x1;x++){const l=lit(x,y)||lit(x,y-1)||lit(x,y+1)||lit(x,y-2)||lit(x,y+2);if(l&&!prev)runs++;prev=l;if(l)on++}let th=0;const xm=Math.round(40*d);for(let yy=y-12;yy<=y+12;yy++){let any=false;for(let x=x0;x<x1;x++){if(lit(x,yy)){any=true;break}}if(any)th++}return {runs,on,total:x1-x0}})())"));
 const P=async()=>{const a=await probe(0),b=await probe(2);return [a,b]};
 let [a,b]=await P();
 ok("custom MYLT layer is drawn dashed: "+JSON.stringify(a),a.runs>=5&&a.on<a.total*0.8);
 ok("CONTINUOUS layer stays solid: "+JSON.stringify(b),b.runs===1);
 ok("no loss note for the simple custom linetype: "+(await E("JSON.stringify(APP.doc.loss)")),(await E("APP.doc.loss.length"))===0);
 await shot("osacad_customlt_open.png");
 // autosave then reload the page: state must come back from localStorage
 await E("APP.doc.cmd('LINE 0,4 3,4');1");await sleep(200);
 ok("autosave wrote xl",(await E("!!JSON.parse(localStorage.getItem('bldgen_cad')).xl"))===true);
 await send("Page.navigate",{url:URL});await sleep(1000);await view();
 ok("after reload layer WALLS keeps MYLT",(await E("APP.doc.layers.WALLS&&APP.doc.layers.WALLS.lt"))==="MYLT");
 [a,b]=await P();ok("after reload still dashed: "+JSON.stringify(a),a.runs>=5&&a.on<a.total*0.8);
 // save and check output has the definition
 const out=await E("CAD.toDXF(APP.doc)");ok("saved DXF contains MYLT definition and layer reference",/\n2\nMYLT\n70\n/.test(out)&&/\n6\nMYLT\n/.test(out));
 fs.writeFileSync("/tmp/ltc_saved.dxf",out);
 // clear / new drawing drops custom types
 await E("APP.doc.cmd&&1;1");
 await send("Browser.close").catch(()=>{});
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
