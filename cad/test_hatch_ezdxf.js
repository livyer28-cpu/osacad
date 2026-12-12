// Independent oracle for the DWG solid-HATCH mapping. Needs python3 + ezdxf (else SKIP). The decoder part needs DWG_VENDOR (else only the synthetic part runs).
// ezdxf reads (1) the AutoCAD-written sample DXF HATCH boundary and (2) the DXF our writer produces; areas and fields are compared in Python, not with our code.
const C = require("./cadcore.js"), D = require("./dwgimport.js"), fs = require("fs"), os = require("os"), path = require("path"), cp = require("child_process");
let fail = 0, pass = 0; const ok = (c, m) => { if (c) { pass++; console.log("PASS " + m); } else { fail++; console.log("FAIL " + m); } };
const py = cp.spawnSync("python3", ["-c", "import ezdxf;print(ezdxf.__version__)"], { encoding: "utf8" });
if (py.status !== 0) { console.log("SKIP test_hatch_ezdxf: python3 + ezdxf not available (SKIPPED, not a pass)"); process.exit(0); }
const ENT = (t, o) => Object.assign({ type: t, layer: "A", ownerBlockRecordSoftId: "1F", colorIndex: 256, lineType: "", lineweight: 29, isVisible: true, extrusionDirection: { x: 0, y: 0, z: 1 } }, o);
const DB = ents => ({ entities: ents, header: { INSUNITS: 4 }, tables: { LAYER: { entries: [{ name: "A", colorIndex: 3, off: false, frozen: false }] }, BLOCK_RECORD: { entries: [{ name: "*Model_Space", handle: "1F" }] } } });
const EDG = P => ({ boundaryPathTypeFlag: 1, numberOfEdges: P.length, edges: P.map((p, i) => { const q = P[(i + 1) % P.length]; return { type: 1, start: { x: p[0], y: p[1] }, end: { x: q[0], y: q[1] } }; }) });
const HT = (paths, o) => ENT("HATCH", Object.assign({ handle: "D1", patternName: "SOLID", solidFill: 1, associativity: 0, numberOfBoundaryPaths: paths.length, boundaryPaths: paths, transparency: 0, gradientFlag: 0 }, o));
const HT0 = (h, i) => ENT("POINT", { handle: h, position: { x: i, y: 1, z: 2 }, thickness: 0, angle: 0 });
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "osacad_h_")); const cases = [];
const add = (name, P) => { const r = D.toDoc(DB([HT([EDG(P)])]), 0); const f = path.join(tmp, name + ".dxf"); fs.writeFileSync(f, C.toDXF(r.doc, { allowLoss: true })); cases.push({ name, file: f, pts: P, mapped: r.doc.ents.length === 1 && r.doc.ents[0].t === "HATCH" }); };
add("square", [[0, 0], [10, 0], [10, 10], [0, 10]]); add("triangle_cw", [[0, 8], [6, 0], [0, 0]]); add("lshape", [[0, 0], [4, 0], [4, 2], [2, 2], [2, 4], [0, 4]]); add("offset_large", [[1e5, 2e5], [1e5 + 37.5, 2e5], [1e5 + 37.5, 2e5 + 12.25], [1e5, 2e5 + 12.25]]);
const refDxf = process.env.DWG_FIXTURES && path.join(process.env.DWG_FIXTURES, "..", "ref_dxf", "example_2000.dxf");
let forced = null;
(async () => { if (process.env.DWG_VENDOR && process.env.DWG_FIXTURES && refDxf && fs.existsSync(refDxf)) { try {
  const { LibreDwg } = await import(path.join(process.env.DWG_VENDOR, "package/dist/libredwg-web.js")); const lib = await LibreDwg.create(path.join(process.env.DWG_VENDOR, "package/wasm/")); const w = lib.wasmInstance;
  w.FS.writeFile("t.dwg", fs.readFileSync(path.join(process.env.DWG_FIXTURES, "example_2000.dwg"))); const x = w.dwg_read_file("t.dwg"); const db = lib.convert(x.data); const h = db.entities.find(e => e.type === "HATCH");
  const r = D.toDoc(DB([Object.assign({}, h, { solidFill: 1, ownerBlockRecordSoftId: "1F", layer: "A" })]), 0); const f = path.join(tmp, "sample_forced.dxf"); fs.writeFileSync(f, C.toDXF(r.doc, { allowLoss: true }));
  forced = { name: "sample_forced", file: f, pts: null, mapped: r.doc.ents.length === 1 && r.doc.ents[0].t === "HATCH" }; cases.push(forced); } catch (e) { console.log("FAIL decoder part: " + e.message); fail++; } }
  const script = `import ezdxf,json,sys
from ezdxf import recover
def area(P):
    return abs(sum(P[i][0]*P[(i+1)%len(P)][1]-P[(i+1)%len(P)][0]*P[i][1] for i in range(len(P))))/2
out={}
for c in json.loads(sys.argv[1]):
    d,aud=recover.readfile(c['file']); hs=list(d.modelspace().query('HATCH'))
    r={'errors':len(aud.errors),'n':len(hs)}
    if hs:
        h=hs[0]; p=h.paths[0]
        pts=[(v[0],v[1]) for v in p.vertices] if hasattr(p,'vertices') else [tuple(e.start)[:2] for e in p.edges]
        r.update(solid=h.dxf.solid_fill, pat=h.dxf.pattern_name, elev=tuple(h.dxf.elevation), ext=tuple(h.dxf.extrusion), npaths=len(h.paths), area=area(pts), pts=pts)
    out[c['name']]=r
if len(sys.argv)>2:
    d=ezdxf.readfile(sys.argv[2]); h=list(d.modelspace().query('HATCH'))[0]; p=h.paths[0]; out['_ref']={'area':area([tuple(e.start)[:2] for e in p.edges]),'n':len(p.edges)}
print(json.dumps(out))`;
  const args = ["-c", script, JSON.stringify(cases)]; if (forced) args.push(refDxf);
  const r = cp.spawnSync("python3", args, { encoding: "utf8" }); if (r.status !== 0) { console.log("FAIL ezdxf script: " + r.stderr.slice(-300)); process.exit(1); }
  const o = JSON.parse(r.stdout), shoe = P => Math.abs(P.reduce((a, p, i) => a + p[0] * P[(i + 1) % P.length][1] - P[(i + 1) % P.length][0] * p[1], 0)) / 2;
  cases.filter(c => c.pts).forEach(c => { const e = o[c.name]; ok(c.mapped && e.errors === 0 && e.n === 1 && e.solid === 1 && e.pat === "SOLID" && e.npaths === 1, "ezdxf reads our saved " + c.name + " as one SOLID HATCH with one path, 0 recover errors");
    ok(Math.abs(e.area - shoe(c.pts)) < 1e-6 * Math.max(1, shoe(c.pts)), "ezdxf boundary area of " + c.name + " (" + e.area + ") equals the expected area from the input points (" + shoe(c.pts) + ")");
    ok(e.elev[2] === 0 && e.ext[0] === 0 && e.ext[1] === 0 && e.ext[2] === 1, c.name + ": saved HATCH has elevation 0 and extrusion 0,0,1 (as ezdxf reads it)"); });
  if (forced) { const e = o.sample_forced; ok(forced.mapped && e.errors === 0 && e.solid === 1 && Math.abs(e.area - o._ref.area) < 1e-3 && e.pts.length === o._ref.n, "real decoded sample boundary (forced solid in memory), saved: ezdxf area " + e.area.toFixed(3) + " equals the area ezdxf reads from the AutoCAD sample DXF HATCH (" + o._ref.area.toFixed(3) + "), " + e.pts.length + " points (sample file itself is a pattern fill; mapping test only)"); }
  else console.log("NOTE decoder part not run (set DWG_VENDOR and DWG_FIXTURES): only the synthetic ezdxf checks ran");
  // POINT/raw handle collisions with app-created entities (and duplicate source handles): every entity handle must stay unique, ezdxf must keep all entities, 0 recover errors
  { const hcases = [["low", ["E1", "1F", "100", "101"]], ["dup", ["E1", "E1", "E2"]], ["big", ["FFFFFF", "1000000", "FFFFFFF"]]];
    const hp = []; hcases.forEach(([n, hs]) => { const r = D.toDoc(DB(hs.map((h, i) => HT0(h, i))), 0); r.doc.cmd("LINE 0,0 5,0"); r.doc.cmd("CIRCLE 1,1 2"); r.doc.cmd("LINE 5,0 5,5"); const f = path.join(tmp, "hc_" + n + ".dxf"); fs.writeFileSync(f, C.toDXF(r.doc, { allowLoss: true })); hp.push({ name: n, file: f, n: hs.length + 3 }); });
    const hs2 = `import ezdxf,json,sys
from ezdxf import recover
out={}
for c in json.loads(sys.argv[1]):
    d,a=recover.readfile(c['file']); L=[e.dxf.handle for e in d.modelspace()]; pts=[e for e in d.modelspace() if e.dxftype()=='POINT']
    out[c['name']]={'n':len(L),'uniq':len(set(L)),'errors':len(a.errors),'points':len(pts),'z':sorted(set(p.dxf.location[2] for p in pts)),'want':c['n']}
print(json.dumps(out))`;
    const q = cp.spawnSync("python3", ["-c", hs2, JSON.stringify(hp)], { encoding: "utf8" }); if (q.status !== 0) { fail++; console.log("FAIL ezdxf handle script: " + q.stderr.slice(-300)); } else { const o = JSON.parse(q.stdout);
      hcases.forEach(([n, hs]) => { const e = o[n]; ok(e.n === e.want && e.uniq === e.n && e.errors === 0 && e.points === hs.length && e.z[0] === 2 && e.z.length === 1, "handle case " + n + ": POINT source handles + 3 app-created entities saved, ezdxf keeps all " + e.n + " entities with unique handles, " + e.points + " POINTs with Z 2, 0 recover errors"); }); } }
  // POINT: decoded sample POINTs -> our saved DXF -> ezdxf, compared with ezdxf reading the AutoCAD-written sample DXF (all in Python, X/Y/Z, count, audit)
  if (process.env.DWG_VENDOR && process.env.DWG_FIXTURES && refDxf && fs.existsSync(refDxf)) { try {
    const { LibreDwg } = await import(path.join(process.env.DWG_VENDOR, "package/dist/libredwg-web.js")); const lib = await LibreDwg.create(path.join(process.env.DWG_VENDOR, "package/wasm/")); const w = lib.wasmInstance;
    w.FS.writeFile("p.dwg", fs.readFileSync(path.join(process.env.DWG_FIXTURES, "example_2000.dwg"))); const db = lib.convert(w.dwg_read_file("p.dwg").data); const pts = db.entities.filter(e => e.type === "POINT").map(e => Object.assign({}, e, { ownerBlockRecordSoftId: "1F", layer: "A" }));
    const r = D.toDoc(DB(pts), 0); const f = path.join(tmp, "points.dxf"); fs.writeFileSync(f, C.toDXF(r.doc, { allowLoss: true }));
    const ps = `import ezdxf,json,sys
from ezdxf import recover
d,aud=recover.readfile(sys.argv[1]); a=sorted(tuple(round(c,6) for c in p.dxf.location) for p in d.modelspace().query('POINT'))
b=sorted(tuple(round(c,6) for c in p.dxf.location) for p in ezdxf.readfile(sys.argv[2]).modelspace().query('POINT'))
print(json.dumps({'errors':len(aud.errors),'ours':len(a),'ref':len(b),'same':a==b,'zs':sorted(set(x[2] for x in b))}))`;
    const q = cp.spawnSync("python3", ["-c", ps, f, refDxf], { encoding: "utf8" }); if (q.status !== 0) { fail++; console.log("FAIL ezdxf POINT script: " + q.stderr.slice(-300)); } else { const o = JSON.parse(q.stdout);
      ok(pts.length > 0 && r.doc.raw.filter(x => x.type === "POINT").length === pts.length && o.errors === 0 && o.ours === o.ref && o.same, "ezdxf reads " + o.ours + " POINTs (X,Y,Z) from our saved DXF identical to the " + o.ref + " POINTs ezdxf reads from the AutoCAD sample DXF, 0 recover errors (distinct Z values: " + o.zs.length + ")"); }
  } catch (e) { fail++; console.log("FAIL POINT decoder part: " + e.message); } }
  console.log(fail ? "FAIL " + fail : "ALL OK " + pass + " PASS"); process.exit(fail ? 1 : 0); })();
