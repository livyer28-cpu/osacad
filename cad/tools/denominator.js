// Usage: node denominator.js <run-file.tsv> <corpus-root>
// How many of the 440 corpus files could realistically run on a phone at all?
// Method: scan each file's source (comments and string literals blanked) for facilities that only
// exist on a desktop CAD, then cross-tab with the measured outcome from the last corpus run.
// A file is counted out for the FIRST desktop-only facility in this order, so the counts add up.
const fs = require("fs");
const strip = s => { let o = "", q = false; for (let i = 0; i < s.length; i++) { const c = s[i];
  if (q) { o += " "; if (c === "\\") { o += " "; i++; } else if (c === '"') q = false; continue; }
  if (c === '"') { q = true; o += " "; continue; }
  if (c === ";") { while (i < s.length && s[i] !== "\n") i++; continue; } o += c; } return o; };
const RULES = [
  ["DCL dialog", /load_dialog|new_dialog|action_tile|start_dialog|unload_dialog|\bdcl_/i],
  ["COM/ActiveX object", /vlax-create-object|vlax-get-object|vlax-invoke-method|vlax-import-type-library|Excel\.Application|Scripting\.FileSystemObject/i],
  ["Windows registry", /vl-registry-/i],
  ["external program", /startapp|\bcommand\b[^)]*"shell"|vl-file-delete|vl-file-rename|dos_/i],
  ["ObjectDBX", /odbx_|objectdbx/i],
  ["plot/publish", /\bcommand\b[^)]*"(plot|publish|_-plot)"/i],
  ["file picker", /getfiled/i],
  ["file read/write", /\(open\s|\(close\s|findfile|vl-file-|write-line|read-line|read-char/i],
];
const RUN = process.argv[2] || "/tmp/corpus_run7.txt";
const ROOT = process.argv[3] || "/tmp/corpus_raw";
const rows = fs.readFileSync(RUN, "utf8").split("\n").filter(l => l.includes("\t"));
const out = new Map();
for (const l of rows) { const [f, cause, detail] = l.split("\t"); out.set(f, { cause, detail: detail || "" }); }
const files = [...out.keys()];
const buckets = {}, cross = {};
for (const f of files) {
  let src = ""; try { src = strip(fs.readFileSync(ROOT + "/" + f, "utf8")); } catch (e) { src = ""; }
  let why = "runnable";
  for (const [name, re] of RULES) if (re.test(src)) { why = name; break; }
  buckets[why] = (buckets[why] || 0) + 1;
  cross[why] = cross[why] || {};
  const c = out.get(f).cause;
  cross[why][c] = (cross[why][c] || 0) + 1;
}
const order = ["runnable", ...RULES.map(r => r[0])];
console.log("files scanned: " + files.length);
for (const k of order) if (buckets[k]) {
  const det = Object.entries(cross[k]).sort((a, b) => b[1] - a[1]).map(([a, b]) => a + " " + b).join(", ");
  console.log(String(buckets[k]).padStart(4) + "  " + k + "   [" + det + "]");
}
const runnable = buckets["runnable"] || 0;
console.log("--- denominator: " + runnable + " of " + files.length + " files have no desktop-only facility in their source");
const rc = cross["runnable"] || {};
console.log("    of those: completed " + (rc["completed"] || 0) + ", loaded-no-command " + (rc["library, no command"] || 0) + ", needs input " + (rc["needs user input"] || 0) + ", missing name " + (rc["missing name"] || 0) + ", unsupported " + (rc["unsupported function"] || 0) + ", runtime error " + (rc["runtime error"] || 0) + ", DCL " + (rc["needs DCL/dialog"] || 0));
// What stands between the runnable programs and the end: the names and functions they hit most.
const names = {}, unsup = {};
for (const f of files) {
  let src = ""; try { src = strip(fs.readFileSync(ROOT + "/" + f, "utf8")); } catch (e) { continue; }
  if (RULES.some(([, re]) => re.test(src))) continue;
  const o = out.get(f);
  if (o.cause === "missing name") names[o.detail] = (names[o.detail] || 0) + 1;
  if (o.cause === "unsupported function") { const k = o.detail.split(" is not supported")[0]; unsup[k] = (unsup[k] || 0) + 1; }
}
const top = (o, n) => Object.entries(o).sort((a, b) => b[1] - a[1]).slice(0, n).map(([a, b]) => a + " (" + b + ")").join(", ");
console.log("--- missing names inside the denominator: " + top(names, 12));
console.log("--- unsupported functions inside the denominator: " + top(unsup, 12));
