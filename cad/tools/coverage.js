// Coverage as a SET OPERATION against registry.json (generated from the engine by gen_registry.js).
const fs = require("fs"), path = require("path");
const REG = path.join(__dirname, "registry.json");
if (!fs.existsSync(REG)) { console.error("registry.json missing - run: node harness/gen_registry.js"); process.exit(2); }
const R = JSON.parse(fs.readFileSync(REG, "utf8"));
const have = new Set(R.names);
const NEVER = new Set(R.stubs || []);   // defstub: the app or the OS owns the job
const GAP = new Set(R.gaps || []);     // defgap: fixable, counts as missing, never unachievable
const TSVARG = process.argv[2] || path.join(__dirname, "..", "data", "blocked_files_requirements.tsv");
const lines = fs.readFileSync(TSVARG, "utf8").split("\n").filter(l => l.trim() && !l.startsWith("#"));
let total = 0, clean = 0, achievable = 0, cleanAchievable = 0;
const missing = new Map(), never = new Map();
for (const ln of lines) {
  const c = ln.split("\t"); const names = (c[1] || "").split(/[;,\s]+/).filter(Boolean);
  if (!names.length) continue; total++;
  const bad = names.filter(n => !have.has(n.toUpperCase()));
  // unachievable if ANY missing name can never be implemented
  const onlyNever = bad.length > 0 && bad.some(b => NEVER.has(b.toUpperCase()));
  if (!onlyNever) achievable++;
  if (!bad.length) { clean++; if (!onlyNever) cleanAchievable++; }
  else bad.forEach(b => missing.set(b, (missing.get(b) || 0) + 1));
  bad.filter(b => NEVER.has(b.toUpperCase())).forEach(b => never.set(b, (never.get(b) || 0) + 1));
}
console.log(JSON.stringify({ registry_size: have.size, stub_count: NEVER.size, gap_count: GAP.size, total, clean, achievable, cleanAchievable,
  top: [...missing.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15), never: [...never.entries()].sort((a, b) => b[1] - a[1]) }, null, 1));
