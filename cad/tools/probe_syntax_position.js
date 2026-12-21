// F5 (first half) from the audit: a syntax error must say WHERE. Their engine reports "Missing ')' at end of
// list (opened at line X, column Y)"; ours said only "missing closing parenthesis", so a 900-line file gave the
// user nothing to look for.
const L=require(require("path").join(__dirname,"..","lisp.js")); const I=L.create({});
const t=e=>{try{I.load(e);return "loaded"}catch(x){return "ERR "+x.message}};
let bad=0; const t2=(n,ok,d)=>{console.log((ok?"PASS ":"FAIL ")+n+(d?" :: "+d:""));if(!ok)bad++;};
const src = '(defun c:A ()\n  (setq x 1)\n  (princ x)\n';   // the list opened on line 1 is never closed
const e1 = t(src);
t2("a missing closing paren names the line and column it was opened at", /missing closing parenthesis/.test(e1) && /line 1/.test(e1) && /column \d+/.test(e1), e1);
const src2 = '(princ 1)\n  (princ 2))\n';                   // the extra ")" is on line 2
const e2 = t(src2);
t2("an unexpected closing paren names its own line", /unexpected closing parenthesis/.test(e2) && /line 2/.test(e2), e2);
const src3 = "(".repeat(210);
const e3 = t(src3);
t2("nesting too deep names a position", /nesting too deep/.test(e3) && /line 1/.test(e3), e3);
console.log(bad?"FAILURES: "+bad:"all syntax-position checks pass");
process.exit(bad?1:0);
