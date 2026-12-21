// Probe: every handle in a saved DXF must be unique. Two identical handles make the file invalid;
// AutoCAD warns or refuses to open it, and the user may hand that file to someone else.
// This walks the writer's whole output - entities, blocks, tables and the OBJECTS section - and
// fails on any repeat, naming both places. It is a global check on purpose: fixing the two handles
// ezdxf happened to report would leave the next collision for a user to find.
const fs = require("fs"), path = require("path");
const C = require(path.join(__dirname, "..", "cadcore.js"));
const DIR = "/tmp/handle_probe";
fs.mkdirSync(DIR, { recursive: true });

// scan a DXF text: every (5, x) handle and every (105, x) DIMSTYLE handle, with the section and the
// nearest preceding 0-record so a failure says where it is
function scanHandles(txt) {
  const lines = txt.split(/\r?\n/);
  const out = [];
  let section = "?", record = "?", pending = null;
  for (let i = 0; i + 1 < lines.length; i += 2) {
    const code = lines[i].trim(), val = lines[i + 1].trim();
    if (code === "0") { record = val; if (val === "SECTION") pending = "?"; }
    else if (code === "2" && record === "SECTION" && pending === "?") { section = val; pending = null; }
    else if (code === "5" || code === "105") out.push({ h: val.toUpperCase(), section, record, line: i + 1 });
  }
  return out;
}
function dupes(txt) {
  const seen = new Map(), bad = [];
  for (const r of scanHandles(txt)) {
    if (!seen.has(r.h)) { seen.set(r.h, r); continue; }
    const first = seen.get(r.h);
    bad.push({ handle: r.h, first: first.section + "/" + first.record, again: r.section + "/" + r.record });
  }
  return bad;
}

// a file with the kinds of thing that have handles: entities, a user block, a layer, a text style
const fixture = (() => {
  const pairs = [["0","SECTION"],["2","HEADER"],["9","$ACADVER"],["1","AC1009"],["0","ENDSEC"],
    ["0","SECTION"],["2","TABLES"],
    ["0","TABLE"],["2","LAYER"],["70","1"],["0","LAYER"],["2","0"],["70","0"],["62","7"],["6","CONTINUOUS"],["0","ENDTAB"],
    ["0","TABLE"],["2","STYLE"],["70","1"],["0","STYLE"],["2","STANDARD"],["70","0"],["40","0.0"],["41","1.0"],["50","0.0"],["71","0"],["42","2.5"],["3","txt"],["4",""],["0","ENDTAB"],
    ["0","ENDSEC"],
    ["0","SECTION"],["2","BLOCKS"],
    ["0","BLOCK"],["8","0"],["2","*Model_Space"],["70","0"],["10","0.0"],["20","0.0"],["30","0.0"],["3","*Model_Space"],["1",""],["0","ENDBLK"],["8","0"],
    ["0","BLOCK"],["8","0"],["2","B1"],["70","0"],["10","0.0"],["20","0.0"],["30","0.0"],["3","B1"],["1",""],
    ["0","LINE"],["8","0"],["10","0.0"],["20","0.0"],["30","0.0"],["11","1.0"],["21","1.0"],["31","0.0"],
    ["0","ENDBLK"],["8","0"],["0","ENDSEC"],
    ["0","SECTION"],["2","ENTITIES"]];
  for (let i = 0; i < 6; i++) pairs.push(["0","LINE"],["8","0"],["10",String(i)],["20","0.0"],["30","0.0"],["11",String(i)],["21","5.0"],["31","0.0"]);
  pairs.push(["0","CIRCLE"],["8","0"],["10","3.0"],["20","3.0"],["30","0.0"],["40","2.0"]);
  pairs.push(["0","TEXT"],["8","0"],["10","1.0"],["20","1.0"],["30","0.0"],["40","2.0"],["1","x"]);
  pairs.push(["0","LWPOLYLINE"],["8","0"],["90","3"],["70","0"],["10","0.0"],["20","0.0"],["10","1.0"],["20","0.0"],["10","1.0"],["20","1.0"]);
  pairs.push(["0","ENDSEC"],["0","EOF"]);
  return pairs.map(p => p[0] + "\n" + p[1]).join("\n") + "\n";
})();
fs.writeFileSync(DIR + "/in.dxf", fixture);
const doc = C.loadDXF(fixture);
let out = null, err = null;
try { out = C.toDXF(doc); } catch (e) { err = e.message; }
let bad = 0;
const t = (n, ok, d) => { console.log((ok ? "PASS " : "FAIL ") + n + (d ? " :: " + d : "")); if (!ok) bad++; };
t("the fixture saves", out != null, err || "");
if (out) {
  fs.writeFileSync(DIR + "/out.dxf", out);
  const d = dupes(out);
  t("every handle in the saved file is unique", d.length === 0,
    d.slice(0, 4).map(x => x.handle + " in " + x.first + " and " + x.again).join("; ") || "no repeats");
  const inD = dupes(fixture);
  t("the fixture itself has no duplicate handles", inD.length === 0, inD.length ? JSON.stringify(inD.slice(0, 2)) : "clean");
}
console.log(bad ? "FAILURES: " + bad : "all handle checks pass");
process.exit(bad ? 1 : 0);
