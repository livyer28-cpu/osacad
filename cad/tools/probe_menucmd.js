// Probe: menucmd exists and is a documented no-op. It drives the desktop menu bar ("P1=...",
// "S=..."), which has no meaning on a phone, and it never changes drawing output. 13 corpus files
// call it to switch menu pages before running a command that is already loaded here.
const L=require(require("path").join(__dirname,"..","lisp.js")); const I=L.create({});
const t=e=>{try{return {s:String(I.eval(e))}}catch(x){return {err:"ERR "+x.message}}};
let bad=0;
/* 0.31.337: menucmd answers a string, the way AutoCAD does - it used to answer nil and programs died on it */
const cases=[['(menucmd "P0=ACAD.DIM")','""'],['(menucmd "S=OSNAP")','""']];
for(const [e,exp] of cases){const r=t(e);const got=r.err?r.err:r.s;const ok=got===exp;console.log((ok?"PASS ":"FAIL ")+e+" -> "+got+(ok?"":" (expected "+exp+")"));if(!ok)bad++;}
const r=t("(menucmd 5)"); const ok=r.err&&/stringp/.test(r.err);
console.log((ok?"PASS ":"FAIL ")+"(menucmd 5) -> "+(r.err||r.s)); if(!ok)bad++;
console.log(bad?"FAILURES: "+bad:"all menucmd checks pass");
process.exit(bad?1:0);
