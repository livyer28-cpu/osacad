// Which functions we do not have, ordered by how many corpus files stand behind each one.
// Two numbers per name, and they answer different questions:
//   files  - files whose source calls it and does not define it itself (static; a cross-file helper of the same
//            library counts too, so treat this as an upper bound on "blocked").
//   class  - what the engine actually does when the name is called: absent ("no function definition") or shipped
//            but refused ("... is not supported ...").
// Usage: node tools/missing_functions.js <corpus-root> [topN]
const fs = require("fs"), path = require("path");
const L = require(path.join(__dirname, "..", "lisp.js"));

const ROOT = process.argv[2] || "/tmp/corpus_raw";
const TOP = +(process.argv[3] || 30);

/* comments and strings go first, then the parameter lists: (defun *error* (msg) is a definition of *error*,
   not a call to msg, and an arglist is never nested so one pass with a flat group removes it. */
const strip = s => s.replace(/;[^\n]*/g, "").replace(/"(?:[^"\\]|\\.)*"/g, '""')
  .replace(/\((defun|lambda)\s+([^\s()]+)?\s*\([^()]*\)/gi, "($1 $2");
const files = [];
(function walk(d) { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name); if (e.isDirectory()) walk(p); else if (/\.lsp$/i.test(e.name)) files.push(p); } })(ROOT);

const callers = new Map();
const definedBy = new Map();   // name -> how many corpus files define it (a sibling helper is not an engine gap)
for (const f of files) {
  const src = strip(fs.readFileSync(f, "utf8"));
  const local = new Set();
  for (const d of src.matchAll(/\(defun\s+([^\s()]+)/gi)) { local.add(d[1].toUpperCase()); definedBy.set(d[1].toUpperCase(), (definedBy.get(d[1].toUpperCase()) || 0) + 1); }
  for (const m of src.matchAll(/\(([A-Za-z][A-Za-z0-9_:*<>=+\-\/!?.]*)/g)) {
    const nm = m[1].toUpperCase();
    if (nm.length < 2 || local.has(nm)) continue;
    if (!callers.has(nm)) callers.set(nm, new Set());
    callers.get(nm).add(f);
  }
}

// ask the engine, one name at a time, in a fresh interpreter with a host that has nothing
const I = L.create({});
const classify = nm => {
  try { I.eval("(" + nm.toLowerCase() + ")"); return "callable"; }
  catch (e) {
    const m = String(e.message || "");
    if (/^no function definition/i.test(m)) return "absent";
    if (/is not supported/i.test(m)) return "refused";
    return "present";   // it exists and complained about its arguments, which is what a real function does
  }
};

const rows = [];
for (const [nm, set] of callers) {
  const c = classify(nm);
  if (c === "callable" || c === "present") continue;
  rows.push([nm, set.size, c, definedBy.get(nm) || 0]);
}
rows.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
const absentAll = rows.filter(r => r[2] === "absent"), refused = rows.filter(r => r[2] === "refused");
const absent = absentAll.filter(r => r[3] === 0);          // nobody in the corpus defines it either: ours to write
const sibling = absentAll.filter(r => r[3] > 0);          // a helper of the same library: the user must load its file
console.log("files scanned: " + files.length);
console.log("names we do not have at all: " + absent.length + " | names we ship but refuse: " + refused.length);
console.log("");
console.log("ABSENT - name, files, files_calling_it   (nothing in the corpus defines these either: ours)");
for (const r of absent.slice(0, TOP)) console.log(r[0].toLowerCase() + "," + r[1]);
console.log("");
console.log("REFUSED - name, files, files_calling_it");
for (const r of refused.slice(0, TOP)) console.log(r[0].toLowerCase() + "," + r[1]);
console.log("");
console.log("SIBLING - called here, defined in another corpus file: " + sibling.length + " names, " + sibling.reduce((a, r) => a + r[1], 0) + " file-references (the user must load that file; not an engine gap)");
for (const r of sibling.slice(0, 10)) console.log("  " + r[0].toLowerCase() + "," + r[1] + ",defined_in_files=" + r[3]);
console.log("absent names with exactly one file: " + absent.filter(r => r[1] === 1).length);
console.log("files behind the top absent name: " + (absent[0] ? absent[0][1] : 0));
