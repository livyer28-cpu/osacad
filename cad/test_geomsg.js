// 0.31.189: geomod.js refuses in Arabic sentences. The app must show them in all three languages and
// must not leave a Latin word inside an Arabic sentence (Fakhri's rule), so every engine refusal needs
// an entry in geomsg.js. This test reads the engine source itself, so a new refusal added there fails here.
const fs = require("fs"), G = require("./geomsg.js");
let f = 0; const ok = (c, m) => { if (!c) { f++; console.log("FAIL", m); } else console.log("PASS", m); };
const src = fs.readFileSync(__dirname + "/geomod.js", "utf8");
const msgs = [...new Set([...src.matchAll(/fail\("([^"]*)"/g)].map(m => m[1]))];
ok(msgs.length >= 40, "the engine has " + msgs.length + " refusal sentences");
const missing = msgs.filter(m => !G.why(m));
ok(!missing.length, "every engine refusal has English and French wording" + (missing.length ? ": missing " + missing.length + " e.g. " + missing[0] : ""));
const badLang = Object.keys(G.table).filter(k => { const v = G.table[k]; return !v || v.length !== 2 || !v[0] || !v[1] || /[\u0600-\u06FF]/.test(v[0] + v[1]); });
ok(!badLang.length, "no English or French line carries Arabic" + (badLang.length ? ": " + badLang[0] : ""));
const latin = msgs.map(m => G.ar(m)).filter(s => /[A-Za-z]/.test(s));
ok(!latin.length, "no Latin word is left in the Arabic line" + (latin.length ? ": " + latin[0] : ""));
ok(G.why("تعذر حساب bulge الضلع 2")[0] === "the bulge of side 2", "a refusal that carries a number keeps it in English");
ok(G.why("تعذر إيجاد تقاطع بين ضلعي الأوفست المتتاليين عند الرأس 4")[1].endsWith("sommet 4"), "the same in French");
ok(G.why("رسالة غير معروفة") === null, "an unknown sentence is left to the normal error map");
ok(G.ar("القص مدعوم للخط LINE وللقوس ARC فقط.") === "القص مدعوم للخط وللقوس فقط.", "LINE and ARC leave the Arabic line: " + G.ar("القص مدعوم للخط LINE وللقوس ARC فقط."));
ok(G.ar("الفيلت يجعل الخط صفري الطول.") === "التقويس يجعل الخط صفري الطول.", "the app's own word for FILLET: " + G.ar("الفيلت يجعل الخط صفري الطول."));
ok(G.ar("نوع الكيان غير مدعوم في الأوفست.") === "نوع الكيان غير مدعوم في الإزاحة.", "the app's own word for OFFSET: " + G.ar("نوع الكيان غير مدعوم في الأوفست."));
process.exit(f ? 1 : 0);
