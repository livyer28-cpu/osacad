// Probe: the corpus runner must find the file's real command, not one written inside a comment.
// Two real failures from the 440-file run: GridLabels.lsp opens with "; (defun c:xx ()" in a comment
// (real command c:entryFunction), and Excel.lsp only has commented-out (defun c:Get-Example ...),
// so it defines library functions and no command at all.
const fs = require("fs");
const { firstCommand } = require("./run_corpus.js");
let bad = 0;
const cases = [
  ["corpus_raw/dtgoitia_civil-autolisp/civil-autolisp-master/Dump folder/GridLabels.lsp", "ENTRYFUNCTION"],
  ["corpus_raw/chenhaibin_Utilitaires_AutoLisp/Utilitaires_AutoLisp-master/Bibliotheque/Excel.lsp", null],
];
for (const [rel, exp] of cases) {
  const src = fs.readFileSync("/tmp/corpus_raw/" + rel, "utf8");
  const got = firstCommand(src);
  const ok = got === exp;
  console.log((ok ? "PASS " : "FAIL ") + rel.split("/").pop() + " -> " + got + (ok ? "" : " (expected " + exp + ")"));
  if (!ok) bad++;
}
// a plain file with no comment trick must still be found, and a command inside a string must not be
const inline = [
  ["(defun c:FOO () 1)", "FOO"],
  ["; (defun c:BAR () 1)\n(defun c:BAZ () 2)", "BAZ"],
  ['(setq s "(defun c:QUX () 1)")', null],
];
for (const [src, exp] of inline) {
  const got = firstCommand(src);
  const ok = got === exp;
  console.log((ok ? "PASS " : "FAIL ") + JSON.stringify(src).slice(0, 44) + " -> " + got + (ok ? "" : " (expected " + exp + ")"));
  if (!ok) bad++;
}
console.log(bad ? "FAILURES: " + bad : "all first-command checks pass");
process.exit(bad ? 1 : 0);
