// F5 (second half) from the audit: a runtime error must name the function it happened in, the line, the failing
// expression and a short LISP stack. Their engine has positions for syntax errors only; this is the piece where
// we should be visibly better.
const L=require(require("path").join(__dirname,"..","lisp.js"));
const t=(I,e)=>{try{I.eval(e);return "no error"}catch(x){return x.message}};
let bad=0; const t2=(n,ok,d)=>{console.log((ok?"PASS ":"FAIL ")+n+(d?" :: "+d:""));if(!ok)bad++;};
{
  const I=L.create({});
  const m=t(I,'(defun g (x) (fix x))\n(defun f (y) (g y))\n(f "s")');
  t2("the message keeps the AutoCAD wording first", /^bad argument type: numberp/.test(m), m);
  t2("it names the function it happened in", /in G\b/.test(m), m);
  t2("it names the line", /at line \d+/.test(m), m);
  t2("it shows the failing expression", /expression \(G Y\)/i.test(m), m);
  t2("it shows the LISP stack", /stack: F <- G/.test(m), m);
}
{
  const I=L.create({});
  const m=t(I,'(fix "s")');
  t2("a top-level error still reports without pretending to be inside a function", /^bad argument type: numberp/.test(m) && !/in .* at line/.test(m), m);
}
{
  const I=L.create({});
  const m=t(I,'(defun deep (n) (if (< n 1) (fix "x") (deep (1- n))))\n(deep 3)');
  t2("a deeper stack is reported in call order", /stack: DEEP( <- DEEP)*/.test(m), m.slice(-90));
}
console.log(bad?"FAILURES: "+bad:"all runtime-context checks pass");
process.exit(bad?1:0);
