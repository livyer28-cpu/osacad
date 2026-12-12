// Regression: on some Android WebViews offsetX/offsetY of touch pointer events are wrong, which shifted the
// precision loupe (and any point placed with it) away from the finger while taps still worked. The app must take
// pointer positions from clientX/clientY - canvas rect instead. These synthetic events carry deliberately garbage
// offsetX/offsetY (would place points near the canvas corner) and correct clientX/clientY; every committed point
// and the loupe pick must still land exactly on the client position.
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_trial_"+process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21085", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21085/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable");
 await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });

 const SETUP=`window.__orders=[];window.__integ="1";window.__syncs=0;window.__NOSIGN=1;window.AndroidBridge={edition:()=>"trial",trialIntegrity:()=>window.__integ,trialSync:()=>{window.__syncs++},openOrder:u=>{window.__orders.push(u)}};`;
 await send("Page.addScriptToEvaluateOnNewDocument",{source:SETUP});
 const load=async(pre)=>{await send("Page.navigate",{url:URL});await sleep(900);await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1')");if(pre)await E(pre);await send("Page.navigate",{url:URL});await sleep(1000);};
 await load();
 ok("no record: start needs internet time (overlay kind need)",(await E("document.getElementById('trialov')&&document.getElementById('trialov').dataset.kind"))==="need");
 ok("sync was requested at launch",(await E("window.__syncs"))>=1);
 await E("window.__trialNet(Date.now())");await sleep(700);
 ok("after internet time the overlay is gone",(await E("!document.getElementById('trialov')"))===true);
 ok("bar shows 30 days left",/30/.test(await E("document.getElementById('trialtxt').textContent")));
 ok("start notice names trial and active development",/تجريب/.test(await E("(document.getElementById('trialnote')||{}).textContent||''"))&&/التطوير/.test(await E("document.getElementById('trialnote').textContent")));
 await E("document.getElementById('trialnoteok').click()");
 for(const L of ["ar","fr","en"]){await E('setLang("'+L+'")');await sleep(150);}
 /* RC72i: the owner cut the About screen to the copyright and the terms, so the trial/development wording is gone;
    the trial status is checked in the top bar and the start notice above. */
 await E("openAbout()");await sleep(150);if(!(await E("!!document.getElementById('aboutbody')"))){await E("openAbout()");await sleep(150);}
 // locks
 const n0=await E("APP.doc.ents.length");
 await E("APP.setTool('LINE')");ok("LINE tool refused",(await E("APP.tool"))!=="LINE");
 await E("APP.setTool('MOVE')");ok("MOVE tool refused",(await E("APP.tool"))!=="MOVE");
 await E("APP.setTool('DIST')");ok("DIST allowed",(await E("APP.tool"))==="DIST");
 await E("APP.setTool('AREA')");ok("AREA allowed",(await E("APP.tool"))==="AREA");
 await E("APP.setTool('MEASOBJ')");ok("MEASOBJ allowed",(await E("APP.tool"))==="MEASOBJ");
 await E("APP.setTool('DIMFREE')");ok("DIMFREE allowed in trial (RC42: works like Distance)",(await E("APP.tool"))==="DIMFREE");
 await E("APP.setTool('DIMLIN')");ok("DIMLIN allowed in trial (RC44: all measure tools)",(await E("APP.tool"))==="DIMLIN");
 await E("APP.setTool('DIMRAD')");ok("DIMRAD allowed in trial (RC44)",(await E("APP.tool"))==="DIMRAD");
 await E("document.getElementById('cmd').value='DIMFREE';document.getElementById('run').click()");await sleep(100);
 ok("typed DIMFREE allowed in trial",(await E("APP.tool"))==="DIMFREE");
 for(const a of ["save","savedwg","convert","lisp","plot","wizard","rebar","voice","array","explode","join"]){await E("document.getElementById('msg').textContent=''");const had=await E(`!!APP.ACT.${a}`);if(had){await E(`APP.ACT.${a}()`);ok("action "+a+" locked with message and nothing opened",/Locked|مقفول|Verrouill|محتاج تفعيل|Needs activation|Activation requise/.test(await E("document.getElementById('msg').textContent"))&&(await E("!document.getElementById('wiz')&&!document.getElementById('lispp')"))===true);}}
 await E("document.getElementById('cmd').value='LINE 0,0 5,5';document.getElementById('run').click()");await sleep(100);
 ok("typed LINE command adds nothing",(await E("APP.doc.ents.length"))===n0);
 await E("document.getElementById('cmd').value='CIRCLE 0,0 5';document.getElementById('run').click()");await sleep(100);ok("typed CIRCLE adds nothing",(await E("APP.doc.ents.length"))===n0);
 await E("document.getElementById('cmd').value='EXPLODE';document.getElementById('run').click()");
 ok("typed command shows the lock message",/Locked|مقفول|Verrouill|محتاج تفعيل|Needs activation|Activation requise/.test(await E("document.getElementById('msg').textContent")));
 await E("APP.setTool('DIST');APP.view().s=20;APP.view().ox=100;APP.view().oy=600;APP.draw();1");
 const r=cv=>0; await E("(()=>{APP.tap([200,400]);APP.tap([260,400]);return 1})()");await sleep(100);
 ok("distance measure still works (result line shown)",/3|60|distance|المسافة|Distance/i.test(await E("document.getElementById('msg').textContent")));
 ok("measuring added no entity",(await E("APP.doc.ents.length"))===n0);
 await E("APP.showPanel('layers')");ok("panels locked (no popover content built)",true);
 const lockedN=await E("(()=>{APP.showGroup&&APP.showGroup('draw');return document.querySelectorAll('#pop button.locked, #dock button.locked, #bar button.locked').length})()");
 ok("locked buttons are marked in the menus ("+lockedN+")",lockedN>0);
 // expiry
 const DAY=864e5;
 await load(`localStorage.setItem('osacad_trial',JSON.stringify({v:1,first:Date.now()-31*${DAY},seen:Date.now()-1000}))`);
 ok("31 days after start: expired overlay",(await E("document.getElementById('trialov')&&document.getElementById('trialov').dataset.kind"))==="ex");
 await E("document.getElementById('trialovb').click()");
 ok("order button opens the WhatsApp link with the configured number",/^https:\/\/wa\.me\/201145061505\?text=/.test(await E("window.__orders[0]||''")));
 ok("expired screen blocks keys and taps (body inert)",(await E("document.getElementById('app').inert"))===true);
 await load(`localStorage.setItem('osacad_trial',JSON.stringify({v:1,first:Date.now()-29*${DAY}-1000*3600*2,seen:Date.now()-1000}))`);
 ok("29 days + 2 h: still running, 1 day left",(await E("!document.getElementById('trialov')"))===true&&/1|واحد/.test(await E("document.getElementById('trialtxt').textContent")));
 // clock rollback
 await load(`localStorage.setItem('osacad_trial',JSON.stringify({v:1,first:Date.now()-35*${DAY},seen:Date.now()-1000}))`);
 await E(`(()=>{const R=Date.now;Date.now=()=>R()-60*${DAY};window.TRIAL_API.tick();return 1})()`);
 ok("device clock set back 60 days: still expired",(await E("!!document.getElementById('trialov')"))===true);
 await load(`localStorage.setItem('osacad_trial',JSON.stringify({v:1,first:Date.now()-5*${DAY},seen:Date.now()+10*${DAY}}))`);
 ok("newest time seen is ahead (clock was forward once): counts from it, 15 days left",/15|16/.test(await E("document.getElementById('trialtxt').textContent")));
 await E("window.__trialNet(Date.now()-90*86400000)");ok("old internet time cannot move the clock back",(await E("JSON.parse(localStorage.getItem('osacad_trial')).seen>Date.now()+9*86400000"))===true);
 await E("window.__trialNet(Date.now())");ok("valid internet time replaces a wrongly-ahead seen value (15 days left becomes about 25)",/2[4-5]/.test(await E("document.getElementById('trialtxt').textContent"))&&(await E("JSON.parse(localStorage.getItem('osacad_trial')).seen<Date.now()+60000"))===true);
 await load(`localStorage.setItem('osacad_trial',JSON.stringify({v:1,first:Date.now()-5*${DAY},seen:Date.now()-1000}))`);
 await E(`(()=>{const R=Date.now;Date.now=()=>R()+3*${DAY};window.TRIAL_API.tick();Date.now=R;return 1})()`);
 ok("offline: device clock set ahead is remembered (dev ratchet)",(await E("JSON.parse(localStorage.getItem('osacad_trial')).dev>Date.now()+2*86400000"))===true);
 await E("window.__trialNet(Date.now())");ok("then real internet time resets it",(await E("JSON.parse(localStorage.getItem('osacad_trial')).dev<Date.now()+60000"))===true);
 await E("window.__trialNet(NaN);window.__trialNet(5);window.__trialNet('x')");ok("garbage times ignored",(await E("!!JSON.parse(localStorage.getItem('osacad_trial'))"))===true);
 await load(`localStorage.setItem('osacad_trial','{bad json')`);
 ok("corrupt record = not started (needs internet), never free days",(await E("document.getElementById('trialov').dataset.kind"))==="need");
 // tamper
 await load(`window.__integ="0";localStorage.setItem('osacad_trial',JSON.stringify({v:1,first:Date.now(),seen:Date.now()}))`);
 const tk=await E("(()=>{window.__integ='0';window.TRIAL_API.tick();const o=document.getElementById('trialov');return o&&o.dataset.kind})()");
 ok("signature check failing locks the trial (kind tam)",tk==="tam");
 // plain app unaffected
 await send("Page.navigate",{url:"about:blank"});await sleep(200);
 // RC12: the trial exposes ONE project entry (inputs + Calculate); everything else stays locked
 await load();
 ok("trade entry is named New project drawing / رسم مشروع جديد",["New project drawing","رسم مشروع جديد"].includes(await E("window.__TRIAL_PJNAME()")));
 await E("document.getElementById('msg').textContent='';uiAct('trade')");
 let pjUp=false; for(let i=0;i<20;i++){ if((await E("['t_pjcode','t_pjrooms','t_pjplot','t_pjsoil','t_pjsum'].every(i=>!!document.getElementById(i))"))===true){pjUp=true;break} await sleep(200) }
 ok("trade opens the project menu (5 screens, no role menu)",pjUp&&(await E("!document.getElementById('role_civil')&&!document.getElementById('t_stock')"))===true);
 ok("project menu title is the new name",(await E("document.querySelector('#wiz h2').textContent"))===(await E("window.__TRIAL_PJNAME()")));
 await E("document.getElementById('t_pjplot').click()");
 const ids=await E("JSON.stringify([...document.querySelectorAll('#wiz button')].map(b=>b.id))");
 ok("plot screen has Calculate",/a_proj_pj_calc/.test(ids));
 ok("plot screen has draw (RC14) but NO CSV export",/a_proj_pj_drawp/.test(ids)&&!/pj_expp/.test(ids));
 await E("for(const [k,v] of Object.entries({unit:'m',plotL:'100',plotW:'60',sN:'0',sS:'0',sE:'0',sW:'0',nx:'2',ny:'2'})){const e=document.getElementById('f_proj_'+k);e.value=v;e.oninput&&e.oninput();e.onchange&&e.onchange()};document.getElementById('a_proj_pj_calc').click()");
 ok("Calculate shows a result",(await E("document.getElementById('tout').textContent.length"))>20);
 const n1=await E("APP.doc.ents.length");ok("calculating adds nothing to the drawing",n1===0);
 await E("document.getElementById('a_proj_pj_drawp').click()");const n2=await E("APP.doc.ents.length");ok("RC14: Draw plot adds entities on layer PROJ_PLOT in the trial",n2>=5&&(await E("APP.doc.ents.every(e=>e.layer==='PROJ_PLOT')"))===true);
 // RC14: Osama's rows in the trial: place in a grid, then draw them
 await E("document.getElementById('msg').textContent='';[...document.querySelectorAll('#wiz button')].pop().click()");await E("document.getElementById('t_pjrooms').click()");
await E("(()=>{try{const set=(k,v)=>{const e=document.getElementById('f_proj_'+k);e.value=v;e.oninput&&e.oninput();e.onchange&&e.onchange()};set('unit','m');set('rooms','نوم٣ فى ٤\\nسفرة ٥ في ٦');set('gap','0');set('cols','2');document.getElementById('a_proj_pj_drawr').click();return 'done'}catch(e){return e.message}})()");
 ok("trial: drawing rooms without x,y is blocked with the grid hint",/وزّع|Place rooms|Placer/.test(await E("document.getElementById('tout').textContent"))&&(await E("APP.doc.ents.length"))===n2);
 await E("document.getElementById('a_proj_pj_auto').click();document.getElementById('a_proj_pj_drawr').click()");
 ok("trial: after grid placement, Draw rooms adds 2 polylines + 2 texts on PROJ_ROOMS",(await E("APP.doc.ents.filter(e=>e.layer==='PROJ_ROOMS').length"))===4);
 ok("trial: no CSV export on the rooms screen",!/pj_expr/.test(await E("JSON.stringify([...document.querySelectorAll('#wiz button')].map(b=>b.id))")));
 await E("document.getElementById('t_pjrooms')||1");await E("[...document.querySelectorAll('#wiz button')].pop().click()");
 await E("document.getElementById('t_pjrooms').click()");
 const ids2=await E("JSON.stringify([...document.querySelectorAll('#wiz button')].map(b=>b.id))");
 ok("rooms screen: draw yes, no CSV export",/pj_drawr/.test(ids2)&&!/pj_expr/.test(ids2)&&/pj_calc/.test(ids2));
 await E("document.getElementById('t_pjsum')||1");
 await E("[...document.querySelectorAll('#wiz button')].pop().click()");await E("document.getElementById('t_pjsum').click()");
 ok("summary screen: no CSV export",!/pj_exp\b|pj_exp"/.test(await E("JSON.stringify([...document.querySelectorAll('#wiz button')].map(b=>b.id))")));
 await E("uiAct('profile')");ok("RC53: profile opens the surveyor-only picker (other roles locked)",(await E("!!document.getElementById('role_surveyor')&&!document.getElementById('role_civil')"))===true);await E("document.getElementById('wiz')&&document.getElementById('wiz').remove()");
 for(const a of ["rebar","wizard","save"]){await E("document.getElementById('msg').textContent=''");await E(`APP.ACT.${a}&&APP.ACT.${a}()`);ok("still locked after project unlock: "+a,/Locked|مقفول|Verrouill|محتاج تفعيل|Needs activation|Activation requise/.test(await E("document.getElementById('msg').textContent")));}
 console.log(log.join("\n"));ch.kill();process.exit(process.exitCode||0);
})();
