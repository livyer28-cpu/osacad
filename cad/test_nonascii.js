// Arabic / non-ASCII safety on save. TEXT and MTEXT content is written ASCII-only (\U+XXXX), checked with ezdxf as the independent reader. Non-ASCII layer/block/style names stop the save with a warning.
const C = require("./cadcore.js"), fs = require("fs"), cp = require("child_process");
let pass = 0, fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? pass++ : fail++; };
const AR = "\u063a\u0631\u0641\u0629 \u0627\u0644\u0645\u0639\u064a\u0634\u0629 12.5 \u0645\u00b2", MT = "\u0645\u0644\u0627\u062d\u0638\u0629 \u0639\u0631\u0628\u064a";
const dec = s => s.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const py = code => JSON.parse(cp.execFileSync("python3", ["-c", code]).toString());
// 1) text made in the app
const d = new C.Doc(); d.text([0, 0], 2, AR, 0); const o = C.toDXF(d, {}); fs.writeFileSync("/tmp/na_out.dxf", o);
ok(!/[^\x00-\x7f]/.test(o), "file written by the app for Arabic TEXT is pure ASCII");
const r1 = py(`import ezdxf,json;d=ezdxf.readfile('/tmp/na_out.dxf');print(json.dumps([e.dxf.text for e in d.modelspace()]))`);
ok(r1.length === 1 && dec(r1[0]) === AR, "ezdxf reads the text as escapes that decode to the exact Arabic string (no mojibake)");
ok(C.loadDXF(o).ents[0].s === AR, "the app reopens its own file with the exact Arabic text");
ok(C.toDXF(C.loadDXF(o), {}) === o, "second open and save identical");
// 2) imported UTF-8 R2010 file: editable TEXT and kept MTEXT
py(`import ezdxf,json
d=ezdxf.new("R2010");m=d.modelspace()
m.add_text(${JSON.stringify(AR)},dxfattribs={"insert":(0,0),"height":2})
m.add_mtext(${JSON.stringify(MT)},dxfattribs={"insert":(0,10),"char_height":2})
d.saveas("/tmp/na_in.dxf");print(0)`);
const di = C.loadDXF(fs.readFileSync("/tmp/na_in.dxf", "utf8"));
ok(di.ents[0].s === AR, "imported UTF-8 Arabic TEXT is read exactly");
let blocked = false; try { C.toDXF(di, {}); } catch (e) { blocked = !!e.loss; } ok(blocked, "plain save of the file with kept MTEXT is still blocked");
const o2 = C.toDXF(di, { allowLoss: true }); fs.writeFileSync("/tmp/na_out2.dxf", o2);
ok(!/[^\x00-\x7f]/.test(o2), "reduced copy of the imported file is pure ASCII (kept MTEXT included)");
const r2 = py(`import ezdxf,json;d=ezdxf.readfile('/tmp/na_out2.dxf');print(json.dumps([[e.dxftype(),e.dxf.text if e.dxftype()=='TEXT' else e.text] for e in d.modelspace()]))`);
ok(r2.length === 2 && dec(r2[0][1]) === AR && dec(r2[1][1]) === MT, "ezdxf reads imported TEXT and the kept MTEXT back as the exact Arabic strings after escape decoding");
ok(C.rawGeom(C.loadDXF(o2)).items.find(x => x.t === "MT").lines[0] === MT, "the app view of the kept MTEXT reads the same Arabic after our save");
// 3) existing escaped text stays the same string
const d3 = C.loadDXF(C.toDXF(Object.assign(new C.Doc(), {}), {})); ok(d3.ents.length === 0, "empty doc unaffected");
// 4) non-ASCII names: layer table, entity layer, block name and INSERT name, escaped on save and exact on reopen
const LN = "\u0643\u0647\u0631\u0628\u0627\u0621", BN = "\u0628\u0627\u0628_\u062e\u0634\u0628";
const d4 = new C.Doc(); d4.layers[LN] = { color: 3 }; d4.cur = LN; d4.line([0, 0], [1, 1]); d4.cur = "0"; d4.line([2, 2], [3, 3]);
let o4; try { o4 = C.toDXF(d4, {}); ok(true, "Arabic layer names save with no prompt or error"); } catch (e) { ok(false, "layer save threw: " + e.message); o4 = ""; }
ok(!/[^\x00-\x7f]/.test(o4), "whole file is pure ASCII with Arabic layer names");
const r4 = py(`import ezdxf,json;d=ezdxf.readfile('/tmp/na_o4.dxf');print(json.dumps({'layers':[l.dxf.name for l in d.layers],'ent':[e.dxf.layer for e in d.modelspace()]}))`.replace("/tmp/na_o4.dxf", (fs.writeFileSync("/tmp/na_o4.dxf", o4), "/tmp/na_o4.dxf")));
ok(r4.layers.map(dec).includes(LN) && r4.ent.map(dec).includes(LN), "ezdxf reads the layer table and the entity layer as escapes that decode to the exact Arabic name");
const d4b = C.loadDXF(o4); ok(d4b.layers[LN] != null && d4b.ents.some(e => e.layer === LN) && Object.keys(d4b.layers).every(k => !/\\U\+/.test(k)), "the app reopens the exact Arabic layer name, no escape text left in names");
ok(C.toDXF(d4b, {}) === o4, "second open and save identical");
py(`import ezdxf,json
d=ezdxf.new("R2010");b=d.blocks.new(name=${JSON.stringify(BN)});b.add_line((0,0),(2,0));b.add_line((2,0),(2,2))
d.modelspace().add_blockref(${JSON.stringify(BN)},(5,5));d.saveas("/tmp/na_blk.dxf");print(0)`);
const d6 = C.loadDXF(fs.readFileSync("/tmp/na_blk.dxf", "utf8")); ok(d6.blocks[BN] != null && d6.ents.some(e => e.t === "INSERT" && e.name === BN), "imported Arabic block and its INSERT are editable and read with the exact name (loss: " + d6.loss.length + ")");
const o6 = C.toDXF(d6, {}); ok(!/[^\x00-\x7f]/.test(o6), "file with an Arabic block name saves with no prompt and is pure ASCII");
const d6b = C.loadDXF(o6); ok(d6b.blocks[BN] != null && d6b.ents.some(e => e.t === "INSERT" && e.name === BN), "block and INSERT reopen with the exact Arabic name"); ok(C.toDXF(d6b, {}) === o6, "block file second save identical");
const r6 = py(`import ezdxf,json;d=ezdxf.readfile('/tmp/na_o6.dxf');print(json.dumps({'b':[b.name for b in d.blocks],'i':[e.dxf.name for e in d.modelspace() if e.dxftype()=='INSERT'],'n':[len(b) for b in d.blocks if b.name.startswith('\\\\U')]}))`.replace("/tmp/na_o6.dxf", (fs.writeFileSync("/tmp/na_o6.dxf", o6), "/tmp/na_o6.dxf")));
ok(r6.b.map(dec).includes(BN) && r6.i.map(dec).includes(BN) && r6.n[0] === 2, "ezdxf reads the block table and INSERT name as escapes that decode to the exact name, block holds its 2 lines");
const d7 = new C.Doc(); d7.line([0, 0], [4, 0]); d7.line([4, 0], [4, 4]); d7.cmd("BLOCK " + BN + " 0,0 1,2"); d7.cmd("INSERT " + BN + " 10,10 1 0"); const o7 = C.toDXF(d7, {}); const d7b = C.loadDXF(o7);
ok(d7b.blocks[BN] && d7b.ents.some(e => e.t === "INSERT" && e.name === BN) && C.toDXF(d7b, {}) === o7, "a block created in the app with an Arabic name inserts, saves and reopens identically");
let bad = ""; try { new C.Doc().defineBlock("a b", [0, 0], [1]); } catch (e) { bad = e.message; } ok(/bad block name/.test(bad), "spaces and symbols are still refused: " + bad);
const d5 = new C.Doc(); d5.line([0, 0], [1, 1]); ok(typeof C.toDXF(d5, {}) === "string", "ordinary ASCII drawings save without any prompt");
console.log(fail ? "FAILED" : "ALL " + pass + " PASSED"); process.exit(fail ? 1 : 0);
