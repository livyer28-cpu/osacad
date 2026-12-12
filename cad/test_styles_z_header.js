// Text styles (STYLE table + TEXT group 7), Z of TEXT/CIRCLE/ARC, and five numeric header variables must survive DXF open then save.
// Independent reader: ezdxf reads the saved file. Fixtures are built here, nothing is fetched.
const C = require("./cadcore.js"), fs = require("fs"), cp = require("child_process");
let pass = 0, fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? pass++ : fail++; };
const T = p => p.map(([a, b]) => a + "\n" + b).join("\n") + "\n";
const sty = (n, f, h, w, ob, f70, big) => [[0, "STYLE"], [2, n], [70, f70 || 0], [40, h], [41, w], [50, ob], [71, 0], [42, 2.5], [3, f], [4, big || ""]];
const mk = (hdrExtra, extraEnts, extraStyles) => T([[0, "SECTION"], [2, "HEADER"], [9, "$INSUNITS"], [70, 4], ...hdrExtra, [0, "ENDSEC"], [0, "SECTION"], [2, "TABLES"], [0, "TABLE"], [2, "STYLE"], [70, 3],
  ...sty("Standard", "txt", 0, 1, 0), ...sty("ROMANS", "romans.shx", 0, 0.8, 15), ...sty("Arab_1", "arial.ttf", 2.5, 1, 0), ...(extraStyles || []), [0, "ENDTAB"], [0, "ENDSEC"], [0, "SECTION"], [2, "ENTITIES"],
  [0, "TEXT"], [8, "0"], [10, 1], [20, 1], [30, 9], [40, 2], [1, "hello"], [7, "romans"],
  [0, "TEXT"], [8, "0"], [10, 5], [20, 5], [40, 2], [1, "ar"], [7, "Arab_1"],
  [0, "CIRCLE"], [8, "0"], [10, 3], [20, 3], [30, 3.5], [40, 1],
  [0, "ARC"], [8, "0"], [10, 4], [20, 4], [30, -2], [40, 1], [50, 0], [51, 90], ...(extraEnts || []), [0, "ENDSEC"], [0, "EOF"]]);
const H = [[9, "$MEASUREMENT"], [70, 1], [9, "$LUNITS"], [70, 2], [9, "$LUPREC"], [70, 3], [9, "$AUNITS"], [70, 1], [9, "$AUPREC"], [70, 2]];
const d = C.loadDXF(mk(H)); const lossS = d.loss.join(" | ");
ok(d.ents.length === 4, "4 entities read");
ok(!/non-zero Z/.test(lossS) && !/text styles/.test(lossS), "nothing reported lost for Z or defined styles (" + lossS + ")");
const t1 = d.ents.find(e => e.s === "hello"), c1 = d.ents.find(e => e.t === "CIRCLE"), a1 = d.ents.find(e => e.t === "ARC");
ok(t1.z === 9 && t1.sty === "ROMANS" && c1.z === 3.5 && a1.z === -2, "Z and style kept on the entities");
ok(!d.ents.find(e => e.s === "ar").hasOwnProperty("z"), "text without Z has no z property");
const out = C.toDXF(d); fs.writeFileSync("/tmp/sz_out.dxf", out);
const out2 = C.toDXF(C.loadDXF(out)); ok(out2 === out, "second open and save gives the identical file (stable)");
const py = `import ezdxf,json,sys
d=ezdxf.readfile("/tmp/sz_out.dxf"); r={}
r["styles"]={s.dxf.name.upper():[s.dxf.font,round(s.dxf.height,6),round(s.dxf.width,6),round(s.dxf.oblique,6)] for s in d.styles}
r["texts"]={e.dxf.text:[e.dxf.style.upper(),round(e.dxf.insert.z,6)] for e in d.modelspace().query("TEXT")}
r["circle"]=[round(e.dxf.center.z,6) for e in d.modelspace().query("CIRCLE")]
r["arc"]=[round(e.dxf.center.z,6) for e in d.modelspace().query("ARC")]
h=d.header; r["hdr"]=[h["$MEASUREMENT"],h["$LUNITS"],h["$LUPREC"],h["$AUNITS"],h["$AUPREC"],h["$INSUNITS"]]
print(json.dumps(r))`;
const R = JSON.parse(cp.execFileSync("python3", ["-c", py]).toString());
ok(JSON.stringify(R.styles.ROMANS) === JSON.stringify(["romans.shx", 0, 0.8, 15]), "ezdxf: ROMANS font/height/width/oblique kept " + JSON.stringify(R.styles.ROMANS));
ok(JSON.stringify(R.styles.ARAB_1) === JSON.stringify(["arial.ttf", 2.5, 1, 0]), "ezdxf: Arab_1 kept " + JSON.stringify(R.styles.ARAB_1));
ok(R.styles.STANDARD && R.styles.STANDARD[0] === "txt", "ezdxf: STANDARD present");
ok(JSON.stringify(R.texts.hello) === JSON.stringify(["ROMANS", 9]) && R.texts.ar[0] === "ARAB_1" && R.texts.ar[1] === 0, "ezdxf: TEXT style and Z " + JSON.stringify(R.texts));
ok(R.circle[0] === 3.5 && R.arc[0] === -2, "ezdxf: CIRCLE and ARC Z kept");
ok(JSON.stringify(R.hdr) === JSON.stringify([1, 2, 3, 1, 2, 4]), "ezdxf: header MEASUREMENT/LUNITS/LUPREC/AUNITS/AUPREC/INSUNITS " + JSON.stringify(R.hdr));
// limits that must stay honest
const d2 = C.loadDXF(mk([], [[0, "TEXT"], [8, "0"], [10, 0], [20, 0], [40, 1], [1, "u"], [7, "NOSUCH"], [0, "MTEXT"], [8, "0"], [10, 0], [20, 0], [40, 1], [1, "m"], [7, "ROMANS"]]));
ok(/not defined in the file/.test(d2.loss.join("|")) && /NOSUCH/.test(d2.loss.join("|")), "undefined style on TEXT is listed (not silently replaced)");
ok(!d2.loss.some(x => /ROMANS/.test(x)), "a defined style used by a carried MTEXT is not reported lost (its STYLE record is now written)");
const o3 = C.toDXF(d2, { allowLoss: true }); ok(!/\n7\nNOSUCH\n/.test(o3), "the undefined style name is not invented in the output");
for (const bad of ["9", "5", "-1", "x"]) { const q = C.loadDXF(mk([[9, "$AUNITS"], [70, bad]])); ok(q.hdr === undefined || q.hdr.AUNITS === undefined, "invalid AUNITS '" + bad + "' not carried"); }
const q4 = C.loadDXF(mk([[9, "$LUNITS"], [70, 0]])); ok(!q4.hdr || q4.hdr.LUNITS === undefined, "LUNITS 0 (out of range) not carried");
const bad = C.loadDXF(mk([], [], sty("BADH", "x.ttf", "abc", 1, 0))); ok(bad.tstyles && !bad.tstyles.BADH, "style with a non-numeric height is left out, not guessed");
const nostyle = C.loadDXF(T([[0, "SECTION"], [2, "ENTITIES"], [0, "TEXT"], [8, "0"], [10, 0], [20, 0], [40, 1], [1, "x"], [0, "ENDSEC"], [0, "EOF"]])); ok((C.toDXF(nostyle).match(/\n0\nSTYLE\n/g) || []).length === 1, "file without a STYLE table writes only STANDARD");
const nd = new C.Doc(); nd.cmd("TEXT 0,0 2 hi"); const nx = C.toDXF(nd); ok(/\n2\nSTANDARD\n/.test(nx) && C.loadDXF(nx).ents.length === 1, "a new drawing still saves as before");
console.log(fail ? "FAILED " + fail : "ALL PASS " + pass); process.exit(fail ? 1 : 0);
