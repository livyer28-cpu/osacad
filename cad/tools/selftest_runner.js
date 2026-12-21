// Self-test for the corpus runner. The runner is a measuring instrument: a bug in it silently
// distorts every distribution we report, so these three hand-built cases are checked on every run.
// Each case is a real misclassification that happened once: a defun inside a comment was taken as
// the file's command, a defun inside a string literal was taken as a command, and a library with no
// command was reported as an engine failure.
const { firstCommand, stripComments, classifyError, answerForRequest, STUB_ENT } = require("./run_corpus.js");
const fs = require("fs");
const dir = "/tmp/selftest_runner";
let bad = 0;
const t = (name, got, exp) => { const ok = got === exp; console.log((ok ? "PASS " : "FAIL ") + name + " -> " + JSON.stringify(got) + (ok ? "" : " (expected " + JSON.stringify(exp) + ")")); if (!ok) bad++; };
t("commented-out defun is not the command", firstCommand(fs.readFileSync(dir + "/commented.lsp", "utf8")), "REALCMD");
t("defun inside a string is not a command", firstCommand(fs.readFileSync(dir + "/in_string.lsp", "utf8")), null);
t("library with no command has none", firstCommand(fs.readFileSync(dir + "/library.lsp", "utf8")), null);
t("plain defun is found", firstCommand("(defun c:FOO () 1)"), "FOO");
t("comment stripping keeps string blanks", stripComments('(setq a ";x") ; c\n(defun c:B () 1)').includes("(defun c:B"), true);
// error classification must not drift either
t("dialog file", classifyError('dcl: load_dialog failed').cause, "needs DCL/dialog");
t("missing name", classifyError("no function definition: ACET-SYSVAR-SET").cause, "missing name");
t("unsupported", classifyError("findfile is not supported (file access)").cause, "unsupported function");
t("cancelled prompt", classifyError("Function cancelled").cause, "needs user input");
t("real error stays a runtime error", classifyError("bad argument type: stringp: nil").cause, "runtime error");
// the scripted user: a selection prompt must get a real entity, a keyword prompt one of its keywords
t("entsel gets an entity from the drawing", JSON.stringify(answerForRequest({ kind: "entsel", msg: "Select objects:" })), JSON.stringify({ ent: STUB_ENT, pt: [0, 0, 0] }));
t("keyword prompt gets its first keyword", answerForRequest({ kind: "kword", kw: "Outside Center Inside" }).text, "Outside");
t("keyword prompt with no keywords falls back", answerForRequest({ kind: "kword", kw: "" }).text, "A");
t("point prompt gets a point", JSON.stringify(answerForRequest({ kind: "point" })), JSON.stringify({ pt: [0, 0, 0] }));
console.log(bad ? "RUNNER SELFTEST FAILURES: " + bad : "runner self-test passes");
process.exit(bad ? 1 : 0);
