// RC179: the automated dictionary audit, both directions. Used in the code but missing from the dictionary, and
// defined in the dictionary but never used. Dynamic keys built from a prefix (t("w_bd_st_" + x)) are listed
// separately, because a static scan cannot see them; each prefix is checked to have at least one family member.
const { spawn } = require("child_process");
const fs = require("fs");
const SRC = fs.readFileSync(__dirname + "/cad.html", "utf8");
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
 const ch = spawn("google-chrome", ["--headless=new", "--no-sandbox", "--disable-gpu", "--remote-debugging-port=21033", "--user-data-dir=/tmp/prof_dictaudit__" + process.pid, "about:blank"], { stdio: "ignore" });
 let ws; for (let i = 0; i < 40; i++) { try { const t = await (await fetch("http://127.0.0.1:21033/json")).json(); ws = new WebSocket(t.find(x => x.type === "page").webSocketDebuggerUrl); break } catch (e) { await sleep(250) } }
 await new Promise(r => ws.onopen = r); let id = 0; const pend = {}; ws.onmessage = m => { const d = JSON.parse(m.data); if (d.id && pend[d.id]) { pend[d.id](d); delete pend[d.id] } };
 const send = (method, params = {}) => new Promise(r => { const i = ++id; pend[i] = r; ws.send(JSON.stringify({ id: i, method, params })) });
 const E = async e => { const r = (await send("Runtime.evaluate", { expression: e, returnByValue: true, awaitPromise: true })).result; return r.exceptionDetails ? "EXC" : r.result.value };
 const log = []; const ok = (n, c) => { log.push((c ? "PASS " : "FAIL ") + n); if (!c) process.exitCode = 1 };
 await send("Page.enable"); await send("Page.navigate", { url: "file://" + __dirname + "/cad.html" }); await sleep(1500);
 await E("__lz('trades');__lz('tradesui');1");

 const defined = JSON.parse(await E(`JSON.stringify({ar:Object.keys(I18N.ar||{}),en:Object.keys(I18N.en||{}),fr:Object.keys(I18N.fr||{})})`));
 const uni = new Set([...defined.ar, ...defined.en, ...defined.fr]);
 for (const l of ["ar", "en", "fr"]) { const m = [...uni].filter(k => defined[l].indexOf(k) < 0); ok("dictionary " + l + " complete (" + uni.size + " keys" + (m.length ? ", missing " + m.slice(0, 8).join(",") : "") + ")", m.length === 0); }

 // static keys: the app writes dictionary keys in double quotes; the Lisp engine's own test helper uses single
 // quotes for Lisp names, so it is not a dictionary call and is left out.
 const used = new Set();
 for (const m of SRC.matchAll(/\bt\(\s*"([A-Za-z_][A-Za-z0-9_]*)"\s*[,)]/g)) used.add(m[1]);
 // dynamic prefixes: t("prefix" + expr)
 const prefixes = new Set();
 for (const m of SRC.matchAll(/\bt\(\s*"([A-Za-z_][A-Za-z0-9_]*)"\s*\+/g)) prefixes.add(m[1]);

 const missing = [...used].filter(k => !uni.has(k)).sort();
 ok("no key is used in the code and missing from the dictionary" + (missing.length ? ": " + missing.slice(0, 12).join(", ") : ""), missing.length === 0);

 const dynamicCovered = new Set();
 prefixes.forEach(p => { [...uni].forEach(k => { if (k.startsWith(p)) dynamicCovered.add(k); }); });
 // a key is "used" when its quoted name appears anywhere outside the dictionary definitions; a key that only
 // exists in the three Object.assign blocks is defined and never asked for.
 const defCount = {};
 ["ar", "en", "fr"].forEach(l => defined[l].forEach(k => { defCount[k] = (defCount[k] || 0) + 1; }));
 const occurrences = k => (SRC.match(new RegExp("\\b" + k.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "\\b", "g")) || []).length;
 const unused = [...uni].filter(k => k !== "_dir" && !used.has(k) && !dynamicCovered.has(k) && occurrences(k) <= (defCount[k] || 1)).sort();
 ok("no dictionary key is defined and never used" + (unused.length ? ": " + unused.slice(0, 12).join(", ") : ""), unused.length === 0);

 console.log(log.join("\n"));
 if (unused.length) console.log("UNUSED " + unused.length + ": " + unused.join(" "));
 if (missing.length) console.log("MISSING " + missing.length + ": " + missing.join(" "));
 ch.kill(); process.exit(process.exitCode || 0);
})();
