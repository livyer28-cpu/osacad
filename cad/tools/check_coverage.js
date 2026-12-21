// Name coverage as a set operation, plus a manifest consistency check.
// The pinned manifest's first column IS the TSV path, so the two must agree line for line;
// if they drift, a coverage number is measuring a different file set than the one we ran.
const fs = require("fs"), path = require("path");
const TSV = process.argv[2] || path.join(__dirname, "..", "data", "blocked_files_requirements.tsv");
const MAN = process.argv[3] || path.join(__dirname, "..", "data", "corpus_manifest.csv");
const tsvPaths = fs.readFileSync(TSV, "utf8").split("\n").filter(l => l.trim() && !l.startsWith("#")).map(l => l.split("\t")[0]);
if (fs.existsSync(MAN)) {
  const manPaths = fs.readFileSync(MAN, "utf8").split("\n").filter(Boolean).slice(1).map(l => { const m = l.match(/^"((?:[^"]|"")*)"|^([^,]*)/); return (m[1] !== undefined ? m[1].replace(/""/g, '"') : m[2]); });
  const tsvSet = new Set(tsvPaths), manSet = new Set(manPaths);
  const onlyTsv = tsvPaths.filter(p => !manSet.has(p)).length;
  const onlyMan = manPaths.filter(p => !tsvSet.has(p)).length;
  console.log("manifest: " + manPaths.length + " rows, " + tsvPaths.length + " tsv rows, " + onlyTsv + " only in tsv, " + onlyMan + " only in manifest");
  if (onlyTsv || onlyMan) console.log("WARNING: manifest and requirement list disagree; the coverage number below may cover a different file set");
} else {
  console.log("manifest: not found at " + MAN + " (skipped)");
}
require("./coverage.js");
