// One source of truth for "what exists": read the engine's own source.
//   builtins - def("NAME" / defg("NAME"      specials - case "NAME":
//   compat   - (defun NAME in the embedded compat layer (overrides a reserved stub)
//   stubs    - a def whose body only throws "not supported" / "not available in OSACAD"
const fs = require("fs"), path = require("path");
const ENGINE = path.join(__dirname, "..", "engine", "lisp.js");
const src = fs.readFileSync(ENGINE, "utf8");
const impl = new Set(), stubs = new Set();
const re = /\bdefg?\("([A-Za-z0-9*+\/<>=!?:_-]+)"\s*,([\s\S]{0,300}?)\);\s*\n/g;
let m;
while ((m = re.exec(src))) impl.add(m[1].toUpperCase());
// stubs are registered explicitly in the engine: defstub("NAME", reason)
for (const c of src.matchAll(/defstub\("([A-Za-z0-9*+\/<>=!?:_-]+)"/g)) { const nm = c[1].toUpperCase(); stubs.add(nm); impl.delete(nm); }
for (const c of src.matchAll(/case "([A-Za-z0-9*+\/<>=!?:_-]+)":/g)) impl.add(c[1].toUpperCase());
const line = src.split("\n").find(l => l.startsWith("  const COMPAT_SRC = "));
if (line) {
  let compat = "";
  try { compat = JSON.parse(line.slice("  const COMPAT_SRC = ".length).replace(/;\s*$/, "")); } catch (e) { compat = ""; }
  for (const c of compat.matchAll(/\(defun\s+([A-Za-z0-9*+\/<>=!?:_-]+)/g)) { const nm = c[1].toUpperCase(); stubs.delete(nm); impl.add(nm); }
}
const names = [...impl].sort();
fs.writeFileSync(path.join(__dirname, "registry.json"), JSON.stringify({ generated_from: "engine/lisp.js", count: names.length, stub_count: stubs.size, names, stubs: [...stubs].sort() }));
console.log("registry: " + names.length + " implemented, " + stubs.size + " reserved stubs");
