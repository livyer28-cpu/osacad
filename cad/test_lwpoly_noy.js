// A LWPOLYLINE vertex without a Y (group 20) is malformed. It must not be turned into a vertex with Y=0.
const C = require("./cadcore.js"); let fail = 0; const ok = (n, c) => { console.log((c ? "PASS " : "FAIL ") + n); if (!c) fail++; };
const T = a => a.map(([k, v]) => k + "\n" + v).join("\n") + "\n", W = e => T([[0, "SECTION"], [2, "ENTITIES"]]) + T(e) + T([[0, "ENDSEC"], [0, "EOF"]]);
const r1 = C.loadDXF(W([[0, "LWPOLYLINE"], [10, 1], [20, 2], [10, 3]])), d1 = r1.doc || r1;
ok("missing Y: no invented vertex, entity not created", d1.ents.length === 0);
ok("missing Y: reported as kept verbatim", /LWPOLYLINE kept verbatim/.test(JSON.stringify(r1.loss || d1.loss || r1.warnings || [])));
const r2 = C.loadDXF(W([[0, "LWPOLYLINE"], [70, 1], [10, 1], [20, 2], [10, 3], [20, 0], [10, 3], [20, 5]])), d2 = r2.doc || r2;
ok("complete vertices still load", d2.ents.length === 1 && d2.ents[0].t === "PLINE" && JSON.stringify(d2.ents[0].pts) === "[[1,2],[3,0],[3,5]]" && d2.ents[0].closed === true);
const r3 = C.loadDXF(W([[0, "LWPOLYLINE"], [10, 0], [20, 0], [42, 0.5], [10, 4], [20, 0]])), d3 = r3.doc || r3;
ok("bulge still loads", d3.ents.length === 1 && d3.ents[0].bul && d3.ents[0].bul[0] === 0.5);
process.exit(fail ? 1 : 0);
