// Probe: a vlax property name may be written as a string or as a quoted symbol.
// Real routines write both (vlax-get-property o "Layer") and (vlax-get-property o 'Layer).
// 13 of the 440 corpus files died on "[ccx] vlax: property name must be a string" because the
// compat layer only accepted a string.
const L=require(require("path").join(__dirname,"..","lisp.js"));
const { makeStub } = require("./stub_host.js");
const I = makeStub(null, L, {}).engine;   // a drawing with three entities, so entmake and property reads have something to work on
const t=e=>{try{return {s:String(I.eval(e))}}catch(x){return {err:"ERR "+x.message}}};
let bad=0;
const cases=[
 ["(ccx:PropName 'Color)",'"COLOR"'],
 ['(ccx:PropName "Color")','"COLOR"'],
 ["(ccx:PropName 'Layer)",'"LAYER"'],
];
for(const [e,exp] of cases){const r=t(e);const got=r.err?r.err:r.s;const ok=got===exp;console.log((ok?"PASS ":"FAIL ")+e+" -> "+got+(ok?"":" (expected "+exp+")"));if(!ok)bad++;}
// a name that is neither a string nor a symbol must still be refused
const r=t("(ccx:PropName 5)"); const ok=r.err && /property name/.test(r.err);
console.log((ok?"PASS ":"FAIL ")+"(ccx:PropName 5) -> "+(r.err||r.s)); if(!ok)bad++;
// and the real path: a property read through the symbol form on an entity that exists
const r2=t('(progn (setq e (entmake (list (cons 0 "LINE") (cons 10 (list 0 0 0)) (cons 11 (list 10 0 0)) (cons 8 "0")))) (vlax-get-property e (quote Layer)))');
const ok2 = r2.s === '"0"';
console.log((ok2?"PASS ":"FAIL ")+"(vlax-get-property e 'Layer) -> "+(r2.err||r2.s)); if(!ok2)bad++;
console.log(bad?"FAILURES: "+bad:"all vlax property-name checks pass");
process.exit(bad?1:0);
