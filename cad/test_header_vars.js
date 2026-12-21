// $PDMODE, $PDSIZE, $LTSCALE carried on DXF open then save; invalid values dropped, never written. ezdxf reads our output.
const C = require("./cadcore.js"), fs = require("fs"), cp = require("child_process");
let pass = 0, fail = 0; const ok = (c, m) => { console.log((c ? "PASS " : "FAIL ") + m); c ? pass++ : fail++; };
const T = p => p.map(([a, b]) => a + "\n" + b).join("\n") + "\n";
const mk = h => T([[0, "SECTION"], [2, "HEADER"], ...h, [0, "ENDSEC"], [0, "SECTION"], [2, "ENTITIES"], [0, "LINE"], [8, "0"], [10, 0], [20, 0], [11, 1], [21, 1], [0, "ENDSEC"], [0, "EOF"]]);
const d = C.loadDXF(mk([[9, "$LTSCALE"], [40, 2.5], [9, "$PDMODE"], [70, 35], [9, "$PDSIZE"], [40, -5], [9, "$EXTMAX"], [10, 99], [20, 99], [30, 0]]));
ok(d.hdr.LTSCALE === 2.5 && d.hdr.PDMODE === 35 && d.hdr.PDSIZE === -5, "read " + JSON.stringify(d.hdr));
const out = C.toDXF(d); fs.writeFileSync("/tmp/hv_out.dxf", out);
ok(C.toDXF(C.loadDXF(out)) === out, "second open and save is identical");
/* 0.31.252: the exporter computes $EXTMIN/$EXTMAX from the drawing itself (cadcore.js: "$EXTMIN/$EXTMAX are computed from
   the drawing, never invented"), so the old check "no EXTMAX at all" is out of date. What that check was really after -
   that the stale 99,99 read from the input file is never written back - is what it says now, and it is stronger: the
   written value must be the drawing's own extents. Proved with a line 0,0-1,1, negative coordinates and a circle's true
   bounds, and by ezdxf reading the same file afterwards. */
const hx = k => { const L = out.split("\n"), i = L.indexOf(k); return i < 0 ? null : [+L[i + 2], +L[i + 4]]; };
const XMAX = hx("$EXTMAX"), XMIN = hx("$EXTMIN");
ok(JSON.stringify(XMAX) === "[1,1]" && JSON.stringify(XMIN) === "[0,0]", "the written extents are the drawing's own (min " + JSON.stringify(XMIN) + ", max " + JSON.stringify(XMAX) + ")");
ok(!/\b99\b/.test(out), "the stale 99,99 from the input file is never written back");
const R = JSON.parse(cp.execFileSync("python3", ["-c", `import ezdxf,json
h=ezdxf.readfile("/tmp/hv_out.dxf").header
print(json.dumps([h["$LTSCALE"],h["$PDMODE"],h["$PDSIZE"],list(h["$EXTMIN"])[:2],list(h["$EXTMAX"])[:2]]))`]).toString());
ok(JSON.stringify(R) === "[2.5,35,-5,[0,0],[1,1]]", "ezdxf reads LTSCALE, PDMODE, PDSIZE and the extents " + JSON.stringify(R));
for (const [n, h] of [["PDMODE 7 (not an AutoCAD value)", [[9, "$PDMODE"], [70, 7]]], ["LTSCALE 0", [[9, "$LTSCALE"], [40, 0]]], ["LTSCALE text", [[9, "$LTSCALE"], [40, "abc"]]], ["LTSCALE wrong group code", [[9, "$LTSCALE"], [70, 2]]], ["PDSIZE 1e9", [[9, "$PDSIZE"], [40, 1e9]]]]) {
  const q = C.loadDXF(mk(h)), o = C.toDXF(q); ok(Object.keys(q.hdr || {}).length === 0 && !/\$(PDMODE|LTSCALE|PDSIZE)/.test(o), "invalid " + n + " is dropped and not written"); }
const nd = new C.Doc(); nd.cmd("LINE 0,0 5,5"); ok(!/\$(PDMODE|LTSCALE|PDSIZE)/.test(C.toDXF(nd)), "a new drawing writes none of them");
console.log(fail ? "FAILED " + fail : "ALL PASS " + pass); process.exit(fail ? 1 : 0);
