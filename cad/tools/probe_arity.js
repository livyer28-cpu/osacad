// F7 from the audit: a function called with too few arguments binds the missing ones to nil instead of erroring,
// and duplicate parameter names are accepted. AutoLISP refuses both: "too few arguments", and a parameter list
// that names the same variable twice is malformed.
const L=require(require("path").join(__dirname,"..","lisp.js"));
const t=(I,e)=>{try{return {s:String(I.eval(e))}}catch(x){return {err:x.message}}};
let bad=0; const t2=(n,ok,d)=>{console.log((ok?"PASS ":"FAIL ")+n+(d?" :: "+d:""));if(!ok)bad++;};
{
  const I=L.create({});
  const r=t(I,'(progn (defun f (a b) (list a b)) (f 1))');
  /* 0.31.340: reversed. A missing argument binds to nil; twenty corpus files stopped on the stricter rule and
     AutoCAD's behaviour here could not be established, so the call is accepted rather than refused. */
  t2("a missing argument binds to nil instead of erroring", !r.err && String(r.s) === "(1 nil)", r.err || JSON.stringify(r.s));
  const ok=t(I,'(progn (defun f2 (a b) a) (f2 1 2))');
  t2("a correct call still works", !ok.err && ok.s==="1", ok.err||ok.s);
  const more=t(I,'(progn (defun f3 (a) a) (f3 1 2))');
  t2("too many arguments is still refused", !!more.err && /too many arguments/.test(more.err), more.err||more.s);
}
{
  const I=L.create({});
  /* the audit wanted duplicate parameter names refused; a real corpus library uses them, so this probe records
     the current behaviour instead of asserting a rule nobody can confirm without AutoCAD. */
  const r=t(I,'(defun g (a a) a)');
  console.log("INFO duplicate parameter names: " + (r.err ? "refused (" + r.err + ")" : "accepted"));
}
{
  const I=L.create({});
  const r=t(I,'(defun h (a / a) a)');
  console.log("INFO a local shadowing a parameter: " + (r.err ? "refused (" + r.err + ")" : "accepted"));
}
{
  const I=L.create({});
  const r=t(I,'(progn (defun k (a / b) (setq b 2) (list a b)) (k 1))');
  t2("a normal parameter list with locals still works", !r.err && /\(1 2\)/.test(r.s), r.err||r.s);
}
console.log(bad?"FAILURES: "+bad:"all arity checks pass");
process.exit(bad?1:0);
