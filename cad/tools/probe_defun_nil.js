// probe written to FAIL against the current reader, as agreed
const L=require(require("path").join(__dirname,"..","lisp.js"));
const I=L.create({});
const t=e=>{try{const v=I.eval(e);return typeof v==='string'?v:JSON.stringify(v)}catch(x){return "ERR "+x.message}};
let bad=0;
const cases=[
  ['(defun f nil 42)','no-arg defun with bare nil argument list','42',"(f)"],
];
for(const [def,what,expect,call] of cases){
  const d=t(def);
  if(/bad argument list/.test(d)){ console.log("FAIL "+what+" -> "+d); bad++; continue; }
  const v=t(call);
  console.log((v===expect?"PASS ":"FAIL ")+what+" -> "+v);
  if(v!==expect) bad++;
}
process.exit(bad?1:0);
