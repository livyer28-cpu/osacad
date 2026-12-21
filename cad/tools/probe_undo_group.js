// F3 from the audit: a run must be ONE undo group, and that group must close even when the run throws.
// Before: the sync path pushed one snapshot per change, and the async path pushed none at all, so after an
// async run that threw, undo() returned false and the drawing was left edited with no way back.
const L=require(require("path").join(__dirname,"..","lisp.js"));
const {makeStub}=require("./stub_host.js");
let bad=0; const t=(n,ok,d)=>{console.log((ok?"PASS ":"FAIL ")+n+(d?" :: "+d:""));if(!ok)bad++;};
const twoLines='(command "LINE" (list 0 0) (list 1 0) "") (command "LINE" (list 0 1) (list 1 1) "")';
const boom=twoLines+' (bad-argument-type-test 5)';

// sync, successful run: exactly one group
{ const s=makeStub(null,L,{}); const I=s.engine; const n0=s.doc.undoS.length;
  try { I.eval(twoLines); } catch (e) { }
  t("a sync run adds exactly one undo group", s.doc.undoS.length===n0+1, "groups +"+(s.doc.undoS.length-n0)); }

// sync, run throws after drawing: the group still exists and undo restores
{ const s=makeStub(null,L,{}); const I=s.engine; const base=s.doc.ents.length;
  try { I.eval('(progn ' + twoLines + ' (nosuchfunction 1))'); } catch (e) { }
  t("a sync run that throws still closes its group", s.doc.undoS.length>=1, "groups="+s.doc.undoS.length);
  const drew = s.doc.ents.length > base;
  const back = s.doc.undo();
  t("and undo() takes the drawing back", back===true && s.doc.ents.length===base, "undo="+back+" entities="+s.doc.ents.length); }

// async path: same contract
(async () => {
  const s=makeStub(null,L,{}); const I=s.engine; const base=s.doc.ents.length;
  I.load('(defun c:TT () ' + twoLines + ' (nosuchfunction 1))');
  const n0 = s.doc.undoS.length;   // loading is itself one run, so measure the run's own group as a delta
  try { await I.runAsync("TT"); } catch (e) { }
  t("an async run that throws leaves exactly one group", s.doc.undoS.length===n0+1, "groups +"+(s.doc.undoS.length-n0));
  const back = s.doc.undo();
  t("and undo() works after an async throw", back===true && s.doc.ents.length===base, "undo="+back+" entities="+s.doc.ents.length);
  console.log(bad?"FAILURES: "+bad:"all undo-group checks pass");
  process.exit(bad?1:0);
})();
