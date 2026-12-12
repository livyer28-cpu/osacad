const C=require("./cadcore.js"),fs=require("fs"),assert=require("assert");
// Self-contained inputs: generate them if missing (needs python3 + ezdxf).
const {execFileSync}=require("child_process");
if(!fs.existsSync("/tmp/imp_lossy.dxf")||!fs.existsSync("/tmp/imp_ok.dxf")){
  try{execFileSync("python3",[__dirname+"/mk_imports.py"],{stdio:"inherit"});}
  catch(e){console.error("FAIL test_dxf_safe inputs: run `python3 mk_imports.py` first (requires python3 and the ezdxf package)");process.exit(1);}
}

// 1 lossy import: save must be blocked
const L=C.loadDXF(fs.readFileSync("/tmp/imp_lossy.dxf","utf8")); console.log("lossy loss list:",L.loss.length,L.loss.map(x=>x.slice(0,70)));
assert(L.loss.length>=1 && L.ents.some(e=>e.t==="INSERT") && L.blocks.B1); assert.throws(()=>C.toDXF(L),/save blocked/); const reduced=C.toDXF(L,{allowLoss:true}); assert(reduced.length>100);
// 2 unsupported-only import: raw entities preserved verbatim through edit+save
const D=C.loadDXF(fs.readFileSync("/tmp/imp_ok.dxf","utf8")); console.log("ok-import unsupported",JSON.stringify(D.unsupported),"loss",D.loss.length);
assert.strictEqual(D.loss.length,0); const id=D.ents[0].id; D.cmd("MOVE "+id+" 5,5");
const out=C.toDXF(D); fs.writeFileSync("/tmp/imp_ok_out.dxf",out);
const D2=C.loadDXF(out); assert.deepStrictEqual(D2.unsupported,D.unsupported); assert.strictEqual(D2.ents.length,D.ents.length);
assert.deepStrictEqual(D2.raw.map(r=>r.pairs.filter(p=>p[0]!==5&&p[0]!==330)),D.raw.map(r=>r.pairs.filter(p=>p[0]!==5&&p[0]!==330)));
console.log("DXF safety OK");
