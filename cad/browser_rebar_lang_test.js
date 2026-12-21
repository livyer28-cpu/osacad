// 0.31.198 (Osama, 2026-12-16): the cutting table's offcut columns read «العُقَد» (knots), which is the wrong word
// for what is left after a cut; they read «البقايا» now. The expected header text follows, the check is unchanged.
// Two things Fakhry's review asked for, checked on the real screen:
//  - the rebar result must not print English sentences inside an Arabic screen (the kerf note and the "not optimal"
//    note were the module's English strings), and it must show a total per level when every level is shown;
//  - the same run produces the screenshots he asked for (412x860, Arabic, top and scrolled).
const { spawn } = require("child_process"), fs = require("fs");
const PROF = "/tmp/prof_rblang_" + process.pid, SHOT = process.env.SHOTDIR || "/tmp/";
fs.rmSync(PROF, { recursive: true, force: true });
const URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
const RB = { rows: [{ mark: "B1", level: "الأرضي", member: "كمرة", dia: "12", count: "8", cut: "5.4" },
                    { mark: "B2", level: "الأرضي", member: "بلاطة", dia: "16", count: "6", cut: "4.2" },
                    { mark: "C1", level: "الأول", member: "عمود", dia: "20", count: "4", cut: "7.1" }],
             stock: "12", kerf: "0.02", minOff: "1", lvl: "" };
const FW = { rows: [{ mark: "S1", type: "slab", level: "الأرضي", area: "42.5" },
                    { mark: "K1", type: "beam", level: "الأرضي", count: "6", length: "5.5", width: "0.3", side: "0.6" },
                    { mark: "CO1", type: "column", level: "الأول", count: "8", b: "0.4", h: "0.6", height: "3.2" }],
           pw: "1220", ph: "2440", unit: "m" };
(async () => {
  const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21071", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
  let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21071/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break; } catch (e) { await sleep(250) } }
  await new Promise(r => ws.onopen = r); let id = 0; const pend = {};
  ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
  const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
  const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; if (r.exceptionDetails) return "EXC:" + JSON.stringify(r.exceptionDetails.exception && r.exceptionDetails.exception.description); return r.result.value };
  await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 1, mobile: true });
  const shot = async n => { const r = await send("Page.captureScreenshot", { format: "png" }); fs.writeFileSync(SHOT + n, Buffer.from(r.result.data, "base64")); };
  const log = [], ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
  await send("Page.navigate", { url: URL }); await sleep(1000);
  await E("localStorage.clear();localStorage.setItem('osacad_profile',JSON.stringify({asked:1,role:'civil'}));localStorage.setItem('osacad_tour_v1','1');localStorage.setItem('osacad_rebar'," + JSON.stringify(JSON.stringify(RB)) + ");localStorage.setItem('osacad_formwork'," + JSON.stringify(JSON.stringify(FW)) + ");1");
  await send("Page.navigate", { url: URL }); await sleep(900);
  await E("(()=>{const st=document.createElement('style');st.textContent='#tourcard,#tourring,#coach,.tourcard{display:none !important}';document.head.appendChild(st);try{window.__tour&&window.__tour.stop()}catch(e){};1})()");
  await E('setLang("ar")'); await E("try{window.__tour&&window.__tour.stop()}catch(e){};document.querySelectorAll('#tourcard,#tourring,.tourcard').forEach(e=>e.remove());1"); await sleep(200);
  await E("APP.doc.addLevel('الأرضي',0);APP.doc.addLevel('الأول',3.2);1");

  // ---- 1) rebar
  await E("ACT.rebar();1"); await sleep(500);
  await E("(()=>{const b=[...document.querySelectorAll('#wiz button')].find(x=>x.textContent.trim()===t('rb_calc'));b.click()})()"); await sleep(500);
  const rbOut = await E("(document.querySelector('#wiz .werr')||{textContent:''}).textContent");
  ok("the rebar result is printed", rbOut.length > 80);
  ok("the cut-allowance note is Arabic, not the module's English sentence", /سماح القص/.test(rbOut) && !/Every piece consumes/.test(rbOut));
  ok("the 'not optimal' note is Arabic", /تقريبي/.test(rbOut) && !/heuristic/.test(rbOut));
  ok("a total per level is shown when every level is shown", /المجموع لكل منسوب/.test(rbOut) && /الأرضي/.test(rbOut) && /الأول/.test(rbOut));
  { const MARKS = /CO1|B1|B2|C1|S1|K1/g;
    const clean = rbOut.replace(MARKS, " ").replace(/\bd\d+/g, "").replace(/\b(m|mm|m2|kg)\b/g, "").replace(/[-+]?\d+(\.\d+)?/g, "").replace(/[%×(),.:;!+\-]/g, " ");
    const lat = clean.match(/[A-Za-z]{2,}/g) || [];
    ok("no English word reaches the user in the Arabic result (" + (lat.join(", ") || "none") + ")", lat.length === 0); }
  // the result is a real table, every value in its own cell, and no cell mixes Arabic with Latin
  { const tb = JSON.parse(await E("JSON.stringify([...document.querySelectorAll('#rb_res table')].map(t=>({head:[...t.querySelectorAll('th')].map(x=>x.textContent),rows:t.querySelectorAll('tbody tr').length})))"));
    ok("the rebar result is drawn as tables, not a text block", tb.length >= 3 && tb.every(x => x.head.length >= 2 && x.rows >= 1));
    { const fit = JSON.parse(await E("JSON.stringify((()=>{const t=document.querySelector('#rb_res table'),w=t.parentElement;return {sw:t.scrollWidth,cw:w.clientWidth}})())"));
      ok("the items table fits the phone width with its weight column visible (" + fit.sw + " <= " + fit.cw + ")", fit.sw <= fit.cw + 1);
      const w = JSON.parse(await E("JSON.stringify([...document.querySelectorAll('#rb_res table')][0].querySelectorAll('tbody tr'))".replace('JSON.stringify([...document.querySelectorAll(\'#rb_res table\')][0].querySelectorAll(\'tbody tr\'))', 'JSON.stringify([...[...document.querySelectorAll(\'#rb_res table\')][0].querySelectorAll(\'tbody tr\')].map(tr=>[...tr.children].map(c=>c.textContent)))')));
      ok("every row of the items table carries its own weight (" + w.map(r => r[r.length - 1]).join(", ") + ")", w.length === 3 && w.every(r => /^[0-9]+(\.[0-9]+)?$/.test(r[r.length - 1]))); }
    const cut = tb[tb.length - 1];
    ok("the cutting table has its own column per value (" + cut.head.join(" | ") + ")", cut.head.length === 10 && cut.head.includes("سماح القص (م)") && cut.head.includes("بقايا غير صالحة (م)") && cut.head.includes("الهالك (م)") && cut.head.includes("الهالك (٪)") && cut.head.includes("إجمالي غير المستخدم (م)"));
    const mixed = JSON.parse(await E("JSON.stringify([...document.querySelectorAll('#rb_res td')].map(td=>td.textContent).filter(x=>/[\\u0600-\\u06FF]/.test(x)&&/[A-Za-z]/.test(x)))"));
    ok("no cell mixes Arabic and Latin (" + mixed.join(" / ") + ")", mixed.length === 0);
    const bad = JSON.parse(await E("JSON.stringify([...document.querySelectorAll('#rb_res td')].map(td=>td.textContent).filter(x=>/^[0-9.]+\\s*[A-Za-z]/.test(x)))"));
    ok("no cell glues a number to a Latin unit (" + bad.join(" / ") + ")", bad.length === 0); }
  await E("document.getElementById('wiz').scrollTop=0;1"); await sleep(200); await shot("rebar-ar-top.png");
  await E("(()=>{const w=document.getElementById('wiz'),o=document.querySelector('#wiz .werr');w.scrollTop=Math.max(0,o.offsetTop-120)})()"); await sleep(300); await shot("rebar-ar-result.png");
  // the modules' own error and warning sentences must not reach an Arabic screen either
  await E("(()=>{const W=document.getElementById('wiz');const sc=[...document.querySelectorAll('#rb_res .wtabscroll')];const last=sc[sc.length-1];if(last){W.scrollTop=Math.max(0,last.offsetTop-260);last.scrollLeft=-last.scrollWidth;}})()"); await sleep(300); await shot("rebar-ar-loss.png");
  await E("(document.getElementById('wiz')||{remove(){}}).remove();1");
  await E("localStorage.setItem('osacad_rebar',JSON.stringify({rows:[{mark:'',level:'',member:'',dia:'7',count:'2.5',cut:'0'},{mark:'X',level:'',dia:'12',count:'1',cut:'200'}],stock:'',kerf:'0.5',minOff:'',lvl:''}));1");
  await send("Page.navigate", { url: URL }); await sleep(800);
  await E('setLang("ar")'); await E("try{window.__tour&&window.__tour.stop()}catch(e){};1");
  await E("(()=>{const st=document.createElement('style');st.textContent='#tourcard,#tourring,#coach{display:none !important}';document.head.appendChild(st);1})()");
  await E("ACT.rebar();1"); await sleep(400);
  await E("(()=>{const b=[...document.querySelectorAll('#wiz button')].find(x=>x.textContent.trim()===t('rb_calc'));b.click()})()"); await sleep(400);
  const errOut = await E("(document.querySelector('#wiz .werr')||{textContent:''}).textContent");
  ok("the invalid input really produced errors", errOut.length > 40);
  { const lat = (errOut.replace(/\b(m|mm|m2|kg)\b/g, "").replace(/[0-9.,%×()\-+]/g, " ").match(/[A-Za-z]{3,}/g) || []);
    ok("no English sentence reaches the user in the Arabic error list (" + (lat.join(", ") || "none") + ")", lat.length === 0); }
  await E("(document.getElementById('wiz')||{remove(){}}).remove();1");


  // ---- 2) formwork
  await E("ACT.formwork();1"); await sleep(500);
  await E("(()=>{const b=[...document.querySelectorAll('#wiz button')].find(x=>/احسب|Calculate|Calculer/.test(x.textContent));if(b)b.click()})()"); await sleep(500);
  const fwOut = await E("(document.querySelector('#wiz .werr')||{textContent:''}).textContent");
  ok("the formwork result is printed", fwOut.length > 60);
  { const clean = fwOut.replace(/CO1|B1|B2|C1|S1|K1/g, " ").replace(/\b(m|mm|m2|kg|pcs)\b/g, "").replace(/[-+]?\d+(\.\d+)?/g, "").replace(/[%×(),.:;!+\-]/g, " ");
    const lat = clean.match(/[A-Za-z]{2,}/g) || [];
    ok("no English word reaches the user in the Arabic formwork result (" + (lat.join(", ") || "none") + ")", lat.length === 0); }
  await E("document.getElementById('wiz').scrollTop=0;1"); await sleep(200); await shot("formwork-ar-top.png");
  await E("(()=>{const w=document.getElementById('wiz'),o=document.querySelector('#wiz .werr');w.scrollTop=Math.max(0,o.offsetTop-120)})()"); await sleep(300); await shot("formwork-ar-result.png");

  console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
