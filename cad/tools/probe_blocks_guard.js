// Measurement, not a fix: does the BLOCKS guard fire when nothing is actually lost?
// An ezdxf-written R12 file keeps its entities in the *Model_Space block as well as in ENTITIES, and our
// reader flags "$Model_Space, $Paper_Space" as blocks it cannot edit, which blocks the save. This probe
// loads that file, records the guard, saves a copy with allowLoss, and measures what the copy lost:
// entity counts by type, block names and handles, compared with ezdxf's own reading of both files.
// It exits 0 whatever the answer is - the decision belongs to the parent, not to this script.
const fs = require("fs"), path = require("path"), cp = require("child_process");
const C = require(path.join(__dirname, "..", "cadcore.js"));
const DIR = "/tmp/blocks_guard_probe"; fs.mkdirSync(DIR, { recursive: true });
const IN = DIR + "/ezdxf_r12.dxf", OUT = DIR + "/ezdxf_r12_saved.dxf";

const gen = `
import ezdxf
d = ezdxf.new("R12"); m = d.modelspace()
m.add_polyline2d([(0,0),(10,0),(10,10)])
m.add_polyline3d([(0,40,0),(50,40,2.5),(50,45,12)])
m.add_line((0,0),(5,5))
m.add_circle((3,3), 2)
d.saveas(r"${IN}")
print("ok")
`;
const g = cp.spawnSync("python3", ["-c", gen], { encoding: "utf8" });
if (g.status !== 0) { console.log("FAIL could not build the fixture: " + (g.stderr || "").slice(0, 300)); process.exit(1); }

const doc = C.loadDXF(fs.readFileSync(IN, "utf8"));
const guard = (doc.loss || []).filter(m => /BLOCKS not editable/.test(m));
let blocked = null, saved = null;
try { saved = C.toDXF(doc); } catch (e) { blocked = e.message; }
if (saved) fs.writeFileSync(OUT, saved);
else fs.writeFileSync(OUT, C.toDXF(doc, { allowLoss: true }));

const measure = (file) => {
  const py = `
import ezdxf, json
from collections import Counter
d = ezdxf.readfile(r"${file}")
msp = d.modelspace()
a = d.audit()
print(json.dumps({
  "version": d.dxfversion,
  "msp": dict(Counter(e.dxftype() for e in msp)),
  "blocks": sorted(b.name for b in d.blocks),
  "handles": sorted(e.dxf.handle for e in msp),
  "audit_errors": len(a.errors), "audit_fixes": len(a.fixes)}))
`;
  const r = cp.spawnSync("python3", ["-c", py], { encoding: "utf8" });
  if (r.status !== 0) return null;
  return JSON.parse(r.stdout.trim().split("\n").pop());
};
const before = measure(IN), after = measure(OUT);
console.log("guard fired on read : " + (guard.length ? "yes - " + guard[0].slice(0, 110) : "no"));
console.log("save blocked        : " + (blocked ? "yes" : "no"));
console.log("before (ezdxf)      : " + JSON.stringify(before));
console.log("after  (ezdxf)      : " + JSON.stringify(after));
const lost = before && after ? {
  entities: JSON.stringify(before.msp) !== JSON.stringify(after.msp),
  blocks: JSON.stringify(before.blocks) !== JSON.stringify(after.blocks),
  handles: JSON.stringify(before.handles) !== JSON.stringify(after.handles),
} : null;
console.log("measured loss       : " + (lost ? JSON.stringify(lost) : "could not measure"));
console.log(lost && !lost.entities && !lost.blocks ? "RESULT: guard fires, and nothing measured was lost - a decision for the parent" : "RESULT: the guard is protecting something real, or the measurement failed");
process.exit(lost ? 0 : 1);
