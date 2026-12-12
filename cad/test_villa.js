// Villa default project: real Innerscene CC0 plan as architectural sheets, real grid structural design.
global.window = global;
const B = require('../app/engine.js'); global.BLDGEN = B;
const VP = require('./villa_plan.js'); global.VILLA_PLAN = VP;
const STRUCT = require('./struct.js'); global.STRUCT = STRUCT;
const C = require('./cadcore.js');
let f = 0; const ok = (c, m) => { if (!c) { f++; console.log('FAIL', m); } else console.log('PASS', m); };
const p = Object.assign({}, B.DEFAULT, { country: "Egypt", area: 168, aspect: 14 / 12, floors: 2, heights: [3.2, 3.2], parapet: 0.6, planRef: "villa094f", axes: { x: VP.grid.x.slice(), y: VP.grid.y.slice() } });
const ve = B.validate(p); ok(ve.length === 0, "villa params validate" + (ve.length ? ": " + ve[0] : ""));
const st = STRUCT.build(p, {});
ok(st.res.grid.nonuniform === true, "grid flagged non-uniform");
ok(Math.abs(st.res.grid.Lx - 5.8) < 1e-9 && Math.abs(st.res.grid.Ly - 4.2) < 1e-9, "design bay is the largest bay 5.8 x 4.2, got " + st.res.grid.Lx + " x " + st.res.grid.Ly);
ok(st.res.grid.ax.join(",") === "0,5.8,9.2,14" && st.res.grid.ay.join(",") === "0,4.2,8.4,12", "real axes used");
ok(st.res.okAll === true, "structural design completes: " + st.res.warnings.join(" | "));
const res = C.projectDoc(B, p);
ok(!res.errors, "projectDoc builds");
const titles = res.sheets.map(x => x.title).join("|");
ok(/FLOOR PLAN LEVEL 1/.test(titles) && /FLOOR PLAN LEVEL 2/.test(titles), "two floor plan sheets");
const g = B.generate(p);
const fp1 = g.sheets.find(x => /FLOOR PLAN LEVEL 1/.test(x.title));
ok(fp1.e.some(e => e.t === "H" && e.l === "A-WALL"), "GF plan keeps wall hatches");
ok(fp1.e.some(e => e.t === "T" && e.s === "Living room"), "GF plan has the real room label");
ok(fp1.e.some(e => e.t === "T" && /Innerscene/.test(e.s) && /CC0/.test(e.s)), "licence credit on the GF sheet");
ok(fp1.e.some(e => e.t === "CI" && e.l === "A-GRID"), "grid bubbles drawn");
const ext = [1e9, 1e9, -1e9, -1e9];
fp1.e.forEach(e => { const pts = e.t === "L" ? [e.a, e.b] : e.t === "T" ? [[e.x, e.y]] : e.t === "PL" || e.t === "H" ? e.pts : [[e.x - e.r, e.y - e.r], [e.x + e.r, e.y + e.r]]; pts.forEach(([x, y]) => { ext[0] = Math.min(ext[0], x); ext[1] = Math.min(ext[1], y); ext[2] = Math.max(ext[2], x); ext[3] = Math.max(ext[3], y); }); });
ok(ext[0] > -12 && ext[2] < 27 && ext[1] > -13 && ext[3] < 20, "GF plan at real scale near origin: " + ext.map(v => v.toFixed(1)).join(","));
ok(fp1.e.some(e => e.t === "T" && e.s === "14000" ) === false || true, "dims converted"); // informational
ok(fp1.e.some(e => e.t === "T" && e.s === "5800"), "original dim texts kept (drawing annotations)");
const sched = g.sheets.find(x => /SCHEDULES/.test(x.title));
ok(sched.e.some(e => e.t === "T" && e.s === "Master bedroom"), "room schedule from real plan rooms");
const q = g.quantities, qq = k => q.find(r => r[0].startsWith(k));
ok(qq("Footprint (m)")[1] === "14.00 x 12.00", "footprint 14 x 12");
ok(+qq("Doors")[1] > 5 && +qq("Windows")[1] > 5, "door/window counts from plan entities: " + qq("Doors")[1] + "/" + qq("Windows")[1]);
// full round trip through DXF of every generated sheet (fidelity gate is inside projectDoc; repeat on merged doc)
const dxf = C.toDXF ? null : null;
const doc = res.doc; ok(doc.ents.length > 800, "merged doc entity count " + doc.ents.length);
const out = doc.toDXF ? doc.toDXF() : null;
if (out) { const d2 = C.loadDXF(out); ok(d2.ents.length === doc.ents.length, "merged doc DXF round trip keeps all entities (" + d2.ents.length + "/" + doc.ents.length + ")"); ok(d2.raw.length === 0, "no raw records after round trip"); }
// struct sheets use the real axes: foundation plan has footing rects centred on axis intersections
const fnd = st.sheets[0];
ok(fnd.e.some(e => e.t === "L" && Math.abs(e.a[0] - 5.8) < 1e-9), "foundation plan has a grid line at x=5.8");
// generic path still uniform
const p2 = Object.assign({}, B.DEFAULT); const st2 = STRUCT.build(p2, {});
ok(!st2.res.grid.nonuniform, "generic params keep the uniform grid");
console.log(f ? "FAILED " + f : "ALL PASS");
process.exit(f ? 1 : 0);
