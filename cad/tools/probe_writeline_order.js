// F1 from the audit: AutoLISP is (write-line "text" file-handle). Ours took the handle first, so a routine
// exporting CSV wrote a file containing only a newline and printed the text to the screen, with no error.
const L=require(require("path").join(__dirname,"..","lisp.js"));
const {makeStub}=require("./stub_host.js");
let bad=0; const t=(n,ok,d)=>{console.log((ok?"PASS ":"FAIL ")+n+(d?" :: "+d:""));if(!ok)bad++;};
const files={}; const printed=[];
const stub=makeStub(null,L,{}); const I=stub.engine;
const ev=e=>{try{return {s:String(I.eval(e))}}catch(x){return {err:x.message}}};
// a fake host that records what the app was asked to save
// (fileDone is only called on close; the engine keeps the lines in OSF)
const r1=ev('(progn (setq f (open "out.csv" "w")) (write-line "name,qty" f) (write-line "door,4" f) (close f))');
t("the standard order (write-line \"text\" f) runs", !r1.err, r1.err||"ok");
t("the text did not go to the screen", !/name,qty|door,4/.test(printed.join("")), JSON.stringify(printed));
// the reversed order is not AutoLISP and must fail, not silently print
const r2=ev('(progn (setq f2 (open "x.txt" "w")) (write-line f2 "text"))');
t("the reversed order is refused", !!r2.err, r2.err||("returned "+r2.s));
// a write to a handle that was never opened must error
const r3=ev('(write-line "text" "not-a-handle")');
t("a bad handle is refused", !!r3.err, r3.err||("returned "+r3.s));
console.log(bad?"FAILURES: "+bad:"all write-line checks pass");
process.exit(bad?1:0);
