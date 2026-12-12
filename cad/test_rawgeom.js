// View-only MTEXT and HATCH from kept raw pairs. Fidelity: the same file still saves identically, ezdxf still reads MTEXT and HATCH from our output.
const C = require("./cadcore.js"), fs = require("fs"), cp = require("child_process");
let pass = 0, fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? pass++ : fail++; };
cp.execFileSync("python3", ["-c", `import ezdxf
d=ezdxf.new("R2010"); m=d.modelspace()
m.add_mtext("NOTE: \\\\fArial|b1;thick\\\\Pline2 {\\\\C1;red} %%c20", dxfattribs={"insert":(10,20),"char_height":2.5,"layer":"0"})
h=m.add_hatch(color=2); h.paths.add_polyline_path([(0,0),(10,0),(10,10),(0,10)],is_closed=True); h.paths.add_polyline_path([(3,3),(6,3),(6,6),(3,6)],is_closed=True)
h2=m.add_hatch(color=3); ep=h2.paths.add_edge_path(); ep.add_line((20,0),(30,0)); ep.add_arc((25,0),5,0,180,ccw=True); 
h3=m.add_hatch(color=4); e3=h3.paths.add_edge_path(); e3.add_line((40,0),(50,0)); e3.add_ellipse((45,0),(5,0),0.5,0,180)
h4=m.add_hatch(color=5); h4.paths.add_polyline_path([(60,0,0),(70,0,1),(70,10,0)],is_closed=True)
h5=m.add_hatch(); h5.set_pattern_fill("ANSI31",scale=1); h5.paths.add_polyline_path([(80,0),(90,0),(90,10),(80,10)],is_closed=True)
d.saveas("/tmp/rg_in.dxf")`]);
const txt = fs.readFileSync("/tmp/rg_in.dxf", "utf8"), d = C.loadDXF(txt), g = C.rawGeom(d);
ok(g.mtext === 1 && g.hatch === 4, "1 MTEXT and 4 drawable HATCH (islands, edge path, bulge); the ellipse-edge hatch is not drawn: mtext " + g.mtext + " hatch " + g.hatch);
ok(g.skipped === 1, "the hatch with an ellipse edge is counted as skipped, not drawn partially: " + g.skipped);
const mt = g.items.find(x => x.t === "MT"); ok(mt && mt.p[0] === 10 && mt.p[1] === 20 && mt.h === 2.5, "MTEXT position and height");
ok(mt.lines.length === 2 && mt.lines[0].replace(/\s+/g, " ") === "NOTE: thick" && mt.lines[1] === "line2 red \u230020", "MTEXT plain text: " + JSON.stringify(mt.lines));
const hp = g.items.filter(x => x.t === "HP"); ok(hp[0].loops.length === 2 && hp[0].loops[0].length === 5 && hp[0].loops[1].length === 5, "island hatch: outer and inner loop, closed");
const xs = hp[1].loops[0].map(p => p[0]), ys = hp[1].loops[0].map(p => p[1]); ok(Math.min(...xs) > 19.99 && Math.max(...xs) < 30.01 && Math.max(...ys) > 4.99 && Math.min(...ys) > -0.01, "edge path: line 20..30 then ccw half circle above (max y 5)");
const bx = hp[2].loops[0]; ok(bx.length > 10, "bulge segment is flattened into an arc: " + bx.length + " points");
ok(hp.length === 4 && hp[0].solid === true && hp[1].solid === true && hp[2].solid === true && hp[3].solid === false && g.solid === 3, "SOLID hatches flagged for fill (3), the ANSI31 pattern hatch is outline only: " + JSON.stringify(hp.map(x => x.solid)));
const out = C.toDXF(d, { allowLoss: true }); ok(C.toDXF(C.loadDXF(out), { allowLoss: true }) === out, "second open and save identical");
fs.writeFileSync("/tmp/rg_out.dxf", out);
const R = JSON.parse(cp.execFileSync("python3", ["-c", `import ezdxf,json
d=ezdxf.readfile("/tmp/rg_out.dxf"); m=d.modelspace(); print(json.dumps({"mt":len(m.query("MTEXT")),"h":len(m.query("HATCH"))}))`]).toString());
ok(R.mt === 1 && R.h === 5, "ezdxf still reads 1 MTEXT and 5 HATCH from our reduced copy (kept verbatim): " + JSON.stringify(R));
ok((() => { try { C.toDXF(d); return false; } catch (e) { return !!e.loss; } })(), "plain save is still blocked while MTEXT and HATCH are not editable"); ok(d.loss.some(x => /HATCH/.test(x)) && d.loss.some(x => /MTEXT/.test(x)), "loss notes still list MTEXT and HATCH as not editable");
{ // Arabic notes: UTF-8 (R2007+) and \U+ escaped (older files); mixed digits; base direction per line
  const ar = "\u063a\u0631\u0641\u0629 \u0627\u0644\u0645\u0639\u064a\u0634\u0629", esc = ar.split("").map(c => c === " " ? " " : "\\U+" + c.charCodeAt(0).toString(16).toUpperCase().padStart(4, "0")).join("");
  const W = (t, y) => [[0, "MTEXT"], [8, "0"], [10, 0], [20, y], [40, 2], [71, 1], [1, t]];
  const T2 = p => p.map(([a, b]) => a + "\n" + b).join("\n") + "\n";
  const d2 = C.loadDXF(T2([[0, "SECTION"], [2, "ENTITIES"], ...W(ar + "\\P12.5 m", 0), ...W(esc, 5), ...W("Room 12 " + ar, 10), ...W("3.5", 15), [0, "ENDSEC"], [0, "EOF"]]));
  const g2 = C.rawGeom(d2), it = g2.items;
  ok(it.length === 4, "4 Arabic/mixed MTEXT drawn");
  ok(it[0].lines[0] === ar && it[0].lines[1] === "12.5 m", "UTF-8 Arabic kept as is, second line is Latin digits");
  ok(it[1].lines[0] === ar, "\\U+ escapes decode to the same Arabic text: " + it[1].lines[0]);
  ok(JSON.stringify(it[0].rtl) === "[true,false]" && it[1].rtl[0] === true && it[2].rtl[0] === false && it[3].rtl[0] === false, "base direction by first strong letter: Arabic line rtl, Latin or digit-only line ltr: " + JSON.stringify([it[0].rtl, it[2].rtl, it[3].rtl]));
}
console.log(pass + " passed, " + fail + " failed"); process.exit(fail ? 1 : 0);
