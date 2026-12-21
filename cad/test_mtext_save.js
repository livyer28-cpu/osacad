// Long text must not go out as one DXF TEXT string (255-character limit):
// it is written as MTEXT with every code-3 chunk before the final code 1.
const C = require("./cadcore.js");
let fail = 0;
const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) fail++; };
const pairs = t => { const L = t.replace(/\r/g, "").split("\n"), out = []; for (let i = 0; i + 1 < L.length; i += 2) out.push([L[i].trim(), L[i + 1]]); return out; };

const long = "نص طويل جدا ".repeat(40);           // 520 characters of Arabic
const d = new C.Doc();
d.ents.push({ id: 1, t: "TEXT", p: [10, 20], h: 2.5, s: long, layer: "0" });
d.ents.push({ id: 2, t: "TEXT", p: [10, 30], h: 2.5, s: "قصير", layer: "0" });
const dxf = C.toDXF(d);
const P = pairs(dxf);
const types = P.filter(p => p[0] === "0").map(p => p[1]);
ok("long text is written as MTEXT", types.includes("MTEXT"));
ok("short text stays a TEXT entity", types.includes("TEXT"));
ok("MTEXT carries the AcDbMText subclass marker", P.some(p => p[0] === "100" && p[1] === "AcDbMText"));

const start = P.findIndex(p => p[0] === "0" && p[1] === "MTEXT");
let end = start + 1; while (end < P.length && P[end][0] !== "0") end++;
const mt = P.slice(start, end);
const c3 = mt.filter(p => p[0] === "3").map(p => p[1]);
const c1 = mt.filter(p => p[0] === "1").map(p => p[1]);
ok("MTEXT has chunk codes 3 and a final 1", c3.length > 0 && c1.length === 1);
const last3 = mt.map(p => p[0]).lastIndexOf("3");
const idx1 = mt.map(p => p[0]).indexOf("1");
ok("every code 3 comes before the final code 1", last3 >= 0 && idx1 > last3);
const unesc = t => t.replace(/\\U\+([0-9A-Fa-f]{4})/g, (m, h) => String.fromCharCode(parseInt(h, 16)));
ok("the chunks rebuild the original text exactly", unesc(c3.concat(c1).join("")) === long);
ok("no chunk exceeds 250 characters", c3.concat(c1).every(s => s.length <= 250));
ok("MTEXT keeps the insertion point and height", mt.some(p => p[0] === "10" && +p[1] === 10) && mt.some(p => p[0] === "40" && +p[1] === 2.5));

// the file still opens and the long text comes back intact
const back = C.loadDXF(dxf);
const bd = back.doc || back;
const rawTxt = JSON.stringify(bd.raw || []) + JSON.stringify(bd.ents);
ok("the written file keeps the long text (as a kept MTEXT record)", /\\U\+0646/.test(rawTxt) || rawTxt.includes("نص طويل جدا"));
ok("our own reader reports the MTEXT as kept verbatim, not silently dropped", JSON.stringify(bd.loss || back.loss || []).includes("MTEXT"));
process.exit(fail ? 1 : 0);
