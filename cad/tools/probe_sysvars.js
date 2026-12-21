// Probe: every system variable AutoCAD always answers with a value must not be nil here.
// Types come from the AutoCAD sysvar reference; a routine that does (itoa (getvar "ACADVER"))
// or (strcat (getvar "TEXTSTYLE") "0") dies on nil, so nil is the bug and a wrong type is the bug.
const L=require(require("path").join(__dirname,"..","lisp.js")); const I=L.create({});
// eval() hands back the AutoLISP display form: a string arrives quoted, a real arrives as digits.
// So the type test parses that text, and the probe is checked for a false PASS as well as a false FAIL.
const t=e=>{try{return {s:String(I.eval(e))}}catch(x){return {err:"ERR "+x.message}}};
const kindOf=s=>{ if(s==="nil") return "nil"; if(/^".*"$/s.test(s)) return "str"; if(/^-?\d+$/.test(s)) return "int"; if(/^-?\d*\.?\d+(e[-+]?\d+)?$/i.test(s)) return "num"; return "other"; };
let bad=0;
const wantStr=["ACADVER","INSNAME","TEXTSTYLE","REFEDITNAME","CECOLOR","CELTYPE","PROGRAM","LOGINNAME"];
const wantInt=["CMDECHO","ATTDIA","ATTREQ","PEDITACCEPT","BLIPMODE","CVPORT","QAFLAGS","SETBYLAYERMODE","BLOCKEDITOR","CELWEIGHT","CETRANSPARENCY","UCSFOLLOW","WORLDUCS","CMDACTIVE","OFFSETGAPTYPE","EXPERT","ORTHOMODE","SNAPMODE","PDMODE","ERRNO","SECURELOAD","ANGDIR","DIMLWD"];
const wantNum=["POLARANG","OFFSETDIST","PLINEWID","ANGBASE","HPGAPTOL"];
const check=(name,kind)=>{const r=t(`(getvar "${name}")`);
  if(r.err){console.log("FAIL "+name+" -> "+r.err);bad++;return;}
  const k=kindOf(r.s);
  const ok = kind==="str" ? k==="str" : kind==="int" ? k==="int" : k==="num";
  console.log((ok?"PASS ":"FAIL ")+name+" -> "+r.s+(ok?"":"  [wanted "+kind+", got "+k+"]")); if(!ok)bad++;};
wantStr.forEach(n=>check(n,"str")); wantInt.forEach(n=>check(n,"int")); wantNum.forEach(n=>check(n,"num"));
// a setvar value must still win over the default, and an unknown name must still answer nil
const extra=[['(progn (setvar "CMDECHO" 0) (getvar "CMDECHO"))',"0"],['(progn (setvar "TEXTSTYLE" "ARABIC") (getvar "TEXTSTYLE"))','"ARABIC"'],['(getvar "NOT-A-REAL-VAR")',"nil"]];
for(const [e,exp] of extra){const r=t(e);const got=r.err?r.err:r.s;const ok=got===exp;console.log((ok?"PASS ":"FAIL ")+e+" -> "+got+(ok?"":" (expected "+exp+")"));if(!ok)bad++;}
// Values Autodesk's own reference states as the initial value (pages listed in README_HANDOVER_ar.md).
// POLARANG is documented as 90 (degrees); getvar returns radians, so the check is on pi/2.
const values=[['(getvar "PDMODE")','0'],['(getvar "PLINEWID")','0.0'],['(getvar "OFFSETDIST")','-1.0'],['(getvar "OFFSETGAPTYPE")','0'],['(fix (+ 0.5 (* 10000 (getvar "POLARANG"))))','15708'],['(type (getvar "PLINEWID"))','REAL'],['(type (getvar "OFFSETDIST"))','REAL'],['(type (getvar "PDMODE"))','INT']];
for(const [e,exp] of values){const r=t(e);const got=r.err?r.err:r.s;const ok=got===exp;console.log((ok?"PASS ":"FAIL ")+e+" -> "+got+(ok?"":" (expected "+exp+")"));if(!ok)bad++;}
console.log(bad?"FAILURES: "+bad:"all sysvar checks pass");
process.exit(bad?1:0);
