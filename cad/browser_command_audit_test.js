/* RC56 per-command execution check: every UI tool of the draw/modify/annotate/select/measure groups is run on a test drawing with a standard tap sequence; prints a table (executes = drawing changed or a result message appeared). Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const sleep = ms => new Promise(r => setTimeout(r, ms));
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html";
let FAILS = 0; const log = []; const ok = (n, c) => { console.log((c?"PASS ":"FAIL ")+n); log.push((c ? "PASS " : "FAIL ") + n); if (!c) { FAILS++; process.exitCode = 1; } };
async function run(edition, port) {
 const PROF = "/tmp/prof_cc_" + edition + "_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=" + port, "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:" + port + "/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const P = n => "[" + edition + "] " + n;
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2, mobile: true });
 await send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__NOSIGN=1;" });
 if (edition === "trial") await send("Page.addScriptToEvaluateOnNewDocument", { source: `window.__integ="1";window.AndroidBridge={edition:()=>"trial",trialIntegrity:()=>window.__integ,trialSync:()=>{},save:()=>"ok",saveB64:()=>"ok",shareLast:()=>"ok",openOrder:u=>{}};` });

 await send("Page.navigate", { url: URL }); await sleep(900); await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}));localStorage.setItem('osacad_sign',JSON.stringify({asked:1}))"); await send("Page.navigate", { url: URL }); await sleep(1000);
 if (edition === "trial") { await E("window.__trialNet&&window.__trialNet(Date.now())"); await sleep(700); await E("(document.getElementById('trialnoteok')||{click(){}}).click()"); }
 await E("__lz('engine');setLang('en');1");
 const ids = JSON.parse(await E("JSON.stringify([...new Set(GROUPS.draw.concat(GROUPS.modify,GROUPS.annotate,GROUPS.select,['MEASRAD','MEASDIA','VOL','MEASOBJ','DIST','AREA','AREAPTS','DIMFREE']))])"));
 const prep = "doc.ents=[];doc.nid=1;doc.add({t:'LINE',a:[0,0],b:[10,0],layer:'0'});doc.add({t:'LINE',a:[10,0],b:[10,10],layer:'0'});doc.add({t:'LINE',a:[10,10],b:[0,10],layer:'0'});doc.add({t:'LINE',a:[0,10],b:[0,0],layer:'0'});doc.add({t:'CIRCLE',c:[5,5],r:2,layer:'0'});sel.clear();lispPend&&lispAnswer({cancel:true});closeTray();view={s:20,ox:60,oy:560,init:1};snapOn=false;draw();1";
 const tapW = async (x, y) => { const s = JSON.parse(await E("(()=>{const rc=document.getElementById('cv').getBoundingClientRect();const p=W2S([" + x + "," + y + "]);return JSON.stringify([p[0]+rc.left,p[1]+rc.top])})()")); await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: s[0], y: s[1], id: 1 }] }); await sleep(30); await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(45); };
 await E("document.getElementById('dock').style.display='none';1");

 const SEQ = {
  LINE:{t:[[1,1],[4,1]],pass:"last.t==='LINE'&&eq(last.a,[1,1])&&eq(last.b,[4,1])"}, PLINE:{t:[[1,1],[4,1],[4,4]],finish:'done',pass:"last.t==='PLINE'&&eq(last.pts,[[1,1],[4,1],[4,4]])"}, RECTANG:{t:[[1,1],[4,4]],pass:"last.closed&&last.pts.length===4&&eq(last.pts[2],[4,4])"}, CIRCLE:{t:[[1,1],[3,1]],pass:"last.t==='CIRCLE'&&eq(last.c,[1,1])&&last.r===2"}, ARC:{t:[[2,2],[4,2],[2,4]],pass:"last.t==='ARC'&&last.r===2&&last.a0===0&&last.a1===90"}, ELLIPSE:{t:[[2,2],[5,2],[2,3.5]],pass:"last.t==='ELLIPSE'&&last.ratio===0.5"}, POLYGON:{value:'5',t:[[2,2],[4,2]],pass:"last.closed&&last.pts.length===5&&eq(last.pts[0],[4,2])"}, HATCH:{t:[[1,1],[4,1],[4,4]],finish:'close',pass:"last.t==='HATCH'&&eq(last.pts,[[1,1],[4,1],[4,4]])"}, WALL:{value:'0.2',t:[[1,1],[4,1]],pass:"last.wall&&last.wall.w===0.2&&last.wall.len===3"},
  MOVE:{pick:[[5,0]],t:[[0,0],[3,3]],pass:"doc.ents.length===5&&eq(doc.ents[0].a,[3,3])&&eq(doc.ents[0].b,[13,3])"}, COPY:{pick:[[5,0]],t:[[0,0],[3,3]],pass:"doc.ents.length===6&&eq(doc.ents[0].a,[0,0])&&eq(last.a,[3,3])&&eq(last.b,[13,3])"}, ROTATE:{pick:[[5,0]],t:[[0,0],[0,5]],pass:"near(doc.ents[0].b[0],0)&&near(doc.ents[0].b[1],10)"}, MIRROR:{pick:[[5,0]],t:[[2,0],[2,8]],pass:"doc.ents.length===6&&eq(last.a,[4,0])&&eq(last.b,[-6,0])"},
  OFFSET:{t:[[5,0],[5,2]],pass:"last.t==='LINE'&&eq(last.a,[0,2])&&eq(last.b,[10,2])"}, TRIM:{geo:[[[0,5],[10,5]],[[5,0],[5,10]]],pick:[[5,8]],t:[[8,5]],pass:"eq(doc.ents[0].a,[0,5])&&eq(doc.ents[0].b,[5,5])"}, EXTEND:{geo:[[[0,5],[3,5]],[[5,0],[5,10]]],pick:[[5,8]],t:[[2.5,5]],pass:"eq(doc.ents[0].b,[5,5])"}, FILLET:{geo:[[[0,0],[8,0]],[[8,0],[8,8]]],value:'1',t:[[3,0],[8,6]],pass:"doc.ents.some(e=>e.t==='ARC'&&e.r===1)"}, CHAMFER:{geo:[[[0,0],[8,0]],[[8,0],[8,8]]],value:'1',t:[[3,0],[8,6]],pass:"doc.ents.length===3&&[last.a,last.b].some(p=>eq(p,[7,0]))&&[last.a,last.b].some(p=>eq(p,[8,1]))"},
  STRETCH:{t:[[9,9],[11,11],[10,10],[12,12]],pass:"doc.ents.slice(0,4).some(e=>eq(e.a,[12,12])||eq(e.b,[12,12]))&&eq(doc.ents[0].a,[0,0])"}, BREAK:{t:[[5,0],[5,0],[7,0]],pass:"doc.ents.some(e=>eq(e.a,[0,0])&&eq(e.b,[5,0]))&&doc.ents.some(e=>eq(e.a,[7,0])&&eq(e.b,[10,0]))"},
  LENGTHEN:{value:'2',t:[[9.5,0]],pass:"eq(doc.ents[0].b,[12,0])"}, MATCHPROP:{before:"doc.layer('SRC',2);doc.ents[3].layer='SRC';doc.ents[3].col=2",t:[[0,5],[10,5]],pass:"doc.ents[1].layer==='SRC'&&doc.ents[1].col===2"}, ALIGN:{pick:[[5,0]],t:[[0,0],[1,2],[10,0],[11,2]],pass:"eq(doc.ents[0].a,[1,2])&&eq(doc.ents[0].b,[11,2])"},
  join:{pick:[[5,0],[10,5]],pass:"last.t==='PLINE'&&last.pts.length===3&&doc.ents.length===4"}, array:{pick:[[5,0]],before:"document.getElementById('cmd').value='2 2 3 4'",pass:"doc.ents.length===8&&eq(last.a,[3,4])"}, POLARRAY:{pick:[[5,0]],value:'4',t:[[0,0]],pass:"doc.ents.length===8&&near(last.b[0],0)&&near(last.b[1],-10)"}, PATHARRAY:{pick:[[5,0]],value:'3',t:[[10,5]],pass:"doc.ents.length===7&&eq(last.a,[0,10])&&eq(last.b,[10,10])"}, erase:{pick:[[5,0]],pass:"doc.ents.length===4&&!doc.ents.some(e=>e.id===1)"},
  BLOCK:{pick:[[5,0]],value:'Item',t:[[0,0]],pass:"last.t==='INSERT'&&last.name==='Item'&&doc.blocks.Item.ents.length===1"}, INSERT:{before:"doc.defineBlock('Item',[0,0],[1])",value:'Item',t:[[2,3]],pass:"last.t==='INSERT'&&last.name==='Item'&&eq(last.p,[2,3])"}, explode:{before:"doc.defineBlock('Item',[0,0],[1])",pick:[[5,0]],pass:"!doc.ents.some(e=>e.t==='INSERT')&&doc.ents.length===5"}, TEXT:{value:'Audit text',t:[[2,4]],pass:"last.t==='TEXT'&&last.s==='Audit text'&&eq(last.p,[2,4])"},
  DIMFREE:{t:[[0,0],[10,0],[5,2]],pass:"doc.ents.slice(5).some(e=>e.t==='TEXT'&&e.s==='10')"}, DIM:{t:[[0,0],[3,4],[5,1]],pass:"doc.ents.slice(5).some(e=>e.t==='TEXT'&&e.s==='5')"}, DIMLIN:{t:[[0,0],[4,3],[2,7]],pass:"doc.ents.slice(5).some(e=>e.t==='TEXT'&&e.s==='4')"}, DIMRAD:{t:[[7,5],[8,6]],pass:"doc.ents.slice(5).some(e=>e.t==='TEXT'&&e.s==='R2')"}, DIMDIA:{t:[[7,5],[8,6]],pass:"doc.ents.slice(5).some(e=>e.t==='TEXT'&&e.s==='DIA 4')"},
  MEASRAD:{t:[[7,5]],pass:"msg.includes(': 2')&&sel.has(5)&&doc.ents.length===5"}, MEASDIA:{t:[[7,5]],pass:"msg.includes(': 4')&&sel.has(5)&&doc.ents.length===5"}, DIST:{t:[[1,1],[4,5]],pass:"!!document.getElementById('measKeep')&&eq(measLine,[[1,1],[4,5]])"}, AREA:{t:[[7,5]],pass:"msg.includes('12.5664')&&doc.ents.length===5"}, MEASOBJ:{t:[[5,0]],pass:"msg.includes('length 10')&&sel.has(1)"},
  SELECT:{t:[[5,0]],pass:"sel.size===1&&sel.has(1)"}, WINDOW:{t:[[-1,-1],[11,11]],pass:"sel.size===5&&pts.length===0"}, AREAPTS:{t:[[1,1],[4,1],[4,4],[1,1]],pass:"eq(areaPoly,[[1,1],[4,1],[4,4]])&&pts.length===0&&msg.includes('4.5')"}, VOL:{t:[[1,1],[4,1],[4,4],[1,1]],pass:"doc.ents.length===7&&doc.ents[5].closed&&eq(doc.ents[5].pts,[[1,1],[4,1],[4,4]])"},
  selbylayer:{before:"doc.layer('SRC',2);doc.ents[0].layer='SRC';doc.ents[2].layer='SRC'",t:[[5,0]],pass:"sel.size===2&&sel.has(1)&&sel.has(3)"}, boxsel:{pass:"boxLive&&tool==='SELECT'",after:"boxLive=false"},
  levels:{panel:true,pass:"openGroup==='levels'&&pop.textContent.includes(t('lv_none'))"}, layers:{panel:true,pass:"openGroup==='layers'&&!!pop.querySelector('input')"}, props:{panel:true,pick:[[5,0]],pass:"openGroup==='props'&&pop.textContent.includes('LINE')"}, sheets:{panel:true,pass:"openGroup==='sheets'&&pop.textContent.includes(t('pn_none'))"},
 };
 const rowsOut=[];
 const coreIds=[...new Set(ids.concat('WALL','selbylayer','boxsel'))];
 for (const id of process.env.ONLY_EXTRA ? [] : coreIds) {
  const sq=SEQ[id]; if(!sq){console.log('AUDIT '+id+' MISSING');continue;}
  await E(prep); await E("doc.blocks={};SHEETS=[];doc.cur='0';setTool('SELECT');document.getElementById('cmd').value='';document.getElementById('msg').style.display='none';1");
  if(sq.geo) await E("doc.ents=[];doc.nid=1;"+JSON.stringify(sq.geo)+".forEach(g=>doc.line(g[0],g[1]));draw();1");
  if(sq.before) await E(sq.before+';draw();1');
  for (const q of sq.pick||[]) await tapW(...q);
  const started=await E(`(()=>{try{const b=mkBtn(${JSON.stringify(id)});b.click();return true}catch(e){return 'EXC '+e.message}})()`);
  const armedRaw=await E(`(()=>{try{return JSON.stringify({tool:(typeof tool!=='undefined'?tool:'?'),openGroup:(typeof openGroup!=='undefined'?openGroup:null),msg:(document.getElementById('msg').textContent||'').slice(0,70)})}catch(e){return JSON.stringify({tool:'?',openGroup:null,msg:'EXC '+e.message})}})()`);
  let armed={tool:'?',openGroup:null,msg:'EXC'}; try{armed=JSON.parse(armedRaw);}catch(e){}
  console.log('ARMED '+id+' tool='+armed.tool+' group='+armed.openGroup+' msg='+JSON.stringify(armed.msg).slice(0,60)); if(["boxsel","selbylayer"].includes(id)) await sleep(175); if(started!==true) console.log('START '+id+' '+JSON.stringify(started));
  if(sq.value) await E("document.getElementById('cmd').value="+JSON.stringify(sq.value)+";1");
  for (const q of sq.t||[]) await tapW(...q);
  if(sq.finish) await E(`document.getElementById('fab_${sq.finish}').click();1`); await sleep(80);
  const c=await E(`(()=>{const last=doc.ents.at(-1),msg=document.getElementById('msg').textContent;const eq=(a,b)=>JSON.stringify(a)===JSON.stringify(b),near=(a,b)=>Math.abs(a-b)<1e-8;return {pass:!!(${sq.pass}),msg:msg.slice(0,100),last,sel:[...sel],pts:pts.length,tool}})()`);
  rowsOut.push({id,state:c?.pass?'works':'fails',armed,evidence:c}); console.log('AUDIT '+id+' '+(c?.pass?'PASS':'FAIL')+' '+JSON.stringify(c));
  if(sq.after) await E(sq.after+';1'); await E('closePop();1');
 }
 require('fs').writeFileSync(process.env.AUDIT_JSON||'/tmp/osacad-core-command-audit.json',JSON.stringify(rowsOut,null,2));
 // Secondary actions: check the actual menu/ribbon inventory and distinguish entry-point checks from completed workflows.
 const otherIds=await E(`(()=>{showMenu('file');const items=[...Object.values(GROUPS).flat(),...BASIC_IDS,...FILEIDS,...dockListRaw().flatMap(g=>g[2]),...Object.values(DROP).flat(),...Object.values(RIBBON_EXTRA).flat(),...Array.from(pop.querySelectorAll('[data-q]'),e=>e.dataset.q),'assist','undo','redo','dedupe','SCAF'];closePop();return [...new Set(items)].sort()})()`);
 const panels={boq:'tkp',takeoff:'tkp',wallqty:'wqp',qtytable:'qtp',plot:'wiz',plotwin:'wiz',handover:'hop',report:'rpp',tasks:'tkp',mats:'mtp',furnlib:'lib',zones:'znp',photo:'php',voice:'vnp',pnote:'pnp',savedfiles:'savedf',wizard:'wiz',design:'wiz',rebar:'wiz',formwork:'wiz',trade:'wiz',survey:'wiz',explain:'expp',stake:'skxp',settings:'setp',selftest:'wiz',planchat:'planchat',lisp:'lispp',sign:'sgp',profile:'sgp',about:'aboutp',guide:'guidep',convert:'convp',savedwg:'dwgno',leveldiff:'ldp',dimall:'dap',dimstyle:'dsp',dimtext:'dtp',save:'expname',sharedxf:'expname'};
 const command={SCAF:'LISP:SCAF',undo:'UNDO',redo:'REDO'};
 const simple={snap:'snapOn===true',fit:'view.s!==20',zin:'view.s>20',zout:'view.s<20',dedupe:'doc.ents.length===5',defproj:'doc.ents.length>5',bld:'doc.ents.length>5',expkg:'__writes.some(e=>e[0].endsWith(".osacad")&&e[1]>100)',open:'__picked===1',pdfimport:'__picked===1&&document.getElementById("file").accept.includes("pdf")'};
 for(const id of otherIds.filter(x=>!coreIds.includes(x) && (!process.env.ONLY_EXTRA || process.env.ONLY_EXTRA.split(",").includes(x)))){
  await E(prep);await E(`(()=>{for(const x of ['wiz','sgp','sgs','aboutp','guidep','convp','dwgno','lispp','planchat','lib','tkp','mtp','hop','rpp','znp','php','vnp','pnp','skxp','expp','savedf','setp','ldp','dap','dsp','dtp','expnm','asov','assistp','assistov','assist'])document.getElementById(x)?.remove();document.getElementById('expname')?.closest('#wiz')?.remove();window.confirm=()=>true;window.__writes=[];window.__picked=0;document.getElementById('file').click=()=>{window.__picked++};window.AndroidBridge={saveB64:(n,b)=>{__writes.push([n,b.length]);return 'saved '+n},save:(n,b)=>{__writes.push([n,b.length]);return 'saved '+n}};setTool('SELECT');return true;})()`);
  if(id==='trade')await E("localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'civil'}));1");
  if(id==='plotwin')await E("document.getElementById('msg').style.display='none';1");
  if(id==='dedupe')await E("doc.line([0,0],[10,0]);1");
  if(id==='undo'||id==='redo')await E("doc.line([20,20],[21,21]);if("+JSON.stringify(id)+"==='redo')undoAction();1");
  if(id==='assist')await E("showMenu('file');document.getElementById('assistbtn')?.click();1");
  else if(id==='SCAF')await E("document.getElementById('cmd').value='LISP:SCAF';document.getElementById('run').click();1");
  else if(['sign','about','guide','profile'].includes(id))await E(`showMenu('file');pop.querySelector('[data-q=${id}]')?.click();1`);
  else await E(`dockRun(${JSON.stringify(id)});1`);
  if(id==='plotwin'){await sleep(300);await tapW(2,4);await tapW(7,7);}
  await sleep(175);
  let expr=simple[id] || (id==='undo'?'doc.ents.length===5':id==='redo'?'doc.ents.length===6':id==='assist'?'!!document.getElementById("assistp")||!!document.querySelector("#assistov,#assist")':id==='SCAF'?'!!document.getElementById("lispbar")':null);
  if(panels[id])expr=`!!document.getElementById(${JSON.stringify(panels[id])})`;
  if(id==='plotwin')expr='plotPick===null && Array.isArray(plotWin) && [2,4,7,7].every((v,i)=>Math.abs(plotWin[i]-v)<0.06)';
  const ev=expr?await E(expr):null; const state=ev===true?(panels[id]||['open','pdfimport','assist','SCAF'].includes(id)?'entry verified':'works'):expr?'fails':'not tested';
  rowsOut.push({id,state,evidence:{expr,result:ev,msg:await E("document.getElementById('msg').textContent.slice(0,90)")}});
  console.log('EXTRA '+id+' '+state); if(state==='fails'||state==='not tested') FAILS++;
  await E(`closePop();document.getElementById('expname')?.closest('#wiz')?.remove();for(let k=0;k<3;k++)window.__back();1`);
 }
 await E('delete window.AndroidBridge;1');
 require('fs').writeFileSync(process.env.AUDIT_JSON||'/tmp/osacad-core-command-audit.json',JSON.stringify(rowsOut,null,2));
 // ---- hunting-user flows
 await E("window.__errs=[];addEventListener('error',e=>window.__errs.push(e.message));addEventListener('unhandledrejection',e=>window.__errs.push(String(e.reason)));1");
 await E(prep);
 const cmdBox = async s => { await E("(()=>{const c=document.getElementById('cmd');c.value=" + JSON.stringify(s) + ";document.getElementById('run').click();return 1})()"); await sleep(80); return (await E("document.getElementById('msg').textContent")).replace(/\s+/g, " ").slice(0, 70); };
 const odd = ["LINE abc", "LINE 0,0", "CIRCLE 0,0 -5", "CIRCLE 0,0 0", "CIRCLE 0,0 1e308", "ARC 0,0 1 1 1", "TEXT 0,0 0 ", "POLYGON 0,0 1 2 x", "OFFSET x y", "MOVE", "ERASE 99999", "UNDO", "UNDO", "UNDO", "UNDO", "UNDO", "UNDO", "UNDO", "UNDO", "UNDO", "REDO", "", "   ", "قلم", "<script>alert(1)</script>", "LINE 1,1 1,1", "RECTANG 0,0 0,0", "ELLIPSE 0,0 1,0 0", "HATCH", "DIM 0,0 0,0", "A".repeat(3000)];
 for (const s of odd) { const m = await cmdBox(s); const alive = await E("typeof draw==='function'&&doc.ents.length>=0"); if (alive !== true) ok(P("app alive after odd input: " + s.slice(0, 30)), false); }
 ok(P("odd inputs (" + odd.length + "): no uncaught page error, app still responsive"), (await E("window.__errs.length")) === 0 && (await E("typeof draw==='function'")) === true);
 // draw -> select -> erase -> undo -> redo
 await E(prep); const a0 = await E("doc.ents.length");
 await E("setTool('LINE');1"); await tapW(1, 1); await tapW(4, 1);
 const aDraw = await E("doc.ents.length");
 await E("setTool('SELECT');1"); await tapW(2.5, 1);
 const selN = await E("sel.size"); await cmdBox("ERASE"); const a1 = await E("doc.ents.length");
 await cmdBox("UNDO"); const a2 = await E("doc.ents.length"); await cmdBox("REDO"); const a3 = await E("doc.ents.length");
 /* measured pairs, no invented numbers: before draw, after draw, after erase, after undo, after redo, and the selection count between */
 ok(P("draw, select, erase, undo, redo (entities before/after draw " + a0 + "/" + aDraw + ", selected " + selN + ", after erase " + a1 + ", after undo " + a2 + ", after redo " + a3 + ")"),
    aDraw === a0 + 1 && selN >= 1 && a1 === a0 && a2 === a0 + 1 && a3 === a0);
 // Back key closes layers on top of tool, never leaves stuck state
 await E("dockRun('layers');1"); await sleep(250); const bk = await E("(()=>{let n=0;while(window.__back()&&n<9)n++;return n})()");
 ok(P("Back key closes the layers panel (" + bk + " step(s)) and leaves no overlay"), (await E("document.querySelectorAll('.wiz').length")) === 0);
 // switch menus quickly, open and close trays, no stuck tray
 await E("document.getElementById('dock').style.display='';1");
 await E("['draw','edit','measure','layers','files','view'].forEach(k=>{const b=document.querySelector('button.dk[data-dk='+k+']');if(b)b.click()});closeTray();1"); await sleep(300);
 ok(P("rapid menu switching leaves no open tray"), (await E("[...document.querySelectorAll('#tray .tb')].filter(b=>getComputedStyle(b).visibility!=='hidden'&&getComputedStyle(b).opacity!=='0'&&b.offsetParent!==null).length")) === 0);
 // design project then undo
 await E("ACT.design();1"); await sleep(600); const wiz = await E("!!document.getElementById('wiz')||pendingDesign===true");
 ok(P("design project starts a flow (" + wiz + ")"), wiz === true);
 await E("for(let q=0;q<9&&window.__back();q++){}1");
 ok(P("no page errors during the flows"), (await E("window.__errs.length")) === 0);
 const armedRows=rowsOut.filter(r=>coreIds.includes(r.id));
 const notArmed=armedRows.filter(r=>{const a=r.armed||{};return !(a.tool===r.id || (a.msg&&a.msg.trim()&&!/no tool or command/i.test(a.msg)) || a.openGroup);}).map(r=>r.id);
 const geoBad=armedRows.filter(r=>r.state!=="works").map(r=>r.id);
 ok(P("every tool id armed without a script error ("+armedRows.length+" ids)")+" - not armed: "+(notArmed.length?notArmed.join(","):"none"), notArmed.length===0);
 ok(P("every tool id ran its tap sequence with the expected geometry")+" - not matching: "+(geoBad.length?geoBad.join(","):"none"), geoBad.length===0);
 ws.close(); ch.kill();
}
(async () => { await run("full", 21371); console.log("failures=" + FAILS); process.exit(FAILS?1:0); })().catch(e=>{console.error(e);process.exit(1)});
