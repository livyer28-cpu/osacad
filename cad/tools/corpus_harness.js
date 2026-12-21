#!/usr/bin/env node
// THE corpus harness. One script, one set of numbers, so two teams stop disagreeing.
// Usage:  node corpus_harness.js <pack-dir> <corpus-root> <requirements.tsv> [limit]
//   <pack-dir>         a directory holding engine/lisp.js, engine/cadcore.js and harness/stub_host.js
//   <corpus-root>      the directory the tsv paths are relative to (the unzipped corpus)
//   <requirements.tsv> one file path per line (first column), as shipped in the handover data/
// Nothing here reads our repository: it needs only node and that pack.
//
// THE SEVEN NUMBERS AND WHAT EACH ONE MEANS (a file lands in exactly one):
//   library, no command   the file defines no (defun c:NAME) once comments and string literals are removed
//   completed            it had a command and the run reached the end without an error
//   needs user input     the run stopped at a prompt: the scripted user ran out of valid answers or the
//                        command cancelled. The scripted user is part of this harness, not of the file
//   needs DCL/dialog     the error or the source names a DCL dialog (load_dialog/new_dialog/action_tile/...)
//   missing name         the error is "no function definition: X"
//   unsupported function the error is "X is not supported ..."
//   runtime error        any other error, including a per-file timeout (the detail line says TIMEOUT)
// PRECEDENCE when a file could fit two: "no command" first; then "completed"; then, for a file that failed,
// a DCL/dialog call anywhere in its source (comments and strings removed) makes it "needs DCL/dialog" whatever
// error it hit, because that is a property of the file; otherwise the single error it raised is classified in
// this order - cancelled -> needs user input; no function definition -> missing name; is not supported ->
// unsupported function; dcl/dialog in the error text -> needs DCL/dialog; everything else -> runtime error.
// The first matching rule wins; there is no double counting.
"use strict";
const fs = require("fs"), path = require("path");
const PACK = process.argv[2], ROOT = process.argv[3], TSV = process.argv[4], LIMIT = Number(process.argv[5] || 1e6);
if (!PACK || !ROOT || !TSV) { console.error("usage: node corpus_harness.js <pack-dir> <corpus-root> <requirements.tsv> [limit]"); process.exit(2); }
const L = require(path.join(PACK, "engine", "lisp.js"));
const C = require(path.join(PACK, "engine", "cadcore.js"));
const { makeStub } = require(path.join(PACK, "harness", "stub_host.js"));
const PER_FILE_MS = 4000, MAX_ANSWERS = 200;

function stripComments(src) { let out = "", inStr = false, i = 0;
  while (i < src.length) { const ch = src[i];
    if (inStr) { out += " "; if (ch === "\\") { if (i + 1 < src.length) { out += " "; i += 2; continue; } } else if (ch === '"') inStr = false; i++; continue; }
    if (ch === '"') { inStr = true; out += " "; i++; continue; }
    if (ch === ";") { while (i < src.length && src[i] !== "\n") i++; continue; }
    out += ch; i++; }
  return out; }
function firstCommand(src) { const m = /\(defun\s+c:([A-Za-z0-9_*-]+)/i.exec(stripComments(src)); return m ? m[1].toUpperCase() : null; }
// the scripted user: a person could do every one of these - pick an object that exists, choose an offered keyword
const STUB_ENT = "e1";
function answerForRequest(req) {
  const k = (req && (req.kind || req.type)) || "";
  if (/entsel|ename|select|ssget|pick/i.test(k)) return { ent: STUB_ENT, pt: [0, 0, 0] };
  if (/kword/i.test(k)) { const kw = String((req && req.kw) || "").trim().split(/\s+/)[0]; return { text: kw || "A" }; }
  if (/point|corner|getpoint/i.test(k)) return { pt: [0, 0, 0] };
  if (/dist|real|number|int/i.test(k)) return { text: "10" };
  if (/angle/i.test(k)) return { text: "0" };
  return { text: "A" };
}
function classify(msg, src) {
  if (/cancel/i.test(msg)) return ["needs user input", msg.slice(0, 60)];
  if (/no function definition:\s*([A-Za-z0-9*+/<>=!?:-]+)/i.test(msg)) return ["missing name", RegExp.$1];
  if (/is not supported/i.test(msg)) return ["unsupported function", msg.split(":")[0]];
  if (/dcl|dialog|load_dialog|new_dialog/i.test(msg) || /dcl_|load_dialog|new_dialog/i.test(src)) return ["needs DCL/dialog", msg.slice(0, 60)];
  return ["runtime error", msg.slice(0, 100)];
}
const withTimeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error("TIMEOUT " + ms + "ms")), ms))]);
(async () => {
  const rows = fs.readFileSync(TSV, "utf8").split("\n").filter(l => l.trim() && !l.startsWith("#")).map(l => l.split("\t")[0]).slice(0, LIMIT);
  const counts = {}, detail = [];
  const bump = c => counts[c] = (counts[c] || 0) + 1;
  for (const rel of rows) {
    let src = "";
    try { src = fs.readFileSync(path.join(ROOT, rel.replace(/^corpus_raw\//, "corpus_raw/")), "utf8"); }
    catch (e) { const p2 = path.join(ROOT, rel); try { src = fs.readFileSync(p2, "utf8"); } catch (e2) { bump("runtime error"); detail.push([rel, "runtime error", "unreadable: " + e2.message.slice(0, 60)]); continue; } }
    let asked = 0;
    const stub = makeStub(C, L, { ask: async req => { if (++asked > MAX_ANSWERS) return { cancel: true }; return answerForRequest(req); } });
    const I = stub.engine;
    let outcome;
    try {
      I.load(src);
      const cmd = firstCommand(src);
      if (!cmd) outcome = ["library, no command", ""];
      else { await withTimeout(I.runAsync(cmd), PER_FILE_MS); outcome = ["completed", ""]; }
    } catch (e) {
      const m = (e && e.message) || String(e);
      /* a DCL program is a property of the file, not of the error it happens to hit first: a dialog program
         that also calls a missing function is still a dialog program, so this check comes before the error */
      if (/dcl_|load_dialog|new_dialog|action_tile|start_dialog/i.test(src)) outcome = ["needs DCL/dialog", m.slice(0, 60)];
      else outcome = /^TIMEOUT/.test(m) ? ["runtime error", "TIMEOUT " + m] : classify(m, src);
    }
    bump(outcome[0]); detail.push([rel, outcome[0], outcome[1]]);
  }
  const order = ["library, no command", "completed", "needs user input", "needs DCL/dialog", "missing name", "unsupported function", "runtime error"];
  const say = s => process.stdout.write(s + "\n");
  say("# corpus harness - one number per file, seven buckets, the rules are in the header of this script");
  say("# files: " + rows.length);
  for (const k of order) say(k + ": " + (counts[k] || 0));
  say("# per-file detail (file<TAB>bucket<TAB>detail):");
  for (const r of detail) say(r.join("\t"));
})();
