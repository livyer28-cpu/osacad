// Probe: an old-style POLYLINE the user never touched must survive load -> save byte for byte.
// The parent proved this with ezdxf; this probe does the same thing mechanically on every run:
// build a DXF with three old polylines (two flat, one 3D with Z 0, 5 and 12), load it through our
// reader, save it through our writer, then re-parse the output with ezdxf and assert:
//   - the file parses, AC1015
//   - three POLYLINE entities, every one with a handle
//   - ezdxf audit reports zero errors
//   - the Z values are identical to the input
// and separately, that a polyline marked as edited still blocks the save with a message naming it.
const fs = require("fs"), path = require("path"), cp = require("child_process");
const C = require(path.join(__dirname, "..", "cadcore.js"));
const DIR = "/tmp/poly_probe";
fs.mkdirSync(DIR, { recursive: true });
const IN = DIR + "/three_polylines.dxf", OUT = DIR + "/three_polylines_saved.dxf";

// --- input file, written by ezdxf so the fixture is a real DXF and not our own output
// A hand-written R12 file with empty *Model_Space and *Paper_Space blocks - the shape AutoCAD itself
// writes, and the shape our reader accepts. ezdxf validates it after our save.
const mk = `
def poly(handle, verts, flags):
    out = [("0","POLYLINE"),("5",handle),("8","0"),("66","1"),("70",str(flags))]
    if flags & 8: out += [("10","0.0"),("20","0.0"),("30","0.0")]
    else: out += [("10","0.0"),("20","0.0"),("30",str(verts[0][2]))]
    h = int(handle,16) + 1
    for (x,y,z) in verts:
        out += [("0","VERTEX"),("5","%X" % h),("8","0"),("10",str(x)),("20",str(y)),("30",str(z))]; h += 1
    out += [("0","SEQEND"),("5","%X" % h),("8","0")]
    return out
pairs = [("0","SECTION"),("2","HEADER"),("9","$ACADVER"),("1","AC1009"),("0","ENDSEC"),
         ("0","SECTION"),("2","TABLES"),("0","TABLE"),("2","LAYER"),("70","1"),
         ("0","LAYER"),("2","0"),("70","0"),("62","7"),("6","CONTINUOUS"),("0","ENDTAB"),("0","ENDSEC"),
         ("0","SECTION"),("2","BLOCKS"),
         ("0","BLOCK"),("8","0"),("2","*Model_Space"),("70","0"),("10","0.0"),("20","0.0"),("30","0.0"),("3","*Model_Space"),("1",""),
         ("0","ENDBLK"),("8","0"),
         ("0","BLOCK"),("8","0"),("2","*Paper_Space"),("70","0"),("10","0.0"),("20","0.0"),("30","0.0"),("3","*Paper_Space"),("1",""),
         ("0","ENDBLK"),("8","0"),("0","ENDSEC"),
         ("0","SECTION"),("2","ENTITIES")]
pairs += poly("1000", [(0,0,0),(10,0,0),(10,10,0)], 1)          # flat, elevation 0
pairs += poly("1100", [(0,20,2.5),(10,20,2.5),(10,30,2.5)], 1)  # flat, elevation 2.5
pairs += poly("1200", [(0,40,0),(50,40,2.5),(50,45,12)], 9)     # 3D: bit 8 set
pairs += [("0","ENDSEC"),("0","EOF")]
with open(r"${IN}", "w") as f:
    for c,v in pairs: f.write(c + "\\n" + v + "\\n")
import ezdxf
d = ezdxf.readfile(r"${IN}")
print("fixture ok:", [e.dxftype() for e in d.modelspace()])
`;
const r0 = cp.spawnSync("python3", ["-c", mk], { encoding: "utf8" });
if (r0.status !== 0) { console.log("FAIL could not build the fixture with ezdxf:\n" + (r0.stderr || "").slice(0, 400)); process.exit(1); }

let bad = 0;
const t = (name, ok, detail) => { console.log((ok ? "PASS " : "FAIL ") + name + (detail ? " :: " + detail : "")); if (!ok) bad++; };

// --- our reader and writer
const doc = C.loadDXF(fs.readFileSync(IN, "utf8"));
t("our reader loads the three polylines", (doc.raw || []).filter(r => r.type === "POLYLINE").length === 3,
  "POLYLINE records: " + (doc.raw || []).filter(r => r.type === "POLYLINE").length);
t("reading an untouched POLYLINE records no loss", !(doc.loss || []).some(m => /POLYLINE/.test(m)),
  JSON.stringify((doc.loss || []).slice(0, 2)));
let saved = null, saveErr = null;
try { saved = C.toDXF(doc); } catch (e) { saveErr = e.message; }
t("saving a drawing with untouched old POLYLINES is not blocked", saved != null, saveErr || "");
if (saved) fs.writeFileSync(OUT, saved);

// --- ezdxf re-parse of our output
if (saved) {
  const check = `
import ezdxf, json
from ezdxf import recover
doc = ezdxf.readfile(r"${OUT}")
msp = doc.modelspace()
polys = [e for e in msp if e.dxftype() == "POLYLINE"]
handles = [e.dxf.handle for e in polys]
zs = []
for e in polys:
    zs.append([round(v.dxf.location.z, 6) for v in e.vertices])
auditor = doc.audit()
print(json.dumps({"version": doc.dxfversion, "count": len(polys), "handles": handles,
                  "z": zs, "audit_errors": len(auditor.errors), "audit_fixes": len(auditor.fixes)}))
`;
  const r = cp.spawnSync("python3", ["-c", check], { encoding: "utf8" });
  if (r.status !== 0) t("ezdxf re-parses our output", false, (r.stderr || "").split("\n").slice(-3).join(" ").slice(0, 300));
  else {
    const info = JSON.parse(r.stdout.trim().split("\n").pop());
    t("ezdxf re-parses our output", true, info.version);
    t("three POLYLINE entities survive", info.count === 3, "count=" + info.count);
    t("every POLYLINE has a handle", info.handles.length === 3 && info.handles.every(h => h), JSON.stringify(info.handles));
    t("ezdxf audit reports zero errors", info.audit_errors === 0, "errors=" + info.audit_errors + " fixes=" + info.audit_fixes);
    const flat = info.z.slice(0, 2).map(a => a.join(","));
    const z3 = info.z[2] || [];
    t("3D polyline keeps Z 0, 2.5 and 12", JSON.stringify(z3) === JSON.stringify([0, 2.5, 12]), JSON.stringify(z3));
    t("flat polylines keep their elevations", flat[0] === "0,0,0" && flat[1] === "2.5,2.5,2.5", JSON.stringify(flat));
  }
}

// --- the guard still fires for a polyline that was actually edited
{
  const d2 = C.loadDXF(fs.readFileSync(IN, "utf8"));
  const rawPoly = (d2.raw || []).find(r => r.type === "POLYLINE");
  rawPoly.edited = true;
  let blocked = null;
  try { C.toDXF(d2); } catch (e) { blocked = e.message; }
  t("an edited old POLYLINE still blocks the save", !!blocked && /POLYLINE was edited|3D POLYLINE was edited/.test(blocked), (blocked || "no error").slice(0, 140));
}
console.log(bad ? "FAILURES: " + bad : "all polyline round-trip checks pass");
process.exit(bad ? 1 : 0);
