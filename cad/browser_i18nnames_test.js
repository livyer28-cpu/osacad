// RC179: country and room names come from the dictionary (Fakhry's 26 keys + the rooms the plan needs), the
// performance screen is gone from the UI, and the plan/report text follows the app language.
const { spawn } = require("child_process");
const PROF = "/tmp/prof_i18nnames__"+process.pid + Date.now(), URL = "file://" + __dirname + "/cad.html", sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21031", "--user-data-dir=" + PROF, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21031/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; return r.exceptionDetails ? "EXC:" + (r.exceptionDetails.exception && r.exceptionDetails.exception.description || "").slice(0, 160) : r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable"); await send("Emulation.setDeviceMetricsOverride", { width: 412, height: 860, deviceScaleFactor: 2, mobile: true });
 await send("Page.navigate", { url: URL }); await sleep(1500);
 await E("localStorage.clear();localStorage.setItem('osacad_demo_done','1');localStorage.setItem('osacad_profile',JSON.stringify({asked:1}));localStorage.setItem('osacad_coach_v1','1');localStorage.setItem('osacad_tour_v1','1')");
 await send("Page.navigate", { url: URL }); await sleep(1600);
 await E("__lz('trades');__lz('tradesui');1");

 const KEYS = ["country_eg","country_ly","country_sa","country_ae","country_jo","country_dz","country_tn","country_ma","country_sd","country_iq","country_kw","country_qa","country_om","country_tr","country_us","country_gb","country_eu","country_other","room_living","room_kitchen","room_dining","room_guest","room_bath","room_study","fwW","fwH"];
 const r = await E(`(()=>{const K=${JSON.stringify(KEYS)};const out={};["ar","en","fr"].forEach(l=>{const m=[];K.forEach(k=>{const v=(I18N[l]||{})[k];if(v==null||v===k)m.push(k)});out[l]=m});return JSON.stringify(out)})()`);
 const miss = JSON.parse(r);
 for (const l of ["ar","en","fr"]) ok("26 keys present in " + l + (miss[l].length ? " missing: " + miss[l].slice(0,6).join(",") : ""), miss[l].length === 0);
 ok("country_eu Arabic says the Eurocode", (await E(`I18N.ar.country_eu`)).includes("الأوروكود"));
 ok("country_eu English and French keep Eurocodes", (await E(`I18N.en.country_eu`)).includes("Eurocodes") && (await E(`I18N.fr.country_eu`)).includes("Eurocodes"));
 ok("no country value is left as the Latin id in ar", (await E(`["country_eg","country_ly","country_sa","country_ae","country_jo","country_dz","country_tn","country_ma","country_sd","country_iq","country_kw","country_qa","country_om","country_tr","country_us","country_gb"].every(k=>/[\\u0600-\\u06ff]/.test(I18N.ar[k]))`)) === true);
 ok("no room value is left Latin in ar", (await E(`["room_living","room_kitchen","room_dining","room_guest","room_bath","room_study","room_bedroom"].every(k=>/[\\u0600-\\u06ff]/.test(I18N.ar[k]))`)) === true);

 // the wizard shows Arabic labels while the stored value stays the engine id
 await E('setLang("ar")');
 await E("openWizard();1"); await sleep(800);
 const opts = await E("(()=>{const s=document.getElementById('w_country');return s?JSON.stringify({vals:[...s.options].map(o=>o.value).slice(0,4),txt:[...s.options].map(o=>o.textContent).slice(0,4)})||'' :'NO'})()");
 const O = opts === "NO" ? null : JSON.parse(opts);
 ok("wizard country select exists", !!O);
 if (O) { ok("country options show Arabic", /[\u0600-\u06ff]/.test(O.txt.join(" "))); ok("country option values stay the engine ids", O.vals[0] === "Egypt" && O.vals[2] === "Saudi Arabia"); }

 // the plan text follows the language
 const TAGS = ["Living room","Family room","Hall / stair","Master bedroom","En-suite","Walk-in wardrobe","Family bathroom","Store","WC","Utility","Pantry","Landing","Study / lounge","Bedroom 3","Dining","Kitchen"];
 const r2 = await E(`(()=>{const T=${JSON.stringify(["Living room","Family room","Hall / stair","Master bedroom","En-suite","Walk-in wardrobe","Family bathroom","Store","WC","Utility","Pantry","Landing","Study / lounge","Bedroom 3","Dining","Kitchen"])};const out={};["ar","en","fr"].forEach(l=>{setLang(l);out[l]=T.map(x=>dispText(x))});setLang("ar");return JSON.stringify(out)})()`);
 const D = JSON.parse(r2);
 ok("villa plan tags print in Arabic (" + D.ar.slice(0,4).join(" / ") + ")", D.ar.every(x=>/[\u0600-\u06ff]/.test(x)));
 ok("villa plan tags print in English and French too", D.en.every(x=>/^[A-Za-z]/.test(x)) && D.fr.every(x=>/^[A-Za-zÉéûèà]/.test(x)));
 ok("numbered bedroom keeps its number", D.ar.indexOf("غرفة نوم 3") >= 0 && D.en.indexOf("Bedroom 3") >= 0);
 const stored = await E("JSON.stringify(doc.ents.filter(e=>e.t==='TEXT').map(e=>e.s).filter(x=>/^(Living room|Family room|Kitchen)$/.test(x)).slice(0,3))");
 ok("the stored plan tag is not rewritten (display only)", (await E("VILLA_PLAN.floors[0].rooms.map(r=>r.name).indexOf(\"Living room\") >= 0")) === true);

 // the perf screen is gone
 await E("document.getElementById('rpp')&&document.getElementById('rpp').remove();document.querySelectorAll('.wiz,#wiz').forEach(e=>e.remove());1");
 await E("document.getElementById('cmd').value='PERF';document.getElementById('run').click();1"); await sleep(300);
 ok("typing PERF opens nothing", (await E("!document.getElementById('perfp') && !document.getElementById('perftx')")) === true);
 ok("no openPerf function is left", (await E("typeof openPerf")) === "undefined" && (await E("typeof window.__openPerf")) === "undefined");
 ok("no performance button in the settings panel", (await E("!document.getElementById('set_perf') && !document.getElementById('set_perf_btn')")) === true);

 // the formwork board labels come from the dictionary
 await E("__lz('tradesui');1");
 const fw = await E(`(()=>{try{openFormwork&&openFormwork();const a=[...document.querySelectorAll('label span')].map(x=>x.textContent);const w=a.filter(x=>/عرض اللوح|ارتفاع اللوح/.test(x));const lat=a.filter(x=>/^(W|H) \\(mm\\)$/.test(x));return JSON.stringify({ar:w.length,lat:lat.length})}catch(e){return "EXC:"+e.message}})()`);
 ok("formwork board labels come from the dictionary", typeof fw === "string" && fw[0] === "{" && JSON.parse(fw).ar === 2 && JSON.parse(fw).lat === 0, );

 console.log(log.join("\n")); ch.kill(); process.exit(process.exitCode || 0);
})();
