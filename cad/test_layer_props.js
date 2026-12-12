// LAYER plot flag (290) is carried; true colour/transparency/plot style (420/440/390) are listed, never silent. ezdxf reads our output.
const C = require("./cadcore.js"), fs = require("fs"), cp = require("child_process");
let pass = 0, fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? pass++ : fail++; };
const T = p => p.map(([a, b]) => a + "\n" + b).join("\n") + "\n";
const lay = (n, extra) => [[0, "LAYER"], [5, "1" + n.charCodeAt(0).toString(16)], [100, "AcDbSymbolTableRecord"], [100, "AcDbLayerTableRecord"], [2, n], [70, 0], [62, 3], [6, "CONTINUOUS"], ...extra];
const mk = ls => T([[0, "SECTION"], [2, "TABLES"], [0, "TABLE"], [2, "LAYER"], [70, ls.length], ...ls.flatMap(x => x), [0, "ENDTAB"], [0, "ENDSEC"],
  [0, "SECTION"], [2, "ENTITIES"], [0, "LINE"], [8, "A"], [10, 0], [20, 0], [11, 5], [21, 5], [0, "ENDSEC"], [0, "EOF"]]);
const d = C.loadDXF(mk([lay("A", [[290, 0], [370, 25]]), lay("B", [[290, 1]]), lay("D", [])]));
ok(d.layers.A.plot === false && d.layers.B.plot === undefined && d.layers.D.plot === undefined, "plot=0 read only for A: " + JSON.stringify(d.layers));
ok(d.loss.length === 0, "no loss note for plot flag (" + d.loss.join("|") + ")");
const out = C.toDXF(d, {});
fs.writeFileSync("/tmp/lp_out.dxf", out);
ok(C.toDXF(C.loadDXF(out), {}) === out, "second open and save identical");
const R = JSON.parse(cp.execFileSync("python3", ["-c", `import ezdxf,json
d=ezdxf.readfile("/tmp/lp_out.dxf")
print(json.dumps({n:{"plot":d.layers.get(n).dxf.plot,"lw":d.layers.get(n).dxf.lineweight} for n in ["A","B","D"]}))`]).toString());
ok(R.A.plot === 0 && R.A.lw === 25 && R.B.plot === 1 && R.D.plot === 1, "ezdxf: A not plotted, lineweight 25, B and D plotted: " + JSON.stringify(R));
// restore through undo snapshot keeps plot
const s = d.snapshot ? d.snapshot() : null; if (s) { const d2 = C.loadDXF(mk([lay("A", [[290, 0]])])); d2.restore(s); ok(d2.layers.A.plot === false, "snapshot restore keeps plot"); }
// unsupported layer properties are listed
for (const [code, val] of [[420, 99999999], [440, -1073741774]]) {
  const x = C.loadDXF(mk([lay("A", [[code, val]]), lay("B", [])]));
  ok(x.loss.some(m => m === "LAYER A: transparency, plot style or an unreadable true colour is not kept") && !x.loss.some(m => /LAYER B/.test(m)), "group " + code + " listed for A only");
  let blocked = false; try { C.toDXF(x, {}); } catch (e) { blocked = /DXF save blocked/.test(e.message); } ok(blocked, "group " + code + ": plain save is blocked until reduced copy is accepted");
}
// a valid true colour (420) is now carried on the layer, not listed, and survives a save
{ const x = C.loadDXF(mk([lay("A", [[420, 16711680]]), lay("B", [])])); ok(x.layers.A.rgb === 16711680 && x.loss.length === 0 && x.layers.B.rgb === undefined, "group 420 valid: carried, no note"); const y = C.loadDXF(C.toDXF(x, {})); ok(y.layers.A.rgb === 16711680, "group 420 survives DXF save"); }
// plot style handle (390): every layer pointing at the same handle is the usual default and is not listed; a layer that differs is listed
const same = C.loadDXF(mk([lay("A", [[390, "F"]]), lay("B", [[390, "F"]]), lay("D", [[390, "F"]])]));
ok(same.loss.length === 0, "same plot style handle on all layers: no note (" + same.loss.join("|") + ")");
const diff = C.loadDXF(mk([lay("A", [[390, "F"]]), lay("B", [[390, "F"]]), lay("D", [[390, "9A"]])]));
ok(diff.loss.length === 1 && /LAYER D:/.test(diff.loss[0]), "a layer with a different plot style handle is listed: " + diff.loss.join("|"));
console.log(fail ? "FAILED " + fail : "ALL PASS " + pass); process.exit(fail ? 1 : 0);
