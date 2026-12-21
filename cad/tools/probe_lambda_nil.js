const L=require(require("path").join(__dirname,"..","lisp.js")); const I=L.create({});
const t=e=>{try{const v=I.eval(e);return typeof v==='string'?v:JSON.stringify(v)}catch(x){return "ERR "+x.message}};
let bad=0;
const cases=[["(apply '(lambda nil 3) nil)","3"],["(funcall '(lambda nil 7))","7"],["((lambda nil 5))","5"]];
for(const [e,exp] of cases){const v=t(e);const ok=(v===exp);console.log((ok?"PASS ":"FAIL ")+e+" -> "+v);if(!ok)bad++;}
process.exit(bad?1:0);
