// F6 from the audit: a load that throws leaves the commands defined before the error in place - a silent partial
// load, so the user believes a file is loaded when half of it is missing. Two cases: a syntax error (the file is
// parsed before anything runs, so nothing may be defined) and a runtime error mid-file (the commands it already
// defined must be rolled back).
const L=require(require("path").join(__dirname,"..","lisp.js"));
const {makeStub}=require("./stub_host.js");
let bad=0; const t=(n,ok,d)=>{console.log((ok?"PASS ":"FAIL ")+n+(d?" :: "+d:""));if(!ok)bad++;};
const names = I => I.commands().map(s => String(s).toUpperCase());
{
  const s=makeStub(null,L,{}), I=s.engine;
  const before = names(I);
  let err=null; try { I.load('(defun c:ONE () 1)\n(defun c:TWO ()\n'); } catch (e) { err = e.message; }
  t("a syntax error is reported", !!err && /missing closing parenthesis/.test(err), err || "no error");
  const added = names(I).filter(n => !before.includes(n));
  t("a syntax error defines nothing", added.length === 0, "added: " + JSON.stringify(added));
}
{
  const s=makeStub(null,L,{}), I=s.engine;
  const before = names(I);
  let err=null; try { I.load('(defun c:ONE () 1)\n(defun c:TWO () 2)\n(bad-function-here 3)\n'); } catch (e) { err = e.message; }
  t("a runtime error mid-load is reported", !!err && /no function definition/.test(err), err || "no error");
  const added = names(I).filter(n => !before.includes(n));
  t("a runtime error mid-load leaves none of its commands behind", added.length === 0, "added: " + JSON.stringify(added));
}
{
  const s=makeStub(null,L,{}), I=s.engine; const baseEnts = s.doc.ents.length;
  let err=null; try { I.load('(entmake (list (cons 0 "LINE") (cons 10 (list 0 0 0)) (cons 11 (list 5 5 0))))\n(bad-function-here 3)\n'); } catch (e) { err = e.message; }
  t("a load that drew and then threw leaves no geometry behind", !!err && s.doc.ents.length === baseEnts, "entities " + s.doc.ents.length + " (started " + baseEnts + ")");
}
{
  const s=makeStub(null,L,{}), I=s.engine;
  const before = names(I).length;
  I.load('(defun c:GOOD () 1)');
  t("a load that succeeds still defines its commands", names(I).length === before + 1 && names(I).includes("GOOD"), names(I).slice(-2).join(","));
}
console.log(bad?"FAILURES: "+bad:"all atomic-load checks pass");
process.exit(bad?1:0);
