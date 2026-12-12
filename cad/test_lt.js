const C = require("./cadcore.js"), fs = require("fs"), os = require("os"), cp = require("child_process"); let f = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) f++; };
const thr = fn => { try { fn(); return null; } catch (e) { return e.message; } };
const d = new C.Doc(); d.layer("AXES", 1); const a = d.cmd("LINE 0,0 10,0"), b = d.cmd("LINE 0,1 10,1"), c = d.cmd("CIRCLE 5,5 2");
d.setProps([a], { lt: "CENTER", lw: 0.5 }); d.setProps([b], { lt: "HIDDEN" }); d.layerSet("AXES", { lt: "CENTER", lw: 0.25 });
ok("entity linetype and lineweight stored", d.get(a).lt === "CENTER" && d.get(a).lw === 0.5 && d.get(b).lt === "HIDDEN");
ok("layer linetype and lineweight stored", d.layers.AXES.lt === "CENTER" && d.layers.AXES.lw === 0.25);
[["unknown linetype", () => d.setProps([a], { lt: "ZIGZAG" })], ["bad lineweight 0.33", () => d.setProps([a], { lw: 0.33 })], ["layer bad lineweight", () => d.layerSet("AXES", { lw: 3 })], ["layer unknown linetype", () => d.layerSet("AXES", { lt: "FOO" })]].forEach(([n, fn]) => { const u = d.undoS.length, m = thr(fn); ok("refuses " + n + ": " + m, m !== null && d.undoS.length === u); });
d.setProps([a], { lw: null, lt: "" }); ok("clearing returns to ByLayer", d.get(a).lw === undefined && d.get(a).lt === undefined);
d.setProps([a], { lt: "CENTER", lw: 0.5 });
// MATCHPROP copies linetype and lineweight
d.cmd("MATCHPROP " + a + " " + c); ok("MATCHPROP copies linetype and lineweight", d.get(c).lt === "CENTER" && d.get(c).lw === 0.5);
// explode polyline keeps them
const p = d.pline([[0, 5], [3, 5], [3, 8]], false); d.setProps([p], { lt: "HIDDEN", lw: 0.7 }); const ex = d.cmd("EXPLODE " + p); ok("EXPLODE keeps linetype and lineweight on the pieces", ex.every(i => d.get(i).lt === "HIDDEN" && d.get(i).lw === 0.7));
// undo
d.setProps([b], { lw: 1.0 }); d.undo(); ok("undo reverts a lineweight change", d.get(b).lw === undefined);
// DXF round trip with our reader
const txt = C.toDXF(d), x = C.loadDXF(txt); const xa = x.ents.find(e => e.t === "LINE" && e.a[1] === 0);
ok("DXF round trip: entity linetype + lineweight", xa.lt === "CENTER" && xa.lw === 0.5); ok("DXF round trip: layer linetype + lineweight", x.layers.AXES.lt === "CENTER" && x.layers.AXES.lw === 0.25); ok("round trip: HIDDEN entity", x.ents.find(e => e.t === "LINE" && e.a[1] === 1).lt === "HIDDEN"); ok("round trip reports no loss", !(x.loss && x.loss.length));
// independent reader
const file = os.tmpdir() + "/lt_out.dxf"; fs.writeFileSync(file, txt);
const py = `import ezdxf,sys,json
d=ezdxf.readfile(sys.argv[1]); a=d.audit()
lt={l.dxf.name:[round(v,6) for v in l.pattern_tags.tags[0:0]] or list(l.pattern_tags.get_dash_length(i) if hasattr(l.pattern_tags,'get_dash_length') else 0 for i in range(l.pattern_tags.length() if hasattr(l.pattern_tags,'length') else 0)) for l in d.linetypes}
ents=[(e.dxftype(),e.dxf.linetype,e.dxf.lineweight) for e in d.modelspace() if e.dxftype() in('LINE','CIRCLE')]
lay={l.dxf.name:(l.dxf.linetype,l.dxf.lineweight) for l in d.layers}
print(json.dumps({"errors":len(a.errors),"lt":lt,"ents":ents,"lay":lay}))`;
fs.writeFileSync(os.tmpdir() + "/lt_chk.py", py);
const r = cp.spawnSync("python3", [os.tmpdir() + "/lt_chk.py", file], { encoding: "utf8" });
if (r.status !== 0) { console.log("FAIL ezdxf read: " + r.stderr.slice(-300)); f++; } else { const o = JSON.parse(r.stdout);
  ok("ezdxf audit: 0 errors", o.errors === 0); ok("ezdxf sees the 3 linetype definitions", ["DASHED", "HIDDEN", "CENTER"].every(n => n in o.lt));
  ok("ezdxf reads entity linetype and lineweight (CENTER, 50)", o.ents.some(e => e[0] === "LINE" && e[1] === "CENTER" && e[2] === 50)); ok("ezdxf reads layer AXES linetype CENTER, lineweight 25", o.lay.AXES[0] === "CENTER" && o.lay.AXES[1] === 25); }
// pattern values in the DXF: CENTER = 1.25,-0.25,0.25,-0.25 total 2.0 (independent parse of the text)
const lines = txt.split(/\r?\n/).map(s => s.trim()); const i0 = lines.findIndex((s, i) => s === "2" && lines[i + 1] === "CENTER" && lines.slice(i, i + 14).includes("49"));
const seg = lines.slice(i0, i0 + 30).filter((s, i, A) => A[i - 1] === "49").map(Number); ok("DXF CENTER pattern elements 1.25,-0.25,0.25,-0.25: " + seg, seg.join() === "1.25,-0.25,0.25,-0.25");
// DXF read: non-standard lineweight and unsupported linetype are reported, never silent
const L2 = txt.split(/\r?\n/); let hit = -1; L2.forEach((q, i) => { if (hit < 0 && q.trim() === "370" && L2[i + 1].trim() === "50") hit = i + 1; }); L2[hit] = "33"; const bad = L2.join("\n"); const y = C.loadDXF(bad); ok("non-standard lineweight in a file is listed as a loss: " + JSON.stringify(y.loss), (y.loss || []).some(s => /lineweight 0.33/.test(s)));
console.log(f ? "FAILED " + f : "lt ok"); process.exit(f ? 1 : 0);
