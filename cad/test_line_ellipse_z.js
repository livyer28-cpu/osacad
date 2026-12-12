// Constant-elevation LINE and planar ELLIPSE keep Z on DXF open then save. Sloped lines and tilted ellipses are listed. ezdxf reads our output.
const C = require("./cadcore.js"), fs = require("fs"), cp = require("child_process");
let pass = 0, fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? pass++ : fail++; };
const T = p => p.map(([a, b]) => a + "\n" + b).join("\n") + "\n";
const wrap = ents => T([[0, "SECTION"], [2, "ENTITIES"], ...ents, [0, "ENDSEC"], [0, "EOF"]]);
const L = (z1, z2, y) => [[0, "LINE"], [8, "0"], [10, 0], [20, y], [30, z1], [11, 10], [21, y], [31, z2]];
const E = (z, mz, y) => [[0, "ELLIPSE"], [8, "0"], [10, 5], [20, y], [30, z], [11, 4], [21, 0], [31, mz], [210, 0], [220, 0], [230, 1], [40, 0.5], [41, 0], [42, 6.283185307179586]];
const d = C.loadDXF(wrap([...L(3.5, 3.5, 0), ...E(2.25, 0, 20), ...L(0, 0, 40)]));
ok(d.loss.length === 0, "level LINE, planar ELLIPSE with Z and a flat LINE: no loss (" + d.loss.join("|") + ")");
ok(d.ents[0].z === 3.5 && d.ents[1].z === 2.25 && d.ents[2].z === undefined, "z stored on level LINE and ELLIPSE only");
const out = C.toDXF(d); fs.writeFileSync("/tmp/lez_out.dxf", out); ok(C.toDXF(C.loadDXF(out)) === out, "second open and save identical");
const R = JSON.parse(cp.execFileSync("python3", ["-c", `import ezdxf,json
m=ezdxf.readfile("/tmp/lez_out.dxf").modelspace(); r=[]
for e in m:
  if e.dxftype()=="LINE": r.append(["L",e.dxf.start.z,e.dxf.end.z])
  else: r.append(["E",e.dxf.center.z,e.dxf.major_axis.z])
print(json.dumps(r))`]).toString());
ok(JSON.stringify(R) === JSON.stringify([["L", 3.5, 3.5], ["E", 2.25, 0], ["L", 0, 0]]), "ezdxf: " + JSON.stringify(R));
// edits keep z
const q = C.loadDXF(wrap(L(3.5, 3.5, 0))); const id = q.ents[0].id;
const idc = q.offset(id, 1, 1); ok(q.get(idc).z === 3.5, "OFFSET keeps Z");
q.move([id], 2, 0, true); ok(q.ents.filter(e => e.z === 3.5).length === 3, "MOVE copy keeps Z");
q.breakAt(id, [3, 0], [6, 0]); ok(q.ents.filter(e => e.t === "LINE").every(e => e.z === 3.5), "BREAK keeps Z on both parts");
const q2 = C.loadDXF(wrap([...L(1, 1, 0), [0, "LINE"], [8, "0"], [10, 5], [20, -3], [30, 1], [11, 5], [21, 3], [31, 1]]));
let r1 = ""; try { q2.fillet(q2.ents[0].id, q2.ents[1].id, 1, [2, 0], [5, 1]); } catch (e) { r1 = e.message; } ok(/elevation/.test(r1), "FILLET refused on lines with Z: " + r1);
let r2 = ""; try { q2.chamfer(q2.ents[0].id, q2.ents[1].id, 1, 1, [2, 0], [5, 1]); } catch (e) { r2 = e.message; } ok(/elevation/.test(r2), "CHAMFER refused on lines with Z");
let r3 = ""; try { q2.join(q2.ents.map(e => e.id)); } catch (e) { r3 = e.message; } ok(/elevation/.test(r3), "JOIN refused on lines with Z");
// not kept: listed
const s = C.loadDXF(wrap(L(0, 5, 0))); ok(s.loss.some(x => /sloped/.test(x)), "sloped LINE listed: " + JSON.stringify(s.loss));
const t = C.loadDXF(wrap(E(0, 1, 0))); ok(t.loss.some(x => /tilted major axis/.test(x)), "tilted ELLIPSE listed: " + JSON.stringify(t.loss));
const f = new C.Doc(); f.cmd("LINE 0,0 5,5"); ok(!/\n30\n[^0]/.test(C.toDXF(f).split("ENTITIES")[1]), "new drawing: all Z zero");
console.log(fail ? "FAILED " + fail : "ALL PASS " + pass); process.exit(fail ? 1 : 0);
