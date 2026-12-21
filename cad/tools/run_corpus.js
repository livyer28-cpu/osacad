// Executes the blocked corpus files, one at a time, in a fresh engine each time.
// Classifies by cause, not pass/fail. Usage: node run_corpus.js <requirements.tsv> <corpus root> [limit]
const fs = require("fs"), path = require("path");
// Works in both layouts: inside the handover pack the engine sits in ../engine/, in the repo it is
// next to this folder's parent. Same file either way, so a probe can run against the repo engine.
const engineDir = fs.existsSync(path.join(__dirname, "..", "engine", "lisp.js")) ? path.join(__dirname, "..", "engine") : path.join(__dirname, "..");
const L = require(path.join(engineDir, "lisp.js"));
const C = require(path.join(engineDir, "cadcore.js"));
const { makeStub } = require("./stub_host.js");
const TSV = process.argv[2], ROOT = process.argv[3], LIMIT = Number(process.argv[4] || 1000);
const lines = TSV ? fs.readFileSync(TSV, "utf8").split("\n").filter(l => l.trim() && !l.startsWith("#")) : [];
const files = lines.map(l => l.split("\t")[0]).slice(0, LIMIT);
const PER_FILE_MS = 4000;

// 0.31.313: strip LISP comments before looking for the command. GridLabels.lsp opens with
// "; (defun c:xx ()" and the old matcher took that literally, then failed with "no LISP command
// named XX" - a harness bug counted as an engine error. Strings are kept, so a "(defun c:" inside a
// string literal is not a definition either.
function stripComments(src) {
  let out = "", inStr = false, i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (inStr) { out += " "; if (ch === "\\") { if (i + 1 < src.length) { out += " "; i += 2; continue; } } else if (ch === '"') inStr = false; i++; continue; }
    if (ch === '"') { inStr = true; out += ch; i++; continue; }
    if (ch === ";") { while (i < src.length && src[i] !== "\n") i++; continue; }
    out += ch; i++;
  }
  return out;
}

// The scripted user. Every answer here is something a person could actually do at that prompt:
// pick an object that exists in the drawing, choose one of the offered keywords, type a number.
// What it must NOT do is satisfy a prompt the engine should have rejected - the validation stays.
// 0.31.317: entsel used to be answered with the text "A", so every selection prompt re-asked and the
// file ended in "too many invalid answers". The stub drawing has three entities, so a real one is used.
const STUB_ENT = "e1";
function answerForRequest(req) {
  const k = (req && (req.kind || req.type)) || "";
  if (/entsel|ename|select|ssget|pick/i.test(k)) return { ent: STUB_ENT, pt: [0, 0, 0] };
  if (k === "kword" || /kword/i.test(k)) { const kw = String((req && req.kw) || "").trim().split(/\s+/)[0]; return { text: kw || "A" }; }
  if (/point|corner|getpoint/i.test(k)) return { pt: [0, 0, 0] };
  if (/dist|real|number|int/i.test(k)) return { text: "10" };
  if (/angle/i.test(k)) return { text: "0" };
  if (/str|text/i.test(k)) return { text: "A" };
  return { text: "A" };
}

function firstCommand(src) {
  const code = stripComments(src);
  const re = /\(defun\s+c:([A-Za-z0-9_*-]+)/gi;
  const m = re.exec(code);
  return m ? m[1].toUpperCase() : null;
}
/* 0.31.338 (parent's decision): files that cannot run on a phone for a reason the engine cannot fix are named here,
   with the reason, so a shrinking number is explained instead of silently dropped. This does not change the seven
   buckets; it is reported beside them. */
function outOfScope() {
  const fs = require("fs"), path = require("path");
  const f = path.join(__dirname, "..", "data", "out_of_scope.tsv");
  if (!fs.existsSync(f)) return [];
  return fs.readFileSync(f, "utf8").split("\n").filter(l => l && !l.startsWith("#")).map(l => l.split("\t")).map(([p2, why]) => ({ path: p2, why }));
}
module.exports = { outOfScope, firstCommand, stripComments, classifyError, answerForRequest, STUB_ENT };
function classifyError(msg) {
  if (/no function definition:\s*([A-Za-z0-9*+/<>=!?:-]+)/i.test(msg)) return { cause: "missing name", detail: RegExp.$1 };
  if (/is not supported/i.test(msg)) return { cause: "unsupported function", detail: msg.split(":")[0] };
  if (/dcl|dialog|load_dialog|new_dialog/i.test(msg)) return { cause: "needs DCL/dialog", detail: msg.slice(0, 80) };
  if (/Function cancelled|cancel/i.test(msg)) return { cause: "needs user input", detail: msg.slice(0, 60) };
  return { cause: "runtime error", detail: msg.slice(0, 100) };
}
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("TIMEOUT " + ms + "ms")), ms))]);

// Only run the sweep when this file is the program; the probe requires it just for firstCommand.
if (require.main === module) (async () => {
  const rows = [], counts = {};
  const bump = c => counts[c] = (counts[c] || 0) + 1;
  for (const rel of files) {
    const p = path.join(ROOT, rel.replace(/^corpus_raw\//, "corpus_raw/"));
    let src = "";
    try { src = fs.readFileSync(p, "utf8"); } catch (e) { rows.push([rel, "unreadable", e.message.slice(0, 60)]); bump("unreadable"); continue; }
    // per-file prompt script: answer whatever the file asks for, by kind, so a file that only wants a
    // point, a distance or a string can be driven through. Nothing here is a real user answer - it is
    // the smallest plausible value of the right type, and a file that needs a specific value will fail
    // later on its own terms rather than being cancelled at the first prompt.
    const answers = [];
    const answerFor = answerForRequest;
    let asked = 0;
    const stub = makeStub(C, L, { ask: async req => { if (++asked > 200) return { cancel: true }; return answerFor(req); } });
    const I = stub.engine;
    let outcome;
    const t0 = Date.now();
    try {
      I.load(src);                                  // definitions only: no prompts yet
      const cmd = firstCommand(src);
      if (!cmd) { outcome = { cause: "library, no command" }; }
      else {
        await withTimeout(I.runAsync(cmd), PER_FILE_MS);
        outcome = { cause: "completed" };
      }
    } catch (e) {
      const m = e.message || String(e);
      if (/^TIMEOUT/.test(m)) outcome = { cause: "timeout" };
      else if (/dcl_|load_dialog|new_dialog/i.test(src)) outcome = { cause: "needs DCL/dialog", detail: m.slice(0, 60) };
      else outcome = classifyError(m);
    }
    const ms = Date.now() - t0;
    rows.push([rel, outcome.cause, outcome.detail || "", ms + "ms"]);
    bump(outcome.cause);
  }
  for (const r of rows) console.log(r.join("\t"));
  console.log("---");
  console.log("files: " + files.length);
  for (const [k, v] of Object.entries(counts).sort((a, b) => b[1] - a[1])) console.log(k + ": " + v);
})();
