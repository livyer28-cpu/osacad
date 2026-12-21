// F2 from the audit: every 25th (command ...) in a synchronous run aborted with "user input is not available
// here", a message about something that is not happening, and the counter was never reset between runs.
const L=require(require("path").join(__dirname,"..","lisp.js"));
const {makeStub}=require("./stub_host.js");
let bad=0; const t=(n,ok,d)=>{console.log((ok?"PASS ":"FAIL ")+n+(d?" :: "+d:""));if(!ok)bad++;};
const mk=()=>{const s=makeStub(null,L,{});return s;};
const s1=mk(); const I=s1.engine; const base=s1.doc.ents.length;   // the stub drawing starts with three entities
const many=n=>Array.from({length:n},(_,i)=>`(command "LINE" (list ${i} 0) (list ${i} 1) "")`).join(" ");
const ev=(I,e)=>{try{return {s:String(I.eval(e))}}catch(x){return {err:x.message}}};
const r=ev(I,`(progn ${many(30)})`);
t("30 (command ...) calls in one sync run do not abort", !r.err, r.err||"ok");
t("all 30 drew", s1.doc.ents.length===base+30, "entities="+s1.doc.ents.length+" (started at "+base+")");
const r2=ev(I,`(progn ${many(30)})`);
t("a second sync run in the same engine also runs", !r2.err, r2.err||"ok");
t("the second run drew its own 30", s1.doc.ents.length===base+60, "entities="+s1.doc.ents.length);
const r3=ev(I,`(progn ${many(5)})`);
t("a short run after a long one runs", !r3.err, r3.err||"ok");
console.log(bad?"FAILURES: "+bad:"all command-tick checks pass");
process.exit(bad?1:0);
