// A literal backslash-U+XXXX typed by the user must survive save and load; ezdxf is the independent reader.
const C = require("./cadcore.js"), fs = require("fs"), cp = require("child_process");
let fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); if (!c) fail++; };
const cases = ["path C:\\U+0627 file", "\\U+005C", "a\\U+0041b", "x\\\\U+0627", "back\\slash and \\U+12", "\u0627\\U+0628\u0629", "\\"];
for (const s of cases) { const d = new C.Doc(); d.text([0, 0], 2, s, 0); const o = C.toDXF(d, {}); const r = C.loadDXF(o).ents[0].s; ok(r === s, "round trip " + JSON.stringify(s) + " -> " + JSON.stringify(r)); ok(!/[^\x00-\x7f]/.test(o), "ascii only"); ok(C.toDXF(C.loadDXF(o), {}) === o, "second save identical"); }
const d = new C.Doc(); d.text([0, 0], 2, "p\\U+0627q", 0); fs.writeFileSync("/tmp/el.dxf", C.toDXF(d, {}));
const t = JSON.parse(cp.execFileSync("python3", ["-c", "import ezdxf,json;d=ezdxf.readfile('/tmp/el.dxf');print(json.dumps([e.dxf.text for e in d.modelspace()]))"]).toString())[0];
ok(t === "p\\U+005CU+0627q", "ezdxf sees an escaped backslash, not the Arabic letter: " + t);
{ const base = C.toDXF((() => { const d = new C.Doc(); d.text([0, 0], 2, "X", 0); return d; })(), {}); const ext = base.replace("\nX\n", "\nA\\U+0042\\U+0627\n"); ok(ext !== base && C.loadDXF(ext).ents[0].s === "AB\u0627", "external file escapes for ASCII and Arabic both decode once: " + JSON.stringify(C.loadDXF(ext).ents[0].s)); }
for (const [s, w] of [["a\nb", "a b"], ["a\r\nb", "a b"], ["x\ry", "x y"], ["\u0627\n\\U+0041", "\u0627 \\U+0041"]]) { const d = new C.Doc(); d.text([0, 0], 2, s, 0); const o = C.toDXF(d, {}); let r; try { r = C.loadDXF(o).ents[0].s; } catch (e) { r = "ERR " + e.message; } ok(r === w, "line break in a value is written as a space and the file stays valid: " + JSON.stringify(s) + " -> " + JSON.stringify(r)); }
console.log(fail ? "FAILED" : "ALL PASSED"); process.exit(fail ? 1 : 0);
