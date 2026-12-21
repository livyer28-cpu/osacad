// Probe: a variable name may be written as a string or as a quoted symbol.
// Real routines use both: (getvar "CMDECHO") and (getvar 'CMDECHO).
const L=require(require("path").join(__dirname,"..","lisp.js")); const I=L.create({});
const t=e=>{try{const v=I.eval(e);return typeof v==='string'?v:JSON.stringify(v)}catch(x){return "ERR "+x.message}};
let bad=0;
const cases=[
 ["(progn (setvar \"CMDECHO\" 0) (getvar 'CMDECHO))","0"],
 ["(progn (setvar 'CMDECHO 1) (getvar \"CMDECHO\"))","1"],
 ["(progn (setvar 'CMDECHO 1) (getvar 'CMDECHO))","1"],
 ["(getvar 'TILEMODE)","1"],
 ["(progn (setvar \"OSMODE\" 7) (getvar 'OSMODE))","7"],
];
for(const [e,exp] of cases){const v=t(e);const ok=(v===exp);console.log((ok?"PASS ":"FAIL ")+e+" -> "+v+(ok?"":" (expected "+exp+")"));if(!ok)bad++;}
// names that are not names must still fail the same way they do in AutoCAD
const errs=[["(getvar nil)","bad argument type: stringp: nil"],["(getvar 5)","bad argument type: stringp: 5"]];
for(const [e,frag] of errs){const v=t(e);const ok=v.startsWith("ERR")&&v.includes(frag);console.log((ok?"PASS ":"FAIL ")+e+" -> "+v);if(!ok)bad++;}
process.exit(bad?1:0);
