// DIMSTYLE text style (group 340) must follow the preserved STYLE records, not collapse to STANDARD. ezdxf reads our output.
const C = require("./cadcore.js"), fs = require("fs"), cp = require("child_process");
let pass = 0, fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? pass++ : fail++; };
const T = p => p.map(([a, b]) => a + "\n" + b).join("\n") + "\n";
const sty = (h, n, f) => [[0, "STYLE"], [5, h], [100, "AcDbSymbolTableRecord"], [100, "AcDbTextStyleTableRecord"], [2, n], [70, 0], [40, 0], [41, 1], [50, 0], [71, 0], [42, 2.5], [3, f], [4, ""]];
const mk = (h340, styles) => T([[0, "SECTION"], [2, "HEADER"], [9, "$INSUNITS"], [70, 4], [0, "ENDSEC"], [0, "SECTION"], [2, "TABLES"],
  [0, "TABLE"], [2, "STYLE"], [70, styles.length], ...styles.flatMap(x => x), [0, "ENDTAB"],
  [0, "TABLE"], [2, "DIMSTYLE"], [70, 1], [0, "DIMSTYLE"], [105, "7A"], [2, "DS1"], [70, 0], [41, 2.5], [140, 2.5], [340, h340], [0, "ENDTAB"], [0, "ENDSEC"],
  [0, "SECTION"], [2, "BLOCKS"], [0, "BLOCK"], [8, "0"], [2, "*D1"], [70, 1], [10, 0], [20, 0], [0, "LINE"], [8, "0"], [10, 0], [20, 0], [11, 10], [21, 0], [0, "ENDBLK"], [8, "0"], [0, "ENDSEC"],
  [0, "SECTION"], [2, "ENTITIES"], [0, "DIMENSION"], [8, "0"], [100, "AcDbDimension"], [2, "*D1"], [10, 0], [20, -3], [30, 0], [11, 5], [21, -3], [31, 0], [70, 33], [3, "DS1"], [100, "AcDbAlignedDimension"], [13, 0], [23, 0], [33, 0], [14, 10], [24, 0], [34, 0],
  [0, "ENDSEC"], [0, "EOF"]]);
const S = [sty("1A", "Standard", "txt"), sty("2B", "ROMANS", "romans.shx")];
const d = C.loadDXF(mk("2B", S));
ok(d.xraw && d.xraw.dimstyles.length === 1 && d.xraw.dimstyles[0].tsty === "ROMANS", "DIMSTYLE text style resolved to ROMANS: " + JSON.stringify(d.xraw && d.xraw.dimstyles.map(x => x.tsty)));
ok(!d.loss.some(x => /text style is not kept/.test(x)), "no loss note when the style is carried (" + d.loss.join("|").slice(0, 160) + ")");
let out; try { out = C.toDXF(d, { allowLoss: true }); } catch (e) { out = ""; ok(false, "save threw " + e.message); }
fs.writeFileSync("/tmp/ds_out.dxf", out);
ok(C.toDXF(C.loadDXF(out), { allowLoss: true }) === out, "second open and save identical");
const R = JSON.parse(cp.execFileSync("python3", ["-c", `import ezdxf,json
d=ezdxf.readfile("/tmp/ds_out.dxf"); ds=d.dimstyles.get("DS1")
print(json.dumps({"style": ds.dxf.get("dimtxsty"), "styles":[s.dxf.name for s in d.styles]}))`]).toString());
ok(R.style && R.style.toUpperCase() === "ROMANS", "ezdxf: ezdxf resolves the DIMSTYLE DS1 text style (group 340) to the ROMANS record: " + JSON.stringify(R));
// handle to STANDARD
const d2 = C.loadDXF(mk("1A", S)); ok(d2.xraw.dimstyles[0].tsty === "STANDARD", "handle of STANDARD resolves to STANDARD");
// unresolvable handle or a style that is not carried is listed, not silent
const d3 = C.loadDXF(mk("FF", S)); ok(d3.loss.some(x => /DS1: its text style is not kept/.test(x)) && d3.xraw.dimstyles[0].tsty === undefined, "unknown handle FF is listed and written as STANDARD");
const d4 = C.loadDXF(mk("2B", [sty("1A", "Standard", "txt")])); ok(d4.loss.some(x => /DS1: its text style is not kept/.test(x)), "handle of a style missing from the table is listed");
console.log(fail ? "FAILED " + fail : "ALL PASS " + pass); process.exit(fail ? 1 : 0);
