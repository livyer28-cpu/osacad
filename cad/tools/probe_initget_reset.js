// F4 from the audit: initget survives a command that threw, so the next command accepts keywords it never
// declared. AutoCAD's initget applies to the next input request only; a command that died before asking must
// not leave its keywords behind.
// The observable is acceptance, not wording: an input function returns the keyword as a string either way, but
// it only ACCEPTS "Yes" if a keyword list declared it - otherwise it re-asks until the answers run out and the
// run is cancelled. So: a command with no keywords of its own must not accept the dead command's keyword.
const L=require(require("path").join(__dirname,"..","lisp.js"));
const {makeStub}=require("./stub_host.js");
let bad=0; const t=(n,ok,d)=>{console.log((ok?"PASS ":"FAIL ")+n+(d?" :: "+d:""));if(!ok)bad++;};
const mk = () => makeStub(null, L, { ask: async () => ({ text: "Yes" }) });
const PROG = ['(defun c:AAA () (initget 1 "Yes No") (quit))',
              '(defun c:BBB ( / r ) (setq r (getpoint "\\nPick: ")) (princ "BBB accepted"))',
              '(defun c:CCC ( / r ) (initget 1 "Yes No") (setq r (getpoint "\\nSide: ")) (princ "CCC accepted"))'].join("\n");
(async () => {
  const s = mk(), I = s.engine; I.load(PROG);
  try { await I.runAsync("AAA"); } catch (e) { }
  s.printed.length = 0;
  let threw = null;
  try { await I.runAsync("BBB"); } catch (e) { threw = e.message; }
  t("a command with no keywords does not accept the dead command's keyword", !!threw && !/BBB accepted/.test(s.printed.join("")),
    (threw || "no error") + " printed=" + JSON.stringify(s.printed.join("").slice(0, 40)));

  const s2 = mk(), I2 = s2.engine; I2.load(PROG);
  try { await I2.runAsync("CCC"); } catch (e) { }
  t("a command that declares its own keywords still accepts them", /CCC accepted/.test(s2.printed.join("")), JSON.stringify(s2.printed.join("").slice(0, 40)));
  console.log(bad?"FAILURES: "+bad:"all initget checks pass");
  process.exit(bad?1:0);
})();
