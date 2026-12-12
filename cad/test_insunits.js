// $INSUNITS must survive DXF open and save (found by an outside review: input 4 was saved as 6). No fixtures.
const C = require("./cadcore.js"); let pass = 0, fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? pass++ : fail++; };
const hdr = x => { const m = /\$INSUNITS\r?\n\s*70\r?\n\s*([^\r\n]+)/.exec(x); return m && m[1].trim(); };
const mk = iu => { const d = new C.Doc(); d.cmd("LINE 0,0 1,1"); if (iu !== undefined) d.insunits = iu; return C.toDXF(d); };
for (const iu of [0, 1, 2, 4, 5, 6, 14, 20]) { const x = mk(iu); ok(hdr(x) === String(iu), "written " + iu); const q = C.loadDXF(x); ok(q.insunits === iu, "loaded " + iu + " (got " + q.insunits + ")"); ok(hdr(C.toDXF(q)) === String(iu), "resaved " + iu + " unchanged"); const q2 = C.loadDXF(C.toDXF(q)); ok(q2.insunits === iu, "second round trip " + iu); }
ok(C.loadDXF(mk(undefined)).insunits === 6, "new drawing default metres (6) is kept as written");
const bare = mk(4).replace(/9\n\$INSUNITS\n70\n4\n/, ""); ok(hdr(bare) === null, "test file has no $INSUNITS"); ok(hdr(C.toDXF(C.loadDXF(bare))) === "0", "no $INSUNITS in the file: saved as 0 (unitless), not relabelled metres");
for (const bad of ["99", "-1", "abc", "4.5", ""]) { const x = mk(4).replace("\n4\n", "\n" + bad + "\n"); const q = C.loadDXF(x); ok(q.insunits === 0, "invalid value '" + bad + "' becomes 0, not a guess (got " + q.insunits + ")"); }
const crlf = mk(4).replace(/\n/g, "\r\n"); ok(C.loadDXF(crlf).insunits === 4, "CRLF file keeps 4");
console.log(fail ? "FAILED " + fail : "ALL PASS " + pass); process.exit(fail ? 1 : 0);
