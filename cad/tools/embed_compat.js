// Re-embed the compatibility layer into the engine. The .lsp file and COMPAT_SRC must stay
// byte-identical: a stale copy silently reintroduces functions we removed (the load banner and
// vla-getattributes both came back that way). This is the step that catches it.
const fs = require("fs"), path = require("path");
const LSP = process.argv[2] || "/tmp/w/cnr_mobile_compat_v3.lsp";
const ENGINE = process.argv[3] || path.join(__dirname, "..", "lisp.js");
const src = fs.readFileSync(LSP, "utf8");
const lines = fs.readFileSync(ENGINE, "utf8").split("\n");
const at = lines.findIndex(l => l.startsWith("  const COMPAT_SRC = "));
if (at < 0) { console.error("no COMPAT_SRC line in " + ENGINE); process.exit(1); }
lines[at] = "  const COMPAT_SRC = " + JSON.stringify(src) + ";";
fs.writeFileSync(ENGINE, lines.join("\n"));
// verify by reading the engine back the same way the registry tool does
const back = fs.readFileSync(ENGINE, "utf8").split("\n").find(l => l.startsWith("  const COMPAT_SRC = "));
const parsed = JSON.parse(back.slice("  const COMPAT_SRC = ".length).replace(/;\s*$/, ""));
const same = parsed === src;
console.log((same ? "PASS " : "FAIL ") + "COMPAT_SRC is byte-identical to " + LSP + " (" + src.length + " chars)");
process.exit(same ? 0 : 1);
