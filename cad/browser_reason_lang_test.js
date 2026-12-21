// RC179: every reason the import screens can show is a dictionary value in Arabic, not an English sentence.
// Scans the reason literals the importer emits, and the same strings as the details list renders them.
const { spawn } = require("child_process"); const fs = require("fs");
const SRC = fs.readFileSync(__dirname + "/dwgimport.js", "utf8");
// a literal that ends with "(", ": " or a space is a prefix the importer concatenates, never shown alone
const REASONS = [...new Set([...SRC.matchAll(/why:\s*"([^"]+)"/g)].map(m => m[1]))].filter(w => !/[(:\s]$/.test(w));
const ALLOW = /^(SOLID|ANSI\d*|DASHED|HIDDEN|DOT|STANDARD|R1[0-9]|R200\d|DXF|DWG|MTEXT|LWPOLYLINE|POLYLINE|VERTEX|SEQEND|SPLINE|HATCH|INSERT|DIMENSION|ACAD|AcDb\w*)$/;
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21037", "--user-data-dir=/tmp/prof_reasonlang__" + process.pid, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21037/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; return r.exceptionDetails ? "EXC" : r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable"); await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(1500);
 const latin = async lang => JSON.parse(await E(`(()=>{setLang("${lang}");const out=[];${JSON.stringify(REASONS)}.forEach(w=>{const r=trReason(w);const left=String(r).replace(/[A-Za-z]+/g,m=>/^(SOLID|ANSI\\d*|DASHED|HIDDEN|DOT|STANDARD|R1[0-9]|R200\\d|DXF|DWG|MTEXT|LWPOLYLINE|POLYLINE|VERTEX|SEQEND|SPLINE|HATCH|INSERT|DIMENSION|ACAD|AcDb\\w*)$/.test(m)?"":m);if(/[A-Za-z]{3,}/.test(left))out.push([w,r])});return JSON.stringify(out)})()`));
 const ar = await latin("ar");
 ok("every importer reason reads in Arabic (" + REASONS.length + " checked" + (ar.length ? ", still Latin: " + ar.slice(0, 4).map(x => x[1]).join(" | ") : "") + ")", ar.length === 0);
 const fr = JSON.parse(await E(`(()=>{setLang("fr");const out=[];${JSON.stringify(REASONS)}.forEach(w=>{if(trReason(w)===w)out.push(w)});return JSON.stringify(out)})()`));
 ok("every importer reason is translated in French (" + fr.length + " left as the English source)", fr.length === 0);
 console.log(log.join("\n"));
 if (ar.length) console.log("AR LEFT: " + JSON.stringify(ar, null, 0).slice(0, 1500));
 ch.kill(); process.exit(process.exitCode || 0);
})();
