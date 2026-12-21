// Probe: if getvar answers a system variable, setvar must be able to store it.
// Today setvar refuses every name outside its short list with "setvar: X is not supported",
// so a routine that saves and restores PDMODE, PEDITACCEPT or CMDECHO dies at the restore.
const L=require(require("path").join(__dirname,"..","lisp.js")); const I=L.create({});
const t=e=>{try{return {s:String(I.eval(e))}}catch(x){return {err:"ERR "+x.message}}};
let bad=0;
const cases=[
 ['(progn (setvar "PDMODE" 3) (getvar "PDMODE"))',"3"],
 ['(progn (setvar "PEDITACCEPT" 1) (getvar "PEDITACCEPT"))',"1"],
 ['(progn (setvar "CMDECHO" 0) (getvar "CMDECHO"))',"0"],
 ['(progn (setvar "OFFSETDIST" 2.5) (getvar "OFFSETDIST"))',"2.5"],
 ['(progn (setvar \'TEXTSTYLE "ARABIC") (getvar "TEXTSTYLE"))','"ARABIC"'],
 ['(progn (setvar "ANGBASE" 1.5) (getvar "ANGBASE"))',"1.5"],
 ['(progn (setvar "ANGDIR" 1) (getvar "ANGDIR"))',"1"],
 ['(progn (setvar "HPGAPTOL" 0.5) (getvar "HPGAPTOL"))',"0.5"],
 ['(progn (setvar "ERRNO" 7) (getvar "ERRNO"))',"7"],
 ['(progn (setvar "DIMLWD" -1) (getvar "DIMLWD"))',"-1"],
 ['(progn (setvar "ACADVER" "test") (getvar "ACADVER"))','"test"'],
];
for(const [e,exp] of cases){const r=t(e);const got=r.err?r.err:r.s;const ok=got===exp;console.log((ok?"PASS ":"FAIL ")+e+" -> "+got+(ok?"":" (expected "+exp+")"));if(!ok)bad++;}
// a wrong type must still be refused, and a name nobody knows must still be refused
const errs=[['(setvar "PDMODE" "x")',"bad argument type"],['(setvar "TEXTSTYLE" 5)',"bad argument type"],['(setvar "NOT-A-VAR" 1)',"is not supported"]];
for(const [e,frag] of errs){const r=t(e);const got=r.err?r.err:r.s;const ok=r.err&&got.includes(frag);console.log((ok?"PASS ":"FAIL ")+e+" -> "+got);if(!ok)bad++;}
console.log(bad?"FAILURES: "+bad:"all setvar checks pass");
process.exit(bad?1:0);
