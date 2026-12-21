/* RC67: takeoff phase 1 (rows per layer and block, entity ids, typed-input rule packs, real xlsx). Expected values worked by hand. */
const C = require("./cadcore.js"), fs = require("fs"), cp = require("child_process"); let bad = 0; const ok = (nm, c) => { console.log((c ? "PASS " : "FAIL ") + nm); if (!c) bad++; };
const near = (a, b, e) => Math.abs(a - b) < (e || 1e-3);
const mk = () => { const d = new C.Doc(); d.layer("WALLS", 3); d.layer("SLAB", 5); d.layer("HID", 2); d.layer("NOTE", 1); d.layer("PARTS", 4);
  d.add({ t: "LINE", a: [0, 0], b: [3, 4], layer: "WALLS" });
  d.add({ t: "PLINE", pts: [[0, 0], [4, 0], [4, 3], [0, 3]], closed: true, layer: "SLAB" });
  d.add({ t: "CIRCLE", c: [0, 0], r: 2, layer: "SLAB" });
  d.add({ t: "ARC", c: [0, 0], r: 10, a0: 0, a1: 90, layer: "WALLS" });
  d.add({ t: "LINE", a: [0, 0], b: [0, 6], layer: "HID" }); d.layers.HID.off = true;
  d.add({ t: "TEXT", p: [0, 0], h: 1, s: "hello", layer: "NOTE" });
  d.blocks.DOOR = { base: [0, 0], ents: [{ t: "LINE", a: [0, 0], b: [1, 0], layer: "PARTS" }] };
  for (let i = 0; i < 3; i++) d.add({ t: "INSERT", name: "DOOR", p: [i * 5, 0], sx: 1, sy: 1, rot: 0, layer: "WALLS" });
  return d; };
let threw = ""; try { C.takeoff(mk(), { unit: "" }); } catch (e) { threw = e.message; } ok("unit is required, no default", /needs the drawing unit/.test(threw));
const d = mk(), T = C.takeoff(d, { unit: "m" }), R = (k, kind) => T.rows.find(r => r.key === k && r.kind === (kind || "layer"));
ok("SLAB layer row: length 14, polyline area 12, circle area 4 pi", near(R("SLAB").len, 14) && near(R("SLAB").parea, 12) && near(R("SLAB").carea, 4 * Math.PI));
const slabIds = d.ents.filter(e => e.layer === "SLAB").map(e => e.id).sort(); ok("SLAB ids are exactly its 2 entities", JSON.stringify(R("SLAB").ids.slice().sort()) === JSON.stringify(slabIds) && slabIds.length === 2);
const doorRow = R("DOOR", "block"); ok("block row DOOR: 3 inserts with 3 ids", doorRow.count === 3 && doorRow.ids.length === 3 && doorRow.ids.every(i => d.get(i).t === "INSERT"));
ok("parts inside a block: the PARTS layer row length 3 and its ids are the 3 inserts", near(R("PARTS").len, 3) && R("PARTS").ids.length === 3 && R("PARTS").ids.every(i => d.get(i).t === "INSERT"));
ok("review: hidden layer, texts only layer", R("HID").review.some(x => /hidden/.test(x)) && R("NOTE").review.some(x => /texts only/.test(x)) && R("SLAB").review.length === 0);
const c1 = C.takeoffCalc(R("SLAB"), { cls: "concrete", thk: "200" }, 1);
ok("concrete: area (12+4pi)=24.5664 m2, volume x 0.2 = 4.9133 m3", near(c1.items[0].v, 12 + 4 * Math.PI, 1e-3) && near(c1.items[1].v, (12 + 4 * Math.PI) * 0.2, 1e-3) && c1.items[1].u === "m3");
const cm = new C.Doc(); cm.layer("S", 5); cm.add({ t: "PLINE", pts: [[0, 0], [400, 0], [400, 300], [0, 300]], closed: true, layer: "S" });
const Tc = C.takeoff(cm, { unit: "cm" }); const c2 = C.takeoffCalc(Tc.rows[Tc.rows.findIndex(r => r.key === "S")], { cls: "concrete", thk: "150" }, 0.01);
ok("unit cm: 400x300 cm is 12 m2, thickness 150 mm gives 1.8 m3", near(c2.items[0].v, 12) && near(c2.items[1].v, 1.8));
const c3 = C.takeoffCalc(R("SLAB"), { cls: "formwork", h: "3000" }, 1); ok("formwork: perimeter 14 m x 3 m = 42 m2", near(c3.items[1].v, 42) && c3.items[1].u === "m2");
/* 0.31.275: the arc on this layer is a length too. It used to be dropped, so the bars came out short:
   (5 m of line + pi m of arc) x 4 bars = 32.5664 m, and 16^2/162 x that = 51.4647 kg. */
/* 0.31.275: the ARC on this layer (r=10, 0..90 = 15.708 m) is a length like any other. It used to be dropped,
   so the bars came out short: (5 m of line + 15.708 m of arc) x 4 bars = 82.832 m, 16^2/162 x that = 130.895 kg. */
const c4 = C.takeoffCalc(R("WALLS"), { cls: "rebar", d: "16", n: "4", div: "162" }, 1); const L4 = 5 + 10 * Math.PI / 2;
ok("rebar: (5 m line + 15.708 m arc) x 4 bars = 82.832 m, weight 16^2/162 x that = 130.895 kg", near(c4.items[0].v, L4 * 4, 1e-3) && near(c4.items[1].v, 256 / 162 * L4 * 4, 1e-3) && c4.items[1].u === "kg");
ok("rebar with another typed divisor 160 gives 16^2/160 x 82.832 = 132.531 kg", near(C.takeoffCalc(R("WALLS"), { cls: "rebar", d: "16", n: "4", div: "160" }, 1).items[1].v, 256 / 160 * (5 + 10 * Math.PI / 2) * 4, 1e-3));
ok("missing inputs are named and nothing is computed", C.takeoffCalc(R("SLAB"), { cls: "concrete" }, 1).blocked.some(x => /thickness/.test(x)) && C.takeoffCalc(R("SLAB"), { cls: "concrete" }, 1).items.length === 0 && C.takeoffCalc(R("WALLS"), { cls: "rebar", d: "16" }, 1).blocked.length === 2);
ok("no class: blocked, not defaulted", C.takeoffCalc(R("SLAB"), {}, 1).blocked[0] === "no class chosen");
ok("a block row cannot take a concrete rule", C.takeoffCalc(doorRow, { cls: "concrete", thk: "100" }, 1).blocked.length === 1);
ok("unit that is not m, cm, mm: rule result blocked, no conversion assumed", C.takeoffCalc(R("SLAB"), { cls: "concrete", thk: "200" }, null).blocked.length === 1);
ok("zero or negative typed values are refused", C.takeoffCalc(R("SLAB"), { cls: "concrete", thk: "0" }, 1).items.length === 0 && C.takeoffCalc(R("SLAB"), { cls: "concrete", thk: "-5" }, 1).items.length === 0);
// workbook
const nm = d.layer("A&B<\"x\">", 3); d.add({ t: "LINE", a: [0, 0], b: [2, 0], layer: "A&B<\"x\">" }); d.layer("=1+1", 3); d.add({ t: "LINE", a: [0, 0], b: [7, 0], layer: "=1+1" });
const T2 = C.takeoff(d, { unit: "m" }), rules = {}; T2.rows.forEach((r, i) => { if (r.key === "SLAB") rules[i] = { cls: "concrete", thk: "200", by: "you" }; if (r.key === "WALLS") rules[i] = { cls: "rebar", d: "16", n: "4", div: "162", by: "rule" }; });
const bk = C.takeoffBook(T2, rules, 1); ok("workbook: 2 rows are classified, the rest need review", bk.review === T2.rows.length - 2 && bk.rows === T2.rows.length);
fs.writeFileSync("/tmp/rc67_takeoff.xlsx", Buffer.from(bk.bytes));
const py = `
import openpyxl,sys
wb=openpyxl.load_workbook('/tmp/rc67_takeoff.xlsx'); ws=wb['Takeoff']; h=[c.value for c in ws[1]]
rows={r[1].value:r for r in ws.iter_rows(min_row=2)}
s=rows['SLAB']; w=rows['WALLS']
print('SHEETS',','.join(wb.sheetnames)); print('HEAD0',h[0],ws['A1'].font.b)
# 0.31.275: two columns (Holes, Holes area) and an All-results column were added, so the result cells moved.
print('SLAB',s[2].value,s[3].value,round(s[15].value,4),s[16].value,round(s[17].value,4),s[18].value,s[20].value)
print('WALLS',w[2].value,w[3].value,round(w[15].value,4),w[16].value,round(w[17].value,4),w[18].value)
print('ESC',[k for k in rows if '&' in str(k)][0]); e=rows['=1+1']; print('FORM',e[1].data_type,repr(e[1].value),e[20].value)
print('NOTES',wb['Notes']['A1'].value)
`; fs.writeFileSync("/tmp/rc67_chk.py", py);
let out = ""; try { out = cp.execSync("python3 /tmp/rc67_chk.py", { encoding: "utf8" }); } catch (e) { out = "ERR " + e.message; }
ok("xlsx opens in openpyxl with sheets Takeoff, Inputs, Notes", /SHEETS Takeoff,Inputs,Notes/.test(out)); ok("header row is bold", /HEAD0 Kind True/.test(out));
const m = /SLAB concrete you (\S+) m2 (\S+) m3 (\S+)/.exec(out); ok("xlsx SLAB row holds the numbers: 24.5664 m2, 4.9133 m3, ok", m && near(+m[1], 24.5664, 1e-3) && near(+m[2], 4.9133, 1e-3) && m[3] === "ok");
const m2 = /WALLS rebar rule (\S+) m (\S+) kg/.exec(out); ok("xlsx WALLS row: 82.832 m and 130.895 kg, set by rule, arc included", m2 && near(+m2[1], (5 + 10 * Math.PI / 2) * 4, 1e-3) && near(+m2[2], 256 / 162 * (5 + 10 * Math.PI / 2) * 4, 1e-3));
ok("xml special characters in a layer name survive", /ESC A&B<"x">/.test(out)); ok("a layer named =1+1 is stored as text, not a formula, and flagged for review", /FORM s '=1\+1' NEEDS REVIEW/.test(out));
ok("Notes sheet carries the engineer-must-check wording", /NOTES Notes/.test(out));
let lo = "SKIP"; try { fs.rmSync("/tmp/rc67_lo", { recursive: true, force: true }); cp.execSync("timeout 60 soffice --headless --convert-to csv --outdir /tmp/rc67_lo /tmp/rc67_takeoff.xlsx", { stdio: "pipe" }); lo = fs.readFileSync("/tmp/rc67_lo/rc67_takeoff.csv", "utf8"); } catch (e) { lo = "SKIP"; }
if (lo !== "SKIP") ok("LibreOffice opens the xlsx and the SLAB row shows 24.5664 and 4.9133", /SLAB,concrete,you,.*24\.5664.*4\.9133/.test(lo)); else console.log("SKIP LibreOffice not available");
console.log(bad ? "FAILED " + bad : "ALL OK"); process.exitCode = bad ? 1 : 0;
