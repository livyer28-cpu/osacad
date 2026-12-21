/* 0.31.360: my own tilted-plane sheet, fed through the app's real importer (DWGIMPORT.toDoc) exactly as the DWG
   decoder hands it a database. A title block, a grid of pile circles with leaders, a solid hatch, texts and one
   far entity - all with a tilted extrusion direction, which on 0.31.359 lost every one of them.
   This file is MINE, not the owner's drawing. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_sheet_" + process.pid, sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21161", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21161/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250); } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id]; } };
  const send = (m, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m, params: p })); });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value; };
  const J = async e => { const v = await E("JSON.stringify(" + e + ")"); try { return JSON.parse(v); } catch (e2) { return null; } };
  let fail = 0, pass = 0; const ok = (c, n) => { console.log((c ? "PASS " : "FAIL ") + n); if (c) pass++; else fail++; };
  setTimeout(() => { console.log("FAIL timeout"); process.exit(1); }, 100000);
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
  await send("Page.addScriptToEvaluateOnNewDocument", { source: "localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'engineer'}));localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_coach_v1','1');" });
  await send("Page.navigate", { url: "file://" + __dirname + "/../cad.html?v=" + Date.now() }); await sleep(3400);
  for (let i = 0; i < 40 && (await E("!!document.getElementById('bootov')")); i++) await sleep(250);
  const res = await J(`(function(){
    var n=[0,0.6,0.8], nn=Math.hypot(n[0],n[1],n[2]); var ex={x:n[0]/nn,y:n[1]/nn,z:n[2]/nn};
    var E=function(t,o){ return Object.assign({type:t,layer:"SHEET",ownerBlockRecordSoftId:"1F",colorIndex:256,lineType:"",lineweight:29,isVisible:true,extrusionDirection:ex},o||{}); };
    var L=function(x1,y1,x2,y2){ return E("LINE",{startPoint:{x:x1,y:y1,z:0},endPoint:{x:x2,y:y2,z:0}}); };
    var C=function(x,y,r){ return E("CIRCLE",{center:{x:x,y:y,z:0},radius:r}); };
    var T=function(x,y,h,s){ return E("TEXT",{startPoint:{x:x,y:y,z:0},textHeight:h,text:s,rotation:0}); };
    var ents=[];
    // title block 400 x 90 at the bottom of the sheet
    ents.push(L(0,0,400,0), L(400,0,400,90), L(400,90,0,90), L(0,90,0,0));
    ents.push(L(0,30,400,30), L(0,60,400,60), L(280,0,280,60));
    ents.push(T(10,38,10,"OVERALL PILES LAYOUT - PART PLAN"), T(10,8,8,"OT23 - SHEET A-101"), T(290,38,8,"SCALE 1:200"));
    // 4 x 4 grid of piles with leaders
    for (var i=0;i<4;i++) for (var j=0;j<4;j++){ var x=60+i*90, y=220+j*90; ents.push(C(x,y,12)); ents.push(L(x+14,y+14,x+52,y+52)); ents.push(T(x+56,y+56,7,"P"+(j*4+i+1))); }
    // a solid hatch under the pile field, straight edges only
    ents.push(E("HATCH",{solidFill:1,gradientFlag:0,numberOfBoundaryPaths:1,hatchStyle:0,associativity:0,transparency:0,
      boundaryPaths:[{boundaryPathTypeFlag:2,isClosed:true,vertices:[{x:40,y:200,bulge:0},{x:350,y:200,bulge:0},{x:350,y:520,bulge:0},{x:40,y:520,bulge:0}]}]}));
    // one arc and one ellipse so the curved cases are in the sheet too
    ents.push(E("ARC",{center:{x:180,y:600,z:0},radius:40,startAngle:0,endAngle:Math.PI}));
    ents.push(E("ELLIPSE",{center:{x:300,y:620,z:0},majorAxisEndPoint:{x:60,y:0,z:0},axisRatio:0.5,startAngle:0,endAngle:Math.PI*2}));
    // 0.31.361: a curved-boundary hatch (arc edge) and an MTEXT with a filled background, the two things that used to be dropped
    ents.push(E("HATCH",{solidFill:1,gradientFlag:0,hatchStyle:0,numberOfBoundaryPaths:1,boundaryPaths:[{boundaryPathTypeFlag:1,numberOfEdges:4,edges:[
      {type:1,start:{x:40,y:640},end:{x:120,y:640}},
      {type:2,center:{x:120,y:690},radius:50,startAngle:-Math.PI/2,endAngle:Math.PI/2,counterClockWise:true},
      {type:1,start:{x:120,y:740},end:{x:40,y:740}},
      {type:1,start:{x:40,y:740},end:{x:40,y:640}}]}]}));
    ents.push(E("MTEXT",{handle:"MT1",insertionPoint:{x:60,y:560,z:0},textHeight:18,rectWidth:250,attachmentPoint:1,drawingDirection:5,text:"PILES: 16 No - 600 mm dia",lineSpacingStyle:1,lineSpacing:1,backgroundFill:1,columnType:0,direction:{x:1,y:0,z:0},rotation:0}));
    // one survey marker far away, the shape of a real drawing's stray entity
    ents.push(E("CIRCLE",{center:{x:60+684033,y:220,z:0},radius:12}));
    var db={entities:ents,header:{INSUNITS:4},tables:{LAYER:{entries:[{name:"SHEET",colorIndex:7}]},BLOCK_RECORD:{entries:[{name:"*Model_Space",handle:"1F"}]}}};
    var r=DWGIMPORT.toDoc(db,0);
    window.__rep=r.report;
    Object.assign(doc,{sgTrail:[],ents:r.doc.ents,layers:r.doc.layers,raw:r.doc.raw||[],xraw:r.doc.xraw,loss:r.doc.loss,unsupported:r.doc.unsupported||{},blocks:r.doc.blocks||{},nid:r.doc.nid,undoS:[],redoS:[],cur:"0",lvcol:r.doc.lvcol||{},lvView:false,insunits:r.doc.insunits,tstyles:r.doc.tstyles,hdr:r.doc.hdr,xlt:r.doc.xlt,gen:undefined,genV:undefined});
    return {mapped:r.report.mappedTotal, notCarried:r.report.notCarriedTotal, nc:r.report.notCarried, ents:doc.ents.length, types:(function(){var c={};doc.ents.forEach(function(e){c[e.t]=(c[e.t]||0)+1;});return c;})()};
  })()`);
  ok(res && res.mapped >= 30 && res.notCarried === 0, "the whole tilted sheet arrives: " + JSON.stringify(res && res.mapped) + " mapped, " + JSON.stringify(res && res.notCarried) + " not carried");
  ok(res && res.types && res.types.ELLIPSE >= 3, "the tilted circles, arc and ellipse are carried as ellipses: " + JSON.stringify(res && res.types));
  await E("fit(); 1"); await sleep(600);
  const st = await J("(function(){ var m=document.getElementById('msg'), c=document.getElementById('farchip'); return { msg:String(m.textContent), chip:c?String(c.textContent):null, s:view.s }; })()");
  ok(st && /683/.test(st.msg) && st.chip, "the sheet fits the bulk and the far survey marker is named: " + JSON.stringify(st && st.msg));
  const shot = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/tilt_sheet.png", Buffer.from(shot.result.data, "base64"));
  await E("(function(){ var b=document.getElementById('farchip'); if(b) b.onclick(); return 1; })()"); await sleep(500);
  const shot2 = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync("/tmp/tilt_sheet_all.png", Buffer.from(shot2.result.data, "base64"));
  console.log("---- " + pass + " pass, " + fail + " fail");
  try { ws.close(); } catch (e) { } try { ch.kill(); } catch (e) { }
  try { fs.rmSync(PROF, { recursive: true, force: true, maxRetries: 3 }); } catch (e) { }
  process.exit(fail ? 1 : 0);
})();
