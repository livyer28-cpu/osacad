/* RC37: measure menu reorder (distance, radius, diameter, area, volume), MEASRAD/MEASDIA on circles/arcs,
   and the VOL concrete-takeoff tool: touch-picked numbered regions, adopt existing pline, height table
   (area*height - deduction), self-intersecting exclusion, ASSUMED unit label, CSV export. Desktop only. */
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_vol_" + process.pid; fs.rmSync(PROF, { recursive: true, force: true });
const URL = process.env.CADFILE ? "file://" + process.env.CADFILE : "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21151", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21151/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (m2, p = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method: m2, params: p })) });
 const ev = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 const tap = async (x, y) => { await send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x, y, id: 1 }] }); await sleep(40); await send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] }); await sleep(200) };
 const tapW = async (wx, wy) => { const s = JSON.parse(await ev("JSON.stringify(W2S([" + wx + "," + wy + "]))")); await tap(s[0], s[1]) };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 411, height: 836, deviceScaleFactor: 2.625, mobile: true });
 const boot = async () => { await send("Page.navigate", { url: URL }); await sleep(900) };
 await boot(); await ev("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:null}))"); await boot(); await ev('setLang("en")'); await boot();
 await ev("APP.doc.ents.length=0;APP.doc.insunits=6;APP.doc.push();1"); await ev("window.__err=null;window.addEventListener('error',e2=>{window.__err=String(e2.message)+' @'+String(e2.filename).split('/').pop()+':'+e2.lineno});1");

 // menu order: distance, radius, diameter, area, volume first in the measure tray
 const menu = JSON.parse(await ev("JSON.stringify(dockList().find(x=>x[0]==='measure')[2])"));
 ok("measure tray starts DIMFREE,DIST,MEASRAD,MEASDIA,AREAPTS (got " + menu.slice(0, 5).join(",") + ")", menu.slice(0, 5).join(",") === "DIMFREE,DIST,MEASRAD,MEASDIA,AREAPTS");
 ok("MEASOBJ still in the measure tray", menu.includes("MEASOBJ"));

 // radius / diameter by real touch
 await ev("APP.doc.circle([60,10],5);1"); await ev("fit();1"); await sleep(300);
 await ev("document.getElementById('dock').style.display='none';1");
 await ev("APP.setTool('MEASRAD');1"); await tapW(65, 10);
 ok("MEASRAD reads radius 5 (msg: " + (await ev("document.getElementById('msg').textContent")) + ")", /5(\.0+)?\s*(\[m\])?$/.test(await ev("document.getElementById('msg').textContent").then(s => s.replace(/^Radius: /, ""))) || (await ev("document.getElementById('msg').textContent")).includes("Radius: 5"));
 await ev("APP.setTool('MEASDIA');1"); await tapW(65, 10);
 ok("MEASDIA reads diameter 10", (await ev("document.getElementById('msg').textContent")).includes("Diameter: 10"));
 await ev("APP.doc.pline([[0,60],[10,60]],false);1"); await ev("fit();1"); await sleep(300);
 await ev("APP.setTool('MEASRAD');1"); await tapW(5, 60);
 ok("MEASRAD on a line says tap a circle or an arc", (await ev("document.getElementById('msg').textContent")).includes("circle or an arc"));

 // VOL: touch-picked region
 await ev("APP.doc.ents.length=0;APP.doc.push();APP.setTool('VOL');1"); await ev("fit();1"); await sleep(300);
 await tapW(0, 0); await tapW(10, 0); await tapW(10, 10); await tapW(0, 10); await tapW(0, 0);
 ok("region 1 committed: closed PLINE with 4 points", await ev("APP.doc.ents.some(e=>e.t==='PLINE'&&e.closed&&e.pts.length===4)"));
 ok("region 1 numbered with a TEXT label '1'", await ev("APP.doc.ents.some(e=>e.t==='TEXT'&&e.s==='1')"));
 ok("save message names region 1", (await ev("document.getElementById('msg').textContent")).includes("#1"))

 // table: height, deduction, total
 await ev("document.getElementById('fab_table').click();1"); await sleep(300);
 ok("table opens", await ev("!!document.getElementById('volt')"));
 ok("unit line shows [m]", (await ev("document.getElementById('volt_unit').textContent")) === "[m]");
 /* 0.31.202 (his decision): the table columns changed to البند | الحجم | خصم | العدد | الفعلي, so the area and the
   self-intersection flag now live in the item cell (first column) and the total line reads "volumes · deducted ·
   actual". These checks read the item cell and the net figure at the end of the total line. The behaviour under test is
   unchanged: area is measured, volume = area x height - deduction, an impossible row is flagged and left out of the total. */
 ok("area cell is 100", (await ev("document.querySelectorAll('#volt table tr')[1].children[0].textContent")).includes("100"));
 await ev("const tr=document.querySelectorAll('#volt table tr')[1];tr.querySelectorAll('input')[0].value='2';tr.querySelectorAll('input')[0].dispatchEvent(new Event('input'));tr.querySelectorAll('input')[1].value='10';tr.querySelectorAll('input')[1].dispatchEvent(new Event('input'));1"); await sleep(150);
 ok("volume cell = area*height - deduction = 190", (await ev("document.querySelectorAll('#volt table tr')[1].children[4].textContent")) === "190");
  ok("total = 190", (await ev("document.getElementById('volt_total').textContent")).trim().endsWith("190"));
 await ev("document.getElementById('volt_close').click();1");

 // adopt an existing closed polyline
 await ev("APP.doc.pline([[20,0],[30,0],[30,5],[20,5]],true);1"); await ev("fit();1"); await sleep(300);
 await tapW(25, 0);
 ok("existing pline adopted as region 2", await ev("APP.doc.ents.some(e=>e.t==='TEXT'&&e.s==='2')"));
 await ev("document.getElementById('fab_table').click();1"); await sleep(300);
  ok("region 2 area is 50", (await ev("document.querySelectorAll('#volt table tr')[2].children[0].textContent")).includes("50"));
 await ev("const tr2=document.querySelectorAll('#volt table tr')[2];tr2.querySelectorAll('input')[0].value='3';tr2.querySelectorAll('input')[0].dispatchEvent(new Event('input'));1"); await sleep(150);
  ok("total = 190 + 150 = 340", (await ev("document.getElementById('volt_total').textContent")).trim().endsWith("340"));
 await ev("document.getElementById('volt_close').click();1");

 // self-intersecting region is flagged and left out of the total
 await ev("pts=[[40,0],[50,10],[40,10],[50,0]];volCommit();1"); await sleep(200);
 await ev("document.getElementById('fab_table').click();1"); await sleep(300);
  ok("self-intersecting row flagged", (await ev("document.querySelectorAll('#volt table tr')[3].children[0].textContent")).includes("!"));
 ok("self-intersecting row has no volume", (await ev("document.querySelectorAll('#volt table tr')[3].children[4].textContent")).indexOf("\u2014") === 0);
  ok("total still 340 after bad region", (await ev("document.getElementById('volt_total').textContent")).trim().endsWith("340"));

 // unit ASSUMED when the file states none
 await ev("APP.doc.insunits=0;1"); await ev("document.getElementById('volt_close').click();document.getElementById('fab_table').click();1"); await sleep(300);
 ok("unit line is ASSUMED when insunits is 0", (await ev("document.getElementById('volt_unit').textContent")).includes("ASSUMED"));

 // CSV export
 await ev("window.__csv=null;dl=(n2,t2,m2)=>{window.__csv=t2;return true};1");
 await ev("document.getElementById('volt_export').click();1"); await sleep(150);
 const csv = await ev("window.__csv");
 ok("CSV export produced content", typeof csv === "string" && csv.length > 0);
 if (typeof csv === "string" && csv.length > 0) {
 ok("CSV has header", /^item,area,height,volume,deducted,count,type,actual/.test(csv));
 ok("CSV row 1 is 1,100,2,200,10,1,add,190", csv.split("\n")[1] === "1,100,2,200,10,1,add,190");
 ok("CSV row 2 is 2,50,3,150,0,1,add,150", csv.split("\n")[2] === "2,50,3,150,0,1,add,150");
 ok("CSV total row is volumes 350, deducted 10, actual 340", csv.split("\n").pop() === "total,,,350,10,,,340");
 }

 // invalid height/deduction inputs: shown "-", excluded from the total and the CSV
 const setR1 = (h, d) => ev("(()=>{const q=document.querySelectorAll('#volt table tr')[1].querySelectorAll('input');q[0].value='" + h + "';q[0].dispatchEvent(new Event('input'));q[1].value='" + d + "';q[1].dispatchEvent(new Event('input'));})();1");
 await setR1("2", "500"); await sleep(150);
 /* 0.31.203 (his decision, item 7): a deduction larger than the volume is shown as a negative actual with a warning, never clamped or hidden. */
 ok("deduction 500 > volume 200 shows a negative actual with a warning", (await ev("document.querySelectorAll('#volt table tr')[1].children[4].textContent")).indexOf("300") > 0)
 ok("deduction-over-volume note is visible", (await ev("document.querySelectorAll('#volt table tr')[1].children[4].textContent")).indexOf("\u26a0") > 0);
 ok("total carries the negative net (-150)", (await ev("document.getElementById('volt_total').textContent")).indexOf("-150") > 0);
 await setR1("2", "-50"); await sleep(150);
 ok("a negative inner deduction counts as zero, the row stays a number", (await ev("document.querySelectorAll('#volt table tr')[1].children[4].textContent")).trim() === "200");
 ok("total 350 when the negative deduction counts as zero", (await ev("document.getElementById('volt_total').textContent")).trim().endsWith("350"));
 await setR1("1e308", ""); await sleep(150);
 ok("height 1e308 (volume overflows) marks the row incomplete", (await ev("document.querySelectorAll('#volt table tr')[1].children[4].textContent")).indexOf("\u2014") === 0);
 ok("total stays a number when a row overflows", /[0-9]$/.test(String(await ev("document.getElementById('volt_total').textContent")).trim()));
 await setR1("", ""); await sleep(150);
 ok("empty height marks the row incomplete", (await ev("document.querySelectorAll('#volt table tr')[1].children[4].textContent")).indexOf("\u2014") === 0);
 await ev("volH[1]='abc';volRecalc(document.querySelector('#volt table'),volRows());1"); await sleep(100);
 ok("pasted text height marks the row incomplete", (await ev("document.querySelectorAll('#volt table tr')[1].children[4].textContent")).indexOf("\u2014") === 0);
 ok("volOf rejects an unchecked region (si -1)", await ev("volH[99]='2';volD[99]='';typeof volOf==='function'&&volOf({n:99,area:100,si:-1})===null"));
 ok("an infinite deduction counts as zero, not as a broken row", await ev("volH[99]='2';volD[99]='Infinity';typeof volOf==='function'&&volOf({n:99,area:100,si:0})===200"));
 ok("volOf computes 190 for 100x2-10", await ev("volH[99]='2';volD[99]='10';typeof volOf==='function'&&volOf({n:99,area:100,si:0})===190"));
 await setR1("2", "500"); await sleep(150);
 await ev("window.__csv=null;document.getElementById('volt_export').click();1"); await sleep(150);
 const csv2 = await ev("window.__csv");
 /* 0.31.202 (his decision): the CSV now carries the same columns as the table - item, area, height, volume, deducted,
    count, type, actual - and the total row repeats volumes, deducted and actual. The intent of these two checks is
    unchanged: an impossible row is marked INVALID and stays out of the total. */
 ok("CSV writes the negative actual as a number", typeof csv2 === "string" && csv2.split("\n")[1] === "1,100,2,200,500,1,add,-300");
 ok("CSV total carries volumes, deducted and the negative net", typeof csv2 === "string" && csv2.split("\n").pop() === "total,,,350,500,,,-150");

 // share image: PNG bytes through the Android bridge stub, then shareLast
 await ev("window.__ft=[];const ofill=CanvasRenderingContext2D.prototype.fillText;CanvasRenderingContext2D.prototype.fillText=function(t2,x2,y2,m2){window.__ft.push(String(t2));return ofill.call(this,t2,x2,y2,m2)};1");
 await ev("window.__sh=null;window.__NOSIGN=1;window.AndroidBridge={saveB64:(n2,b2)=>{window.__sh={n:n2,b:b2.length,png:b2.slice(0,16)};return 'saved to /x/'+n2},shareLast:n2=>{window.__shShare=n2;return 'share sheet requested'}};1");
 await ev("document.getElementById('volt_share').click();1"); await sleep(300);
 const sh = JSON.parse(await ev("JSON.stringify(window.__sh)"));
 ok("share saved volumes.png through saveB64", sh && sh.n === "volumes.png");
 ok("share payload is a real PNG (magic bytes)", sh && sh.png.indexOf("iVBORw0KGgo") === 0);
 ok("share image has content", sh && sh.b > 4000);
 ok("share sheet requested for volumes.png", (await ev("window.__shShare")) === "volumes.png");
 const ft = JSON.parse(await ev("JSON.stringify(window.__ft)"));
 ok("share image draws '-' for the invalid row", ft.includes("-"));
 ok("share image draws the valid volume 150", ft.includes("150"));
 ok("share image draws the figures it is given", ft.filter(x => /^[0-9]/.test(x)).length >= 2);

 /* 0.31.202 (his decision): the type of a region is chosen in the tool bar BEFORE the pick - «حجوم» or «خصومات» -
    and the row keeps it. This drives the two real buttons and the real adopt path, not the storage. */
 await ev("document.getElementById('volt_close').click();1"); await sleep(100);
 await ev("APP.setTool('VOL');1"); await sleep(150); await ev("(()=>{if(!document.getElementById('fab_voladd'))buildFab();return 1})()"); await sleep(200);
 ok("the volume tool offers both modes", (await ev("(document.getElementById('fab_voladd')||{}).textContent")) === (await ev("t('volKindAdd')")) && (await ev("(document.getElementById('fab_volded')||{}).textContent")) === (await ev("t('volKindDed')")));
 ok("the mode starts on volumes", (await ev("volKind")) === "add");
 await ev("document.getElementById('fab_volded').click();1"); await sleep(120);
 ok("«خصومات» switches the mode and says so in the bar", (await ev("volKind")) === "ded" && (await ev("document.getElementById('msg').textContent")).includes(await ev("t('volKindDed')")));
 await ev("(()=>{doc.pline([[80,0],[90,0],[90,5],[80,5]],true);volAdopt(doc.ents.filter(x=>x.t==='PLINE').pop());return 1})()"); await sleep(200);
 ok("a region picked in «خصومات» is stored as a deduction with count 1", (await ev("JSON.stringify([volK[volSeq],volC[volSeq]])")) === '["ded",1]');
 await ev("document.getElementById('fab_voladd').click();1"); await sleep(120);
 ok("«حجوم» switches it back", (await ev("volKind")) === "add");
 await ev("(()=>{doc.pline([[60,0],[70,0],[70,5],[60,5]],true);const e=doc.ents.filter(x=>x.t==='PLINE').pop();volAdopt(e);return 1})()"); await sleep(200);
 ok("a region picked in «حجوم» is stored as an addition", (await ev("volK[volSeq]")) === "add");
 log.push("page-error: " + await ev("window.__err"));
 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})().catch(e => { console.error(e); process.exit(1) });
