// Custom (simple) linetypes must survive DXF open then save; complex or undefined ones must be listed, never replaced silently.
// Independent reader: ezdxf reads the saved file. Fixtures are built here.
const C = require("./cadcore.js"), fs = require("fs"), cp = require("child_process");
let pass = 0, fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? pass++ : fail++; };
const T = p => p.map(([a, b]) => a + "\n" + b).join("\n") + "\n";
const LT = (n, desc, items, extra) => [[0, "LTYPE"], [2, n], [70, 0], [3, desc], [72, 65], [73, items.length], [40, items.reduce((a, b) => a + Math.abs(b), 0)], ...items.flatMap(v => [[49, v], [74, 0]]), ...(extra || [])];
const mk = (layerLt, ents, ltypes) => T([[0, "SECTION"], [2, "HEADER"], [9, "$INSUNITS"], [70, 4], [0, "ENDSEC"], [0, "SECTION"], [2, "TABLES"], [0, "TABLE"], [2, "LTYPE"], [70, 9],
  ...LT("CONTINUOUS", "Solid", []).slice(0, 0), [0, "LTYPE"], [2, "CONTINUOUS"], [70, 0], [3, "Solid"], [72, 65], [73, 0], [40, 0], ...(ltypes || [...LT("MYLT", "my dash", [2, -1]), ...LT("DotDash", "dot dash", [0.5, -0.25, 0, -0.25])]), [0, "ENDTAB"],
  [0, "TABLE"], [2, "LAYER"], [70, 2], [0, "LAYER"], [2, "0"], [70, 0], [62, 7], [6, "CONTINUOUS"], [0, "LAYER"], [2, "WALLS"], [70, 0], [62, 1], [6, layerLt], [0, "ENDTAB"], [0, "ENDSEC"],
  [0, "SECTION"], [2, "ENTITIES"], ...ents, [0, "ENDSEC"], [0, "EOF"]]);
const line = (layer, lt, y) => [[0, "LINE"], [8, layer], ...(lt ? [[6, lt]] : []), [10, 0], [20, y], [11, 5], [21, y]];
const d = C.loadDXF(mk("MYLT", [...line("WALLS", null, 0), ...line("0", "dotdash", 1), ...line("WALLS", "CONTINUOUS", 2), ...line("WALLS", "BYLAYER", 3), ...line("0", "Dashed", 4)]));
ok(d.loss.length === 0, "no loss notes for defined simple linetypes, BYLAYER, CONTINUOUS, builtin DASHED in any case (" + d.loss.join("|") + ")");
ok(d.layers.WALLS.lt === "MYLT", "layer keeps MYLT");
ok(d.ents[1].lt === "DOTDASH" && d.ents[2].lt === "CONTINUOUS" && d.ents[3].lt === undefined && d.ents[4].lt === "DASHED", "entity linetypes: custom kept, CONTINUOUS override on a non-continuous layer kept, BYLAYER none, Dashed normalised");
ok(C.ltDef(d, "MYLT").pat.join() === "2,-1" && C.ltDef(d, "DASHED") && !C.ltDef(d, "NOPE"), "ltDef finds custom and builtin, not unknown");
const out = C.toDXF(d); fs.writeFileSync("/tmp/lt_out.dxf", out); ok(C.toDXF(C.loadDXF(out)) === out, "second open and save gives the identical file");
const py = `import ezdxf,json
d=ezdxf.readfile("/tmp/lt_out.dxf"); r={}
r["lt"]={l.dxf.name.upper():[l.dxf.description,list(l.pattern_tags.tags and [t.value for t in l.pattern_tags.tags if t.code==49])] for l in d.linetypes}
r["layer"]=d.layers.get("WALLS").dxf.linetype
r["ents"]=[e.dxf.linetype for e in d.modelspace().query("LINE")]
print(json.dumps(r))`;
const R = JSON.parse(cp.execFileSync("python3", ["-c", py]).toString());
ok(R.lt.MYLT && R.lt.MYLT[0] === "my dash" && R.lt.MYLT[1].join() === "2,-1", "ezdxf: MYLT description and pattern " + JSON.stringify(R.lt.MYLT));
ok(R.lt.DOTDASH && R.lt.DOTDASH[1].join() === "0.5,-0.25,0,-0.25", "ezdxf: DotDash pattern incl. the zero-length dot " + JSON.stringify(R.lt.DOTDASH));
ok(R.layer === "MYLT", "ezdxf: layer WALLS linetype MYLT");
ok(R.ents.join() === "BYLAYER,DotDash,CONTINUOUS,BYLAYER,DASHED", "ezdxf: entity linetypes " + R.ents.join());
// listed, never silent
const cplx = [...LT("TXTLT", "with text", [1, -1], []).map(p => p), ];
const withText = T([[0, "LTYPE"], [2, "TXTLT"], [70, 0], [3, "text lt"], [72, 65], [73, 2], [40, 2], [49, 1], [74, 0], [49, -1], [74, 2], [75, 0], [340, "1F"], [46, 0.1], [50, 0], [44, 0], [45, 0], [9, "ab"]]);
const e2 = C.loadDXF(mk("TXTLT", [...line("WALLS", null, 0), ...line("0", "GHOST", 1)], [...withText.split("\n").length ? [] : [], ...[]].concat([])) .replace("0\nENDTAB\n0\nTABLE\n2\nLAYER", withText + "0\nENDTAB\n0\nTABLE\n2\nLAYER"));
ok(e2.loss.some(x => /linetypes used but not kept/.test(x) && /TXTLT/.test(x) && /GHOST/.test(x)), "complex and undefined linetypes are listed by name: " + JSON.stringify(e2.loss));
const o2 = C.toDXF(e2, { allowLoss: true }); ok(!/TXTLT|GHOST/.test(o2), "the not-kept names are not invented in the output");
ok(e2.layers.WALLS.lt === undefined, "layer using a complex linetype gets none (continuous), as listed");
const bad = ["-5x", "abc"]; for (const b of bad) { const q = C.loadDXF(mk("MYLT", line("WALLS", null, 0), [...LT("MYLT", "x", [2, -1]).map(p => p[0] === 49 && p[1] === -1 ? [49, b] : p)])); ok(q.xlt === undefined && q.loss.some(x => /MYLT/.test(x)), "non-numeric dash '" + b + "' makes the definition not kept and listed"); }
const cnt = C.loadDXF(mk("MYLT", line("WALLS", null, 0), LT("MYLT", "x", [2, -1]).map(p => p[0] === 73 ? [73, 3] : p))); ok(cnt.xlt === undefined && cnt.loss.some(x => /MYLT/.test(x)), "wrong element count: not kept, listed");

// Block-internal custom linetype (0.25.0): a simple custom linetype used inside a block definition is kept; complex or undefined ones still list the block and block the save.
{ const mkb = (lts, blkLt) => T([[0,"SECTION"],[2,"TABLES"],[0,"TABLE"],[2,"LTYPE"],[70,lts.length],...lts.flatMap(x=>x),[0,"ENDTAB"],[0,"ENDSEC"],[0,"SECTION"],[2,"BLOCKS"],[0,"BLOCK"],[8,"0"],[2,"B1"],[70,0],[10,0],[20,0],[0,"LINE"],[8,"0"],[6,blkLt],[10,0],[20,0],[11,4],[21,0],[0,"ENDBLK"],[8,"0"],[0,"ENDSEC"],[0,"SECTION"],[2,"ENTITIES"],[0,"INSERT"],[8,"0"],[2,"B1"],[10,5],[20,5],[0,"ENDSEC"],[0,"EOF"]]);
  const b = C.loadDXF(mkb([LT("MYLT", "m", [0.5, -0.25])], "MYLT"));
  ok(b.loss.length === 0 && b.blocks.B1 && b.blocks.B1.ents[0].lt === "MYLT" && b.ents.length === 1 && b.ents[0].t === "INSERT", "block with a simple custom linetype is kept and editable, no loss: " + JSON.stringify(b.loss));
  const bo = C.toDXF(b, {}); fs.writeFileSync("/tmp/lt_blk_out.dxf", bo);
  ok(C.toDXF(C.loadDXF(bo), {}) === bo, "block with custom linetype: second open and save identical");
  const R = JSON.parse(cp.execFileSync("python3", ["-c", `import ezdxf,json
d=ezdxf.readfile("/tmp/lt_blk_out.dxf"); lt=d.linetypes.get("MYLT")
print(json.dumps({"blk":[e.dxf.linetype for e in d.blocks.get("B1")],"pat":list(lt.pattern_tags.tags_of_kind if False else [t.value for t in lt.pattern_tags.tags if t.code==49]) if lt else None}))`]).toString());
  ok(R.blk[0] === "MYLT" && R.pat && R.pat.join(",") === "0.5,-0.25", "ezdxf: block entity linetype MYLT and the LTYPE dashes 0.5,-0.25 are in the saved file: " + JSON.stringify(R));
  const ex = C.loadDXF(mkb([LT("MYLT", "m", [0.5, -0.25])], "MYLT")); const idn = ex.ents[0].id; ex.explode(idn); ok(ex.ents.length === 1 && ex.ents[0].t === "LINE" && ex.ents[0].lt === "MYLT", "explode keeps the custom linetype on the line: " + JSON.stringify(ex.ents.map(e => [e.t, e.lt])));
  const g = C.loadDXF(mkb([LT("MYLT", "m", [0.5, -0.25])], "GHOST")); ok(g.loss.some(x => /B1|GHOST/.test(x)), "undefined linetype in a block is still listed: " + JSON.stringify(g.loss));
  let blocked = false; try { C.toDXF(g); } catch (e) { blocked = !!e.loss; } ok(blocked, "saving it is blocked (no silent loss of the block definition, no dangling INSERT)");
  const cx = C.loadDXF(mkb([LT("TXTLT", "t", [1, -1], [[9, "x"], [74, 2]])], "TXTLT")); ok(cx.loss.some(x => /B1|TXTLT/.test(x)), "complex linetype in a block is still listed: " + JSON.stringify(cx.loss)); }
const nd = new C.Doc(); nd.cmd("LINE 0,0 5,5"); const nx = C.toDXF(nd); ok(/\n2\nDASHED\n/.test(nx) && C.loadDXF(nx).ents.length === 1 && !/\n2\nMYLT/.test(nx), "a new drawing saves as before");
console.log(fail ? "FAILED " + fail : "ALL PASS " + pass); process.exit(fail ? 1 : 0);
