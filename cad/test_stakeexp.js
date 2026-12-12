// RC55: stakeout export. The JS CSV (Doc.stakePoints + stakeCsv, used by the app screen) must equal the LISP routine's CSV lines (osa:csv-lines in OSACAD_stakeout_export.lsp, run in the OSACAD LISP engine).
const fs = require("fs"), CAD = require("./cadcore.js"), L = require("./lisp.js");
let bad = 0, n = 0; const ok = (nm, c) => { n++; if (!c) { bad++; console.log("FAIL " + nm); } else console.log("PASS " + nm); };
const d = new CAD.Doc();
d.add({ t: "PLINE", pts: [[100.5, 200.25], [110, 200.25], [110, 210.125]], closed: false, layer: "SITE" });
d.add({ t: "PLINE", pts: [[1, 2], [3, 4]], closed: false, layer: "=BAD,\"L\"", z: 12.5 });
d.add({ t: "INSERT", name: "PEG", p: [5, 6], layer: "0", s: 1, r: 0 });
d.add({ t: "LINE", a: [0, 0], b: [1, 1], layer: "0" });
const rows = d.stakePoints(null, {}); ok("rows: 3+2 polyline vertices + 1 insert = 6", rows.length === 6);
ok("LINE contributes nothing", rows.every(r => r.src === "PLINE" || r.src === "INSERT"));
ok("only the selected ids when given", d.stakePoints([d.ents[2].id], {}).length === 1);
ok("pl:false drops polyline vertices", d.stakePoints(null, { pl: false }).length === 1);
ok("elevation null where none, 12.5 where set", rows[0].z === null && rows[3].z === 12.5);
for (const [o, u, s] of [["EN", "m", 1], ["NE", "ft", 100]]) {
  const r = CAD.stakeCsv(rows, { order: o, unit: u, start: s }); ok("csv " + o + " ok", !!r.text);
  const lines = r.text.replace(/\n$/, "").split("\n");
  const q = x => x.replace(/\\/g, "\\\\").replace(/"/g, '\\"');
  const lrows = rows.map(r => "(list " + r.x + " " + r.y + " " + (r.z == null ? "nil" : r.z) + ' "' + q(r.desc) + '" "' + (r.src === "PLINE" ? "PL" : "INS") + '")').join(" ");
  const I = L.create({ line() { }, circle() { }, pline() { }, text() { }, cmd() { } });
  const src = fs.readFileSync(__dirname + "/OSACAD_stakeout_export.lsp", "utf8").split("\n").filter(l => !/^\(princ/.test(l) && !/^\s*\(defun C:STAKEEXPORT/.test(l));
  // drop the C:STAKEEXPORT body (needs a drawing + file I/O); the pure functions above it are what is compared
  const cut = fs.readFileSync(__dirname + "/OSACAD_stakeout_export.lsp", "utf8"); const body = cut.slice(0, cut.indexOf("(defun C:STAKEEXPORT"));
  let got; try { I.eval(body); got = I.eval('(osa:csv-lines (list ' + lrows + ') "' + o + '" "' + u + '" ' + s + ')'); } catch (e) { got = "ERR " + e.message; }
  ok("lisp engine output evaluates (" + o + ")", typeof got !== "string" || !/^ERR/.test(got));
  const txt = I.eval('(apply \'strcat (mapcar \'(lambda (x) (strcat x "|")) (osa:csv-lines (list ' + lrows + ') "' + o + '" "' + u + '" ' + s + ')))');
  const lispLines = String(txt).replace(/^"|"$/g, "").split("|").slice(0, -1).map(x => x.replace(/\\"/g, '"'));
  ok("LISP lines == JS lines (" + o + ", " + lines.length + " lines)", JSON.stringify(lispLines) === JSON.stringify(lines));
  if (JSON.stringify(lispLines) !== JSON.stringify(lines)) { lines.forEach((l, i) => { if (lispLines[i] !== l) console.log(" js:", l, "\n lisp:", lispLines[i]); }); }
}
const t1 = CAD.stakeCsv(rows, { order: "EN", unit: "m", start: 1 }).text;
ok("header states axis, unit, no datum, 6 decimals", /Easting/.test(t1) && /Units: m/.test(t1) && /no datum/.test(t1) && /6 decimals/.test(t1));
ok("point rows numbered from the typed start", /\n1,100\.500000,200\.250000,,SITE\n2,/.test(t1));
ok("NE swaps columns", /\n1,200\.250000,100\.500000,,SITE\n/.test(CAD.stakeCsv(rows, { order: "NE", unit: "m", start: 1 }).text));
ok("formula-looking description is guarded and quoted", /\n4,1\.000000,2\.000000,12\.500000,"'=BAD,""L"""\n/.test(t1));
ok("missing order refused", CAD.stakeCsv(rows, { unit: "m", start: 1 }).err === "order");
ok("missing unit refused", CAD.stakeCsv(rows, { order: "EN", unit: " ", start: 1 }).err === "unit");
ok("missing/invalid start refused", CAD.stakeCsv(rows, { order: "EN", unit: "m", start: "" }).err === "start" && CAD.stakeCsv(rows, { order: "EN", unit: "m", start: 1.5 }).err === "start");
console.log("failures=" + bad + " of " + n); process.exitCode = bad ? 1 : 0;
